import { ARXIV_CACHE_SECONDS, ArxivError, parseArxivFeed, searchParams, type ArxivPaper, type ArxivResponse } from './arxiv';
import { getSetting, initDB } from './storage';

const REQUEST_INTERVAL_MS = 3000;
const MAX_CACHE_ENTRIES = 100;
const MAX_CACHE_CHARS = 1_000_000;
const CACHE_KEY = 'marxiv-arxiv-responses-v1';
const CACHE_DIGEST = /^[0-9a-f]{64}$/;
const PACING_KEY = 'arxiv-next-request';
export const ARXIV_PAGE_SIZE = 25;

type CacheStorage = Pick<Storage, 'getItem' | 'setItem'>;

type Pacing = {
  read: () => Promise<number | undefined>;
  write: (deadline: number) => Promise<unknown>;
  lock: (run: () => Promise<Response>) => Promise<Response>;
};

export function normalizeArxivEndpoint(value: unknown): string | undefined {
  if (typeof value !== 'string') return;
  try {
    const url = new URL(value.trim());
    if (url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash) return url.href;
  } catch {
    return;
  }
}

function retryDelay(header: string | null, now: number): number {
  if (!header) return 0;
  if (/^\d+$/.test(header)) return Number(header) * 1000;
  return Math.max(0, Date.parse(header) - now) || 0;
}

export function createArxivClient({
  getEndpoint = () => getSetting('arxivEndpoint'),
  request = (url: string, init: RequestInit) => fetch(url, init),
  now = Date.now,
  wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
  pacing = undefined as Pacing | undefined,
  getCacheStorage = undefined as (() => CacheStorage) | undefined,
} = {}) {
  type Result = ArxivResponse | ArxivPaper | null;
  type CacheEntry = { value: Result; expires: number };
  const cache = new Map<string, CacheEntry>();
  let cacheStorage: CacheStorage | undefined;
  let cacheLoaded = false;
  const pending = new Map<string, { promise: Promise<Result>; signals: Set<AbortSignal | undefined> }>();
  let queue = Promise.resolve();
  let nextRequest = 0;
  let cooldown = 0;

  async function cacheKey(key: string): Promise<string> {
    const subtle = globalThis.crypto?.subtle;
    if (!cacheLoaded) {
      cacheLoaded = true;
      try {
        cacheStorage = subtle ? getCacheStorage?.() : undefined;
        const saved = cacheStorage?.getItem(CACHE_KEY);
        if (saved && saved.length <= MAX_CACHE_CHARS) {
          const entries: [string, CacheEntry][] = JSON.parse(saved);
          for (const [digest, entry] of entries.slice(-MAX_CACHE_ENTRIES)) {
            if (CACHE_DIGEST.test(digest) && entry.expires > now()) cache.set(digest, entry);
          }
        }
      } catch {
        cache.clear();
      }
    }
    if (!cacheStorage || !subtle) return key;

    // Keep query text and custom endpoint URLs out of the persisted cache.
    const digest = await subtle.digest('SHA-256', new TextEncoder().encode(key)).catch(() => undefined);
    return digest ? Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('') : key;
  }

  function persistCache() {
    if (!cacheStorage) return;
    try {
      const entries: string[] = [];
      let chars = 2;
      for (const [key, entry] of [...cache].reverse()) {
        if (!CACHE_DIGEST.test(key) || entry.expires <= now()) continue;
        const serialized = JSON.stringify([key, entry]);
        const size = serialized.length + (entries.length ? 1 : 0);
        if (chars + size > MAX_CACHE_CHARS) continue;
        entries.push(serialized);
        chars += size;
      }
      cacheStorage.setItem(CACHE_KEY, `[${entries.reverse().join(',')}]`);
    } catch {
      // Storage can be blocked or full; keep using the in-memory cache.
    }
  }

  async function queuedFetch(url: string, needed: () => boolean): Promise<Response> {
    const send = () => sendWhenReady(url, needed);
    return pacing ? pacing.lock(send) : send();
  }

  async function sendWhenReady(url: string, needed: () => boolean): Promise<Response> {
    const storedDeadline = await pacing?.read().catch(() => undefined);
    if (storedDeadline) nextRequest = Math.max(nextRequest, storedDeadline);
    for (let delay = nextRequest - now(); delay > 0; delay = nextRequest - now()) {
      if (!needed()) throw new DOMException('Request is no longer needed', 'AbortError');
      await wait(Math.min(delay, 2147483647));
    }
    if (!needed()) throw new DOMException('Request is no longer needed', 'AbortError');
    nextRequest = now() + REQUEST_INTERVAL_MS;
    await pacing?.write(nextRequest).catch(() => {});
    const response = await request(url, { credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (response.status === 429 || response.status === 503) {
      cooldown = Math.min(60000, cooldown ? cooldown * 2 : 5000);
      nextRequest = Math.max(nextRequest, now() + Math.max(cooldown, retryDelay(response.headers.get('Retry-After'), now())));
      await pacing?.write(nextRequest).catch(() => {});
    } else if (response.ok) {
      cooldown = 0;
    }
    return response;
  }

  async function load<T extends Result>(
    params: URLSearchParams,
    proxyPath: string,
    select: (feed: ArxivResponse) => T,
    signal?: AbortSignal,
  ): Promise<T> {
    const endpoint = normalizeArxivEndpoint(await getEndpoint().catch(() => undefined));
    const key = await cacheKey(`${endpoint ?? ''}?${params}`);
    if (signal?.aborted) throw new DOMException('Request is no longer needed', 'AbortError');
    const cached = cache.get(key);
    if (cached && cached.expires > now()) return cached.value as T;
    const existing = pending.get(key);
    if (existing) {
      existing.signals.add(signal);
      return existing.promise as Promise<T>;
    }

    const signals = new Set([signal]);
    const needed = () => [...signals].some((subscriber) => !subscriber?.aborted);
    const fetchResult = queue.then(async () => {
      if (endpoint) {
        // Only fall back for a network/CORS failure; do not retry an upstream HTTP error.
        const direct = await queuedFetch(`${endpoint}?${params}`, needed).catch((error: unknown) => {
          if (!(error instanceof TypeError)) throw error;
          return null;
        });
        if (direct) {
          if (!direct.ok) throw new ArxivError(direct.status, direct.headers.get('Retry-After'));
          return select(await parseArxivFeed(await direct.text()));
        }
      }
      const response = await queuedFetch(proxyPath, needed);
      if (response.status === 404 && params.has('id_list')) return null as T;
      if (!response.ok) throw new ArxivError(response.status, response.headers.get('Retry-After'));
      return await response.json() as T;
    });
    const promise = fetchResult.then((value) => {
      cache.delete(key);
      cache.set(key, { value, expires: now() + ARXIV_CACHE_SECONDS * 1000 });
      const oldest = cache.keys().next().value;
      if (cache.size > MAX_CACHE_ENTRIES && oldest !== undefined) cache.delete(oldest);
      persistCache();
      return value;
    }).finally(() => pending.delete(key));
    queue = promise.then(() => {}, () => {});
    pending.set(key, { promise, signals });
    return promise;
  }

  return {
    search(query: string, start: number, pageSize: number, raw = false, signal?: AbortSignal) {
      const params = searchParams(query, start, pageSize, raw);
      const proxyParams = new URLSearchParams({
        q: params.get('search_query') ?? '', start: String(start), max_results: String(pageSize), raw: '1',
      });
      return load(params, `/api/search.json?${proxyParams}`, (feed) => feed, signal);
    },
    paper(id: string, signal?: AbortSignal) {
      return load(new URLSearchParams({ id_list: id }), `/api/paper.json?${new URLSearchParams({ id })}`, (feed) => feed.entries[0] ?? null, signal);
    },
  };
}

export const arxivClient = createArxivClient({
  getCacheStorage: () => window.sessionStorage,
  pacing: {
    read: async () => (await initDB()).get('meta', PACING_KEY),
    write: async (deadline) => (await initDB()).put('meta', deadline, PACING_KEY),
    lock: async (run) => navigator.locks ? await navigator.locks.request('marxiv-arxiv', run) : run(),
  },
});
