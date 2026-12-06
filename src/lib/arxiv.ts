import { XMLParser } from 'fast-xml-parser';

const API_URL = 'http://export.arxiv.org/api/query';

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
  /** HTTP status from arXiv when it refused the request (e.g. 429 rate limit). */
  upstreamStatus?: number;
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
});

function parseEntry(entry: any): ArxivPaper {
    // Authors
    let authorsRaw = entry.author;
    if (!authorsRaw) authorsRaw = [];
    if (!Array.isArray(authorsRaw)) {
        authorsRaw = [authorsRaw];
    }
    const authors = authorsRaw.map((a: any) => typeof a.name === 'string' ? a.name : a.name['#text'] || '');

    // Links
    let linksRaw = entry.link;
    if (!linksRaw) linksRaw = [];
    if (!Array.isArray(linksRaw)) {
        linksRaw = [linksRaw];
    }
    const links = linksRaw.map((link: any) => ({
      rel: link['@_rel'],
      href: link['@_href'],
      type: link['@_type'],
      title: link['@_title'],
    }));

    const pdfLink = links.find((l: any) => l.title === 'pdf' || l.type === 'application/pdf' || l.rel === 'related')?.href;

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
  const regex = /"[^"]+"|\S+/g;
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

// raw: query is already in arXiv API syntax (used for composed streams).
export async function searchPapers(query: string, start = 0, maxResults = 10, raw = false): Promise<ArxivResponse> {
  const formattedQuery = raw ? query : formatQuery(query);
  const params = new URLSearchParams({
    search_query: formattedQuery,
    start: start.toString(),
    max_results: maxResults.toString(),
    sortBy: 'submittedDate',
    sortOrder: 'descending',
  });

  try {
    const response = await fetch(`${API_URL}?${params.toString()}`);
    if (!response.ok) {
        console.error(`arXiv API error: ${response.status} ${response.statusText}`);
        return { totalResults: 0, startIndex: start, itemsPerPage: maxResults, entries: [], upstreamStatus: response.status };
    }

    const xml = await response.text();
    const result = parser.parse(xml);
    const feed = result.feed;

    if (!feed) {
        return {
        totalResults: 0,
        startIndex: start,
        itemsPerPage: maxResults,
        entries: [],
        };
    }

    const totalResults = parseInt(feed['opensearch:totalResults']);
    const startIndex = parseInt(feed['opensearch:startIndex']);
    const itemsPerPage = parseInt(feed['opensearch:itemsPerPage']);

    let entriesRaw = feed.entry;
    if (!entriesRaw) {
        entriesRaw = [];
    } else if (!Array.isArray(entriesRaw)) {
        entriesRaw = [entriesRaw];
    }

    const entries = entriesRaw.map(parseEntry);

    return {
        totalResults,
        startIndex,
        itemsPerPage,
        entries,
    };
  } catch (error) {
      console.error("Error fetching from arXiv:", error);
      return { totalResults: 0, startIndex: start, itemsPerPage: maxResults, entries: [] };
  }
}

export async function getPaperById(id: string): Promise<ArxivPaper | null> {
    const params = new URLSearchParams({
        id_list: id,
    });
    try {
        const response = await fetch(`${API_URL}?${params.toString()}`);
        if (!response.ok) {
            return null;
        }
        const xml = await response.text();
        const result = parser.parse(xml);
        const feed = result.feed;

        if (!feed || !feed.entry) return null;

        let entry = feed.entry;
        if (Array.isArray(entry)) entry = entry[0];

        return parseEntry(entry);
    } catch (error) {
        console.error("Error fetching paper by ID:", error);
        return null;
    }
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
  const res = await fetch(`https://arxiv.org/html/${encodeURIComponent(shortId)}`);
  if (!res.ok) return null;
  const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
  if (!doc.querySelector('article.ltx_document')) return null;
  const base = res.url;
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
      const src = img?.getAttribute('src');
      if (!figure.id || !src) return [];
      const caption = figure.querySelector(':scope > figcaption');
      const label = clean(caption?.querySelector('.ltx_tag')?.textContent).replace(/:$/, '');
      const text = clean(caption?.textContent).replace(/^[^:]*:\s*/, '');
      return [{ id: figure.id, label: label || 'Figure', src: new URL(src, base).href, caption: text }];
    });

  return { url: base, sections, figures, tableCount: doc.querySelectorAll('figure.ltx_table').length };
}
