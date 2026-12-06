import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ArxivError, parseArxivFeed } from '../src/lib/arxiv';
import { createArxivClient, normalizeArxivEndpoint } from '../src/lib/arxiv-client';

const feed = { totalResults: 42_000, itemsPerPage: 25, startIndex: 0, entries: [] };
const atom = `<feed>
  <opensearch:totalResults xmlns:opensearch="http://a9.com/-/spec/opensearch/1.1/">42000</opensearch:totalResults>
  <opensearch:itemsPerPage>25</opensearch:itemsPerPage>
  <opensearch:startIndex>0</opensearch:startIndex>
</feed>`;

function setup(respond = (_url: string): Response => Response.json(feed), endpoint?: string) {
  let time = 0;
  const requests: { url: string; time: number }[] = [];
  const client = createArxivClient({
    getEndpoint: async () => endpoint,
    now: () => time,
    wait: async (ms) => { time += ms; },
    request: async (url, init) => {
      assert.equal(init.credentials, 'omit');
      requests.push({ url, time });
      return respond(url);
    },
  });
  return { client, requests, advance: (ms: number) => { time += ms; } };
}

test('reads the arXiv match count from one feed, not from the number of entries', async () => {
  assert.deepEqual(await parseArxivFeed(atom), feed);
  await assert.rejects(parseArxivFeed('<html>Unavailable</html>'), ArxivError);
});

test('shares concurrent count and page reads, caches successful results, and expires them', async () => {
  const { client, requests, advance } = setup();
  const category = 'cat:cs.AI';
  const [a, b] = await Promise.all([client.search(category, 0, 25), client.search(category, 0, 25, true)]);
  assert.equal(a.totalResults, 42_000);
  assert.equal(a, b);
  await client.search(category, 0, 25);
  assert.equal(requests.length, 1);
  await client.search(category, 25, 25);
  assert.deepEqual(requests.map(({ time }) => time), [0, 3000]);
  advance(300_000);
  await client.search(category, 0, 25);
  assert.equal(requests.length, 3);
});

test('reuses session-cached arXiv results after navigation and expires them after five minutes', async () => {
  const saved = new Map<string, string>();
  let time = 0;
  let requests = 0;
  const navigate = (endpoint?: string) => createArxivClient({
    getEndpoint: async () => endpoint,
    now: () => time,
    request: async (url) => {
      ++requests;
      return url.startsWith('/') ? Response.json(feed) : new Response(atom);
    },
    getCacheStorage: () => ({
      getItem: (key) => saved.get(key) ?? null,
      setItem: (key, value) => { saved.set(key, value); },
    }),
  });

  const category = 'cat:cs.AI';
  const customEndpoint = 'https://api.example.com/custom-arxiv';
  const first = navigate();
  await Promise.all([first.search(category, 0, 25), first.search(category, 0, 25)]);
  assert.equal(requests, 1);

  time = 80_000;
  assert.deepEqual(await navigate().search(category, 0, 25), feed);
  assert.equal(requests, 1);
  assert.deepEqual(await navigate(customEndpoint).search(category, 0, 25), feed);
  assert.equal(requests, 2);
  assert(![...saved.values()].join('').includes('cs.AI'));
  assert(![...saved.values()].join('').includes(customEndpoint));

  time = 300_000;
  await navigate().search(category, 0, 25);
  assert.equal(requests, 3);
});

test('bounds persisted cache size without preventing oversized results from being read', async () => {
  let saved = '';
  let time = 0;
  const client = createArxivClient({
    getEndpoint: async () => undefined,
    now: () => time,
    wait: async (ms) => { time += ms; },
    request: async () => Response.json(feed),
    getCacheStorage: () => ({
      getItem: () => saved,
      setItem: (_key, value) => { saved = value; },
    }),
  });
  for (let offset = 0; offset <= 100; offset++) {
    await client.search('cat:cs.AI', offset, 25);
  }
  assert.equal(JSON.parse(saved).length, 100);

  const largeFeed = { ...feed, entries: [{ summary: 'x'.repeat(1_000_000) }] };
  const next = createArxivClient({
    getEndpoint: async () => undefined,
    now: () => time,
    request: async () => Response.json(largeFeed),
    getCacheStorage: () => ({
      getItem: () => saved,
      setItem: (_key, value) => { saved = value; },
    }),
  });
  assert.deepEqual(await next.search('cat:cs.LG', 0, 25), largeFeed);
  assert(saved.length <= 1_000_000);
  assert.equal(JSON.parse(saved).length, 99);
});

test('honors Retry-After and exponential cooldown without retrying automatically', async () => {
  let attempts = 0;
  const { client, requests } = setup(() => {
    attempts += 1;
    if (attempts === 1) return new Response(null, { status: 503, headers: { 'Retry-After': '8' } });
    if (attempts === 2) return new Response(null, { status: 429 });
    return Response.json(feed);
  });
  const search = () => client.search('cat:cs.AI', 0, 25);
  await assert.rejects(search(), { status: 503 });
  assert.equal(requests.length, 1);
  await assert.rejects(search(), { status: 429 });
  assert.equal((await search()).totalResults, 42_000);
  assert.deepEqual(requests.map(({ time }) => time), [0, 8000, 18000]);
});

test('bypasses marXiv when a custom endpoint succeeds; falls back once on a network failure', async () => {
  const endpoint = 'https://api.example.com/arxiv';
  const direct = setup(() => new Response(atom), endpoint);
  assert.equal((await direct.client.search('abs:"dark matter" AND cat:astro-ph', 0, 25)).totalResults, 42_000);
  assert.equal(direct.requests.length, 1);
  assert.equal(new URL(direct.requests[0].url).searchParams.get('search_query'), 'abs:"dark matter" AND cat:astro-ph');

  const fallback = setup((url) => {
    if (url.startsWith(endpoint)) throw new TypeError('Network error');
    return Response.json(feed);
  }, endpoint);
  await fallback.client.search('cat:cs.AI', 0, 25);
  assert.deepEqual(fallback.requests.map(({ url, time }) => [url.startsWith(endpoint), time]), [[true, 0], [false, 3000]]);
  assert.equal(normalizeArxivEndpoint('https://key@example.com/arxiv'), undefined);
});

test('skips a queued preview if it is abandoned before dispatch', async () => {
  const { client, requests } = setup();
  const controller = new AbortController();
  const first = client.search('cat:cs.AI', 0, 25);
  const stale = client.search('cat:cs.LG', 0, 25, true, controller.signal);
  controller.abort();
  await first;
  await assert.rejects(stale, { name: 'AbortError' });
  assert.equal(requests.length, 1);
});
