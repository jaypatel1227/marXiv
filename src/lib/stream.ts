import type { ArxivPaper } from './arxiv';
import { CATEGORY_MAP } from './categories';
import type { StreamSource } from './storage';

export const sourceKey = (s: Pick<StreamSource, 'kind' | 'value'>) => s.kind + ':' + s.value.toLowerCase();

export function sourceLabel(s: Pick<StreamSource, 'kind' | 'value'>): string {
  if (s.kind === 'category') return s.value;
  if (s.kind === 'author') return 'by ' + s.value;
  return '“' + s.value + '”';
}

export function sourceTitle(s: Pick<StreamSource, 'kind' | 'value'>): string {
  return s.kind === 'category' ? CATEGORY_MAP[s.value] ?? s.value : sourceLabel(s);
}

const quote = (v: string) => '"' + v.replace(/"/g, '') + '"';

function clause(s: StreamSource): string {
  switch (s.kind) {
    case 'category': return 'cat:' + s.value;
    case 'keyword': return 'all:' + quote(s.value);
    case 'author': return 'au:' + quote(s.value);
    case 'query': return '(' + s.value + ')';
  }
}

// One arXiv API query (raw syntax) for the whole stream, newest submissions first.
export function streamQuery(sources: StreamSource[]): string {
  return sources.map(clause).join(' OR ');
}

// Which of the user's sources a paper came from, for the "via" label on cards.
export function matchSource(paper: ArxivPaper, sources: StreamSource[]): StreamSource | undefined {
  const text = (paper.title + ' ' + paper.summary).toLowerCase();
  const authors = paper.authors.join(', ').toLowerCase();
  return sources.find((s) => {
    if (s.kind === 'category') return paper.categories?.includes(s.value) || paper.category === s.value;
    if (s.kind === 'keyword') return text.includes(s.value.toLowerCase());
    if (s.kind === 'author') return s.value.toLowerCase().split(/\s+/).every((part) => authors.includes(part));
    return false;
  });
}

// A search box query becomes a keyword source unless it already uses arXiv field syntax.
export function sourceFromQuery(query: string): Pick<StreamSource, 'kind' | 'value'> {
  return /\b(au|ti|abs|cat|all|co|jr|rn):/.test(query) ? { kind: 'query', value: query } : { kind: 'keyword', value: query };
}
