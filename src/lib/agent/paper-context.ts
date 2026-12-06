import { fetchArxivHtml } from '../arxiv';
import type { AgentPaperRef, PaperContext, PaperSection } from './types';

const DEFAULT_CHAR_BUDGET = 40_000;
const ignoredTags = 'script, style, template, iframe, object, svg, nav, footer, .ltx_page_footer, .ltx_bibliography';
const blockTags = /^(?:p|div|section|article|li|br|tr|figure|blockquote|pre)$/i;

type PaperPart = { heading: string } | { text: string };

function normalizeText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function readWithDom(html: string): PaperPart[] {
  const document = new DOMParser().parseFromString('', 'text/html');
  const template = document.createElement('template');
  template.innerHTML = html;
  const root = template.content.querySelector('article, .ltx_document, main');
  if (!root) return [];
  root.querySelectorAll(ignoredTags).forEach(node => node.remove());
  const parts: PaperPart[] = [];
  const visit = (node: Node) => {
    if (node.nodeType === 3) {
      parts.push({ text: node.textContent ?? '' });
      return;
    }
    if (node.nodeType !== 1) return;
    const element = node as Element;
    const tag = element.localName;
    if (/^h[1-6]$/.test(tag)) {
      parts.push({ heading: element.textContent ?? '' });
      return;
    }
    if (tag === 'math' && element.hasAttribute('alttext')) {
      parts.push({ text: ' ' + element.getAttribute('alttext') + ' ' });
      return;
    }
    if (blockTags.test(tag)) parts.push({ text: ' ' });
    element.childNodes.forEach(visit);
    if (blockTags.test(tag)) parts.push({ text: ' ' });
  };
  visit(root);
  return parts;
}

const namedEntities: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”',
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (whole: string, entity: string) => {
    if (entity[0] !== '#') return namedEntities[entity] ?? whole;
    const hex = entity[1].toLowerCase() === 'x';
    const point = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : '\uFFFD';
  });
}

function readWithoutDom(html: string): PaperPart[] {
  const inert = html.replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|template|iframe|object|svg|nav|footer)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ');
  const article = /<(article|main)\b[^>]*>([\s\S]*?)<\/\1\s*>/i.exec(inert)?.[2];
  if (!article) return [];
  const toText = (markup: string) => decodeEntities(markup.replace(
    /<(\/?)([\w:-]+)(?:[^"'>]|"[^"]*"|'[^']*')*>/g,
    (_whole, _slash, tag: string) => blockTags.test(tag) ? ' ' : '',
  ));
  const parts: PaperPart[] = [];
  let previous = 0;
  for (const match of article.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi)) {
    parts.push({ text: toText(article.slice(previous, match.index)) }, { heading: toText(match[2]) });
    previous = match.index + match[0].length;
  }
  parts.push({ text: toText(article.slice(previous)) });
  return parts;
}

/** Parse in an inert document; remote markup is never inserted into the page. */
export function extractPaperDocument(html: string): PaperSection[] {
  const parts = typeof DOMParser === 'undefined' ? readWithoutDom(html) : readWithDom(html);
  const sections: PaperSection[] = [];
  let heading = 'Overview';
  let body: string[] = [];
  const flush = () => {
    const text = normalizeText(body.join(''));
    if (text) sections.push({ index: sections.length, heading, text, charCount: text.length });
    body = [];
  };
  for (const part of parts) {
    if ('heading' in part) {
      flush();
      heading = normalizeText(part.heading) || 'Untitled section';
    } else {
      body.push(part.text);
    }
  }
  flush();
  return sections;
}

export interface LoadPaperContextOptions {
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  maxCharacters?: number;
}

export async function loadPaperContext(
  paper: AgentPaperRef,
  { signal, fetchImpl, maxCharacters = DEFAULT_CHAR_BUDGET }: LoadPaperContextOptions = {},
): Promise<PaperContext> {
  signal?.throwIfAborted();
  if (!Number.isSafeInteger(maxCharacters) || maxCharacters < 1) {
    throw new RangeError('Paper context character budget must be a positive integer.');
  }
  let sections: PaperSection[] = [];
  try {
    const html = await fetchArxivHtml(paper.shortId, { signal, fetchImpl });
    if (html) sections = extractPaperDocument(html);
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof Error && error.name === 'AbortError') throw error;
  }
  signal?.throwIfAborted();
  const abstractOnly = sections.length === 0;
  if (abstractOnly && paper.summary) {
    const text = normalizeText(paper.summary);
    if (text) sections = [{ index: 0, heading: 'Abstract', text, charCount: text.length }];
  }
  let remaining = maxCharacters;
  let truncated = false;
  const bounded: PaperSection[] = [];
  for (const section of sections) {
    if (remaining < section.charCount) truncated = true;
    if (!remaining) break;
    const text = section.text.slice(0, remaining).trimEnd();
    bounded.push({ ...section, text, charCount: text.length });
    remaining -= Math.min(section.charCount, remaining);
  }
  return {
    source: abstractOnly ? 'abstract-only' : truncated ? 'truncated-html' : 'full-html',
    sections: bounded, truncated,
  };
}
