import type { ArxivPaper } from './arxiv';
import { CATEGORY_MAP } from './categories';
import type { StreamMatch, StreamSource, StreamSourceKind } from './storage';

type SourceLike = Pick<StreamSource, 'kind' | 'value' | 'exclude'>;

export const FIELD_LABEL: Record<StreamSourceKind, string> = {
  category: 'Category', keyword: 'Keyword', title: 'Title', abstract: 'Abstract', author: 'Author', query: 'arXiv query',
};

export const sourceKey = (s: SourceLike) => (s.exclude ? '-' : '') + s.kind + ':' + s.value.toLowerCase();

export function sourceLabel(s: SourceLike): string {
  const base = s.kind === 'category' ? s.value
    : s.kind === 'author' ? 'by ' + s.value
    : s.kind === 'title' ? 'title “' + s.value + '”'
    : s.kind === 'abstract' ? 'abstract “' + s.value + '”'
    : s.kind === 'query' ? s.value
    : '“' + s.value + '”';
  return s.exclude ? 'not ' + base : base;
}

export const isValidSource = (s: SourceLike) => Boolean(s.value.trim()) && (s.kind !== 'category' || Boolean(CATEGORY_MAP[s.value]));

const quote = (v: string) => '"' + v.replace(/"/g, '').trim() + '"';

function clause(s: SourceLike): string {
  switch (s.kind) {
    case 'category': return 'cat:' + s.value;
    case 'keyword': return 'all:' + quote(s.value);
    case 'title': return 'ti:' + quote(s.value);
    case 'abstract': return 'abs:' + quote(s.value);
    case 'author': return 'au:' + quote(s.value);
    case 'query': return '(' + s.value + ')';
  }
}

const group = (parts: string[], op: string) => (parts.length > 1 ? '(' + parts.join(' ' + op + ' ') + ')' : parts[0] ?? '');

// One arXiv API query (raw syntax) for the whole stream, newest submissions first.
export function streamQuery(sources: StreamSource[], match: StreamMatch = 'any'): string {
  const valid = sources.filter(isValidSource);
  const include = group(valid.filter((s) => !s.exclude).map(clause), match === 'all' ? 'AND' : 'OR');
  const exclude = group(valid.filter((s) => s.exclude).map(clause), 'OR');
  if (!include) return '';
  return exclude ? include + ' ANDNOT ' + exclude : include;
}

export function sourceMatches(paper: ArxivPaper, s: SourceLike): boolean {
  const v = s.value.toLowerCase();
  switch (s.kind) {
    case 'category': return paper.categories?.includes(s.value) || paper.category === s.value;
    case 'keyword': return (paper.title + ' ' + paper.summary).toLowerCase().includes(v);
    case 'title': return paper.title.toLowerCase().includes(v);
    case 'abstract': return paper.summary.toLowerCase().includes(v);
    case 'author': { const authors = paper.authors.join(', ').toLowerCase(); return v.split(/\s+/).every((part) => authors.includes(part)); }
    case 'query': return false;
  }
}

// Which of the user's include rules a paper came from, for the "via" label on cards.
export function matchSource(paper: ArxivPaper, sources: StreamSource[]): StreamSource | undefined {
  return sources.find((s) => !s.exclude && sourceMatches(paper, s));
}

// A search box query becomes a keyword source unless it already uses arXiv field syntax.
export function sourceFromQuery(query: string): Pick<StreamSource, 'kind' | 'value'> {
  return /\b(au|ti|abs|cat|all|co|jr|rn):/.test(query) ? { kind: 'query', value: query } : { kind: 'keyword', value: query };
}
