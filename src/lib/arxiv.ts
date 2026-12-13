import { articleUrl, createArxivArticle } from './arxiv-article';

const API_URL = 'https://export.arxiv.org/api/query';

export function normalizeArxivId(paperId: string): string | null {
  const id = paperId.trim();
  return /^(?:\d{4}\.\d{4,5}|[a-z][a-z0-9-]*(?:\.[A-Z]{2})?\/\d{7})(?:v[1-9]\d*)?$/.test(id) ? id : null;
}

export async function fetchArxivHtml(
  paperId: string,
  options?: { signal?: AbortSignal; fetchImpl?: typeof fetch },
): Promise<string | null> {
  return (await fetchArxivDocument(paperId, options))?.text ?? null;
}

async function fetchArxivDocument(
  paperId: string,
  { signal, fetchImpl }: { signal?: AbortSignal; fetchImpl?: typeof fetch } = {},
) {
  signal?.throwIfAborted();
  const id = normalizeArxivId(paperId);
  if (!id) return null;
  if (!fetchImpl && typeof window === 'undefined') throw new Error('Paper HTML must be loaded in the browser.');
  const response = await (fetchImpl ?? fetch)(`https://arxiv.org/html/${id}`, {
    signal, credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'follow',
  });
  signal?.throwIfAborted();
  if (response.url && new URL(response.url).origin !== 'https://arxiv.org') return null;
  if (!response.ok || !/^text\/html\s*(?:;|$)/i.test(response.headers.get('content-type') ?? '')) return null;
  const html = await response.text();
  signal?.throwIfAborted();
  return { text: html, url: response.url || `https://arxiv.org/html/${id}` };
}

export interface ArxivPaper {
  id: string; // The full ID, e.g. "http://arxiv.org/abs/2103.12345"
  shortId: string; // The short ID, e.g. "2103.12345"
  title: string;
  summary: string;
  authors: string[];
  published: string;
  updated: string;
  category: string;
  categories: string[];
  links: {
    rel: string;
    href: string;
    type?: string;
    title?: string;
  }[];
  pdfLink?: string;
}

export interface ArxivResponse {
  totalResults: number;
  startIndex: number;
  itemsPerPage: number;
  entries: ArxivPaper[];
}

export class ArxivError extends Error {
  constructor(readonly status: number, readonly retryAfter: string | null = null) {
    super(`arXiv request failed (${status})`);
  }
}

type AtomText = string | { '#text'?: string };
interface AtomEntry {
  id: string;
  title: AtomText;
  summary: AtomText;
  published: string;
  updated: string;
  author?: { name: AtomText } | { name: AtomText }[];
  link?: AtomLink | AtomLink[];
  category?: AtomCategory | AtomCategory[];
}
interface AtomLink {
  '@_rel': string;
  '@_href': string;
  '@_type'?: string;
  '@_title'?: string;
}
interface AtomCategory {
  '@_term': string;
}

let parser: Promise<import('fast-xml-parser').XMLParser> | undefined;

function parseEntry(entry: AtomEntry): ArxivPaper {
    // Authors
    let authorsRaw = entry.author;
    if (!authorsRaw) authorsRaw = [];
    if (!Array.isArray(authorsRaw)) {
        authorsRaw = [authorsRaw];
    }
    const authors = authorsRaw.map((a) => typeof a.name === 'string' ? a.name : a.name['#text'] || '');

    // Links
    let linksRaw = entry.link;
    if (!linksRaw) linksRaw = [];
    if (!Array.isArray(linksRaw)) {
        linksRaw = [linksRaw];
    }
    const links = linksRaw.map((link) => ({
      rel: link['@_rel'],
      href: link['@_href'],
      type: link['@_type'],
      title: link['@_title'],
    }));

    const pdfLink = links.find((l) => l.title === 'pdf' || l.type === 'application/pdf' || l.rel === 'related')?.href;

    const id = entry.id;
    // Extract short ID from the id url (http://arxiv.org/abs/xxxx.xxxxx) or (http://arxiv.org/abs/math/0510097)
    // We want the part after /abs/
    const shortIdParts = id.split('/abs/');
    const shortId = shortIdParts.length > 1 ? shortIdParts[1] : id;

    // Category
    let catRaw = entry.category;
    let category = "";
    if (Array.isArray(catRaw)) {
        category = catRaw[0]['@_term'];
    } else if (catRaw) {
        category = catRaw['@_term'];
    }

    const categories = (Array.isArray(catRaw) ? catRaw : catRaw ? [catRaw] : []).map((c: { '@_term': string }) => c['@_term']);

    // Title and Summary cleanup
    // Sometimes they contain newlines
    const title = typeof entry.title === 'string' ? entry.title : entry.title['#text'] || '';
    const summary = typeof entry.summary === 'string' ? entry.summary : entry.summary['#text'] || '';

    return {
      id,
      shortId,
      title: title.replace(/\s+/g, ' ').trim(),
      summary: summary.trim(),
      authors,
      published: entry.published,
      updated: entry.updated,
      category,
      categories,
      links,
      pdfLink,
    };
}

function formatQuery(query: string): string {
  // regex to match phrases in quotes or single words
  const regex = /(?:[^\s"]+:)?"[^"]+"|\S+/g;
  const tokens = query.match(regex) || [];

  const operators = ['AND', 'OR', 'ANDNOT'];
  const result: string[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const upperToken = token.toUpperCase();

    let effectiveToken = token;
    let isOperator = operators.includes(upperToken);

    if (upperToken === 'AND' || upperToken === 'OR' || upperToken === 'ANDNOT') {
      effectiveToken = upperToken; // Normalize to uppercase
      isOperator = true;
    }

    if (i > 0) {
      const prevToken = result[result.length - 1];
      const prevUpper = prevToken.toUpperCase();
      const prevIsOperator = operators.includes(prevUpper);

      if (!isOperator && !prevIsOperator) {
        result.push('AND');
      }
    }

    result.push(effectiveToken);
  }

  return result.join(' ');
}

export function searchParams(query: string, start: number, maxResults: number, raw: boolean): URLSearchParams {
  const formattedQuery = raw ? query : formatQuery(query);
  return new URLSearchParams({
    search_query: formattedQuery,
    start: start.toString(),
    max_results: maxResults.toString(),
    sortBy: 'submittedDate',
    sortOrder: 'descending',
  });

}

export async function parseArxivFeed(xml: string): Promise<ArxivResponse> {
  parser ??= import('fast-xml-parser').then(({ XMLParser }) => new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    parseTagValue: false,
  }));
  const { feed }: { feed?: {
    'opensearch:totalResults': AtomText;
    'opensearch:startIndex': AtomText;
    'opensearch:itemsPerPage': AtomText;
    entry?: AtomEntry | AtomEntry[];
  } } = (await parser).parse(xml);
  if (!feed) throw new ArxivError(502);
  const number = (value: AtomText | undefined) => Number(typeof value === 'string' ? value : value?.['#text']);
  const totalResults = number(feed['opensearch:totalResults']);
  const startIndex = number(feed['opensearch:startIndex']);
  const itemsPerPage = number(feed['opensearch:itemsPerPage']);
  if (![totalResults, startIndex, itemsPerPage].every((value) => Number.isSafeInteger(value) && value >= 0)) {
    throw new ArxivError(502);
  }
  const raw = Array.isArray(feed.entry) ? feed.entry : feed.entry ? [feed.entry] : [];
  if (raw.some((entry) => typeof entry.id === 'string' && entry.id.includes('/api/errors'))) throw new ArxivError(400);
  return { totalResults, startIndex, itemsPerPage, entries: raw.map(parseEntry) };
}

export async function fetchArxivFeed(params: URLSearchParams): Promise<ArxivResponse> {
  const response = await fetch(`${API_URL}?${params}`);
  if (!response.ok) throw new ArxivError(response.status, response.headers.get('Retry-After'));
  return parseArxivFeed(await response.text());
}

export const ARXIV_CACHE_SECONDS = 300;

export function arxivProxyError(error: unknown): Response {
  const status = error instanceof ArxivError ? error.status : 502;
  const busy = status === 429 || status === 503;
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  if (busy && error instanceof ArxivError && error.retryAfter) headers.set('Retry-After', error.retryAfter);
  return Response.json({ error: busy ? 'arXiv is busy' : 'arXiv request failed' }, {
    status: busy ? 503 : status === 400 ? 400 : 502,
    headers,
  });
}


export interface PaperSection {
  id: string;
  number: string;
  title: string;
}

export interface PaperFigure {
  id: string;
  label: string;
  src: string;
  caption: string;
}

export interface PaperHtml {
  url: string;
  createArticle: () => HTMLElement;
  sections: PaperSection[];
  figures: PaperFigure[];
  tableCount: number;
}

const htmlCache = new Map<string, Promise<PaperHtml | null>>();

// Browser only: arxiv.org/html allows cross-origin reads, so this never touches the marXiv server.
export function getPaperHtml(shortId: string): Promise<PaperHtml | null> {
  let pending = htmlCache.get(shortId);
  if (!pending) {
    pending = fetchPaperHtml(shortId).catch((e) => {
      console.error('Failed to load arXiv HTML:', e);
      htmlCache.delete(shortId);
      return null;
    });
    htmlCache.set(shortId, pending);
  }
  return pending;
}

async function fetchPaperHtml(shortId: string): Promise<PaperHtml | null> {
  const response = await fetchArxivDocument(shortId);
  if (!response) return null;
  const template = document.createElement('template');
  template.innerHTML = response.text;
  const doc = template.content;
  const article = doc.querySelector<HTMLElement>('article.ltx_document');
  if (!article) return null;
  const base = response.url;
  const clean = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

  const sections = [...doc.querySelectorAll<HTMLElement>('article.ltx_document > section.ltx_section')].flatMap((section) => {
    const heading = section.querySelector('h2');
    if (!section.id || !heading) return [];
    const number = clean(heading.querySelector('.ltx_tag')?.textContent);
    const title = clean(heading.textContent).replace(number, '').trim();
    return title ? [{ id: section.id, number, title }] : [];
  });

  const figures = [...doc.querySelectorAll<HTMLElement>('figure.ltx_figure')]
    .filter((figure) => !figure.parentElement?.closest('figure.ltx_figure'))
    .flatMap((figure) => {
      // Some LaTeXML output puts the graphic just before a caption-only <figure>.
      const img = figure.querySelector('img') ?? figure.previousElementSibling?.querySelector('img');
      const src = articleUrl(img?.getAttribute('src') ?? '', base, 'image');
      if (!figure.id || !src) return [];
      const caption = figure.querySelector(':scope > figcaption');
      const label = clean(caption?.querySelector('.ltx_tag')?.textContent).replace(/:$/, '');
      const text = clean(caption?.textContent).replace(/^[^:]*:\s*/, '');
      return [{ id: figure.id, label: label || 'Figure', src, caption: text }];
    });

  return { url: base, createArticle: () => createArxivArticle(article, base), sections, figures, tableCount: doc.querySelectorAll('figure.ltx_table').length };
}
