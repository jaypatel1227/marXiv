import { tool, type ToolSet } from 'ai';
import { z } from 'zod';
import { normalizeArxivId, type ArxivPaper } from '../arxiv';
import { getAllAgentSessions, getAllNotes, getNotesForPaper, getSetting } from '../storage';
import { streamQuery } from '../stream';
import { CitationRegistry } from './citations';
import { AGENT_GRANTS, AGENT_PRESETS, type AgentGrantId } from './grants';
import { loadPaperContext, type LoadPaperContextOptions } from './paper-context';
import { basePaperId as baseId } from './stream-triage';
import type { AgentPaperRef, PaperContext } from './types';

const defaultReaders = {
  readStreamSources: () => getSetting('streamSources'),
  readStreamMatch: () => getSetting('streamMatch'),
  readShelf: () => getSetting('readingShelf'),
  readReadPapers: () => getSetting('readPapers'),
  readNotes: getNotesForPaper,
  readAnnotatedPapers: getAllNotes,
  readPastSessions: getAllAgentSessions,
};

export type AgentDataReaders = typeof defaultReaders;

export interface PaperToolsOptions extends Omit<LoadPaperContextOptions, 'signal'> {
  getAttachedPapers?: () => readonly AgentPaperRef[];
  streamPapers?: readonly ArxivPaper[];
  grants?: readonly AgentGrantId[];
  readers?: Partial<AgentDataReaders>;
  extraTools?: ToolSet;
  citationRegistry?: CitationRegistry;
}

const byPaper = z.object({ paperId: z.string().min(1).max(80) });
const MAX_TOOL_TEXT = 8_000;
const MAX_STREAM_PAPERS = 100;
const pageInput = z.object({
  offset: z.number().int().min(0).max(1_000_000).default(0),
  limit: z.number().int().min(1).max(25).default(10),
});
const noPaper = { error: 'Only papers attached to this session are available.' } as const;
const noStreamPaper = { error: 'Only papers in the loaded stream snapshot are available.' } as const;

/** Copy the public fields explicitly so caller-supplied metadata cannot include private payloads. */
export function copyPaperRef(paper: AgentPaperRef): AgentPaperRef {
  return { shortId: paper.shortId, title: paper.title, summary: paper.summary, authors: [...paper.authors] };
}

export function snapshotStreamPapers(papers: readonly ArxivPaper[]): ArxivPaper[] {
  const snapshot = new Map<string, ArxivPaper>();
  for (const paper of papers) {
    const shortId = normalizeArxivId(paper.shortId);
    if (!shortId || snapshot.has(shortId)) continue;
    const { id, published, updated, category, categories, links, pdfLink } = paper;
    snapshot.set(shortId, {
      ...copyPaperRef(paper), shortId, id, published, updated, category, categories: [...categories],
      authors: [...paper.authors], links: links.map(({ rel, href, type, title }) => ({ rel, href, type, title })), pdfLink,
    });
    if (snapshot.size === MAX_STREAM_PAPERS) break;
  }
  return [...snapshot.values()];
}

export async function readSeenPaperIds(readers: Partial<AgentDataReaders>): Promise<Set<string>> {
  const [ids, shelf] = await Promise.all([
    (readers.readReadPapers ?? defaultReaders.readReadPapers)(),
    (readers.readShelf ?? defaultReaders.readShelf)(),
  ]);
  return new Set([
    ...(ids ?? []).map(baseId),
    ...Object.entries(shelf ?? {}).flatMap(([id, entry]) => entry.status === 'done' ? [baseId(id)] : []),
  ]);
}

function page<T>(items: T[], offset: number, limit: number) {
  return { items: items.slice(offset, offset + limit), total: items.length, nextOffset: offset + limit < items.length ? offset + limit : null };
}

export function createPaperTools({
  getAttachedPapers = () => [], grants = AGENT_PRESETS['paper-chat'], extraTools, readers,
  streamPapers = [], citationRegistry = new CitationRegistry(), ...contextOptions
}: PaperToolsOptions): ToolSet {
  const allowed = new Set(grants);
  const read = { ...defaultReaders, ...readers };
  const stream = allowed.has('stream.feed') ? snapshotStreamPapers(streamPapers) : [];
  const streamById = new Map(stream.map(paper => [paper.shortId, paper]));
  const contextCache = new Map<string, Promise<PaperContext>>();
  const cite = (paper: AgentPaperRef, anchorId: string, sectionHeading: string, source: 'abstract' | 'html-section', text: string) =>
    citationRegistry.issue({ paperId: paper.shortId, paperTitle: paper.title, anchorId, sectionHeading, source, excerpt: text.slice(0, 320) });
  const attached = (id: string) => {
    const normalized = normalizeArxivId(id);
    return normalized ? getAttachedPapers().find(paper => paper.shortId === normalized) : undefined;
  };
  const contextFor = (paper: AgentPaperRef, signal?: AbortSignal) => {
    signal?.throwIfAborted();
    let cached = contextCache.get(paper.shortId);
    if (!cached) {
      cached = loadPaperContext(paper, { ...contextOptions, signal }).then(result => {
        if (result.source === 'abstract-only') contextCache.delete(paper.shortId);
        return result;
      }, (error: unknown) => {
        contextCache.delete(paper.shortId);
        throw error;
      });
      contextCache.set(paper.shortId, cached);
    }
    return cached;
  };

  const tools = {
    listAttachedPapers: tool({
      description: 'List the arXiv papers attached to this chat.',
      inputSchema: z.object({}),
      execute: () => getAttachedPapers().map(({ shortId, title, authors }) => ({ shortId, title, authors: [...authors] })),
    }),
    getPaperAbstract: tool({
      description: 'Read the abstract and public metadata for an attached arXiv ID.',
      inputSchema: byPaper,
      execute: ({ paperId }) => {
        const paper = attached(paperId);
        if (!paper) return noPaper;
        const summary = paper.summary.slice(0, MAX_TOOL_TEXT);
        return { ...copyPaperRef(paper), summary, citationId: summary.trim() ? cite(paper, 'abstract', 'Abstract', 'abstract', summary) : undefined };
      },
    }),
    readPaperOutline: tool({
      description: 'List available section titles and numbers for an attached paper; report whether only an abstract is available.',
      inputSchema: byPaper,
      execute: async ({ paperId }, { abortSignal }) => {
        const paper = attached(paperId);
        if (!paper) return noPaper;
        const { source, truncated, sections } = await contextFor(paper, abortSignal);
        abortSignal?.throwIfAborted();
        return { source, truncated, sections: sections.map(({ index, anchorId, heading, charCount }) => ({ index, anchorId, heading, charCount })) };
      },
    }),
    readPaperSection: tool({
      description: 'Read a bounded excerpt from an attached paper by zero-based section index or heading text.',
      inputSchema: byPaper.extend({
        index: z.number().int().nonnegative().optional(),
        heading: z.string().trim().min(1).max(200).optional(),
      }),
      execute: async ({ paperId, index, heading }, { abortSignal }) => {
        const paper = attached(paperId);
        if (!paper) return noPaper;
        if (index === undefined && heading === undefined) return { error: 'Provide a section index or heading.' };
        const { source, truncated, sections } = await contextFor(paper, abortSignal);
        abortSignal?.throwIfAborted();
        const query = heading?.toLowerCase();
        const section = index !== undefined
          ? sections.find(section => section.index === index)
          : sections.find(section => section.heading.toLowerCase() === query) ??
            sections.find(section => query && section.heading.toLowerCase().includes(query));
        if (!section) return { source, error: 'No matching section is available.' };
        const text = section.text.slice(0, MAX_TOOL_TEXT);
        const citationId = section.anchorId && cite(paper, section.anchorId, section.heading, source === 'abstract-only' ? 'abstract' : 'html-section', text);
        return { ...section, text, source, citationId, truncated: truncated || text.length < section.charCount };
      },
    }),
    getStreamRules: tool({
      description: 'Read the configured include/exclude rules and how they combine. Do not execute the compiled query.',
      inputSchema: z.object({}),
      execute: async () => {
        const [storedSources, match] = await Promise.all([read.readStreamSources(), read.readStreamMatch()]);
        const sources = (storedSources ?? []).map(({ kind, value, exclude, addedAt }) => ({ kind, value, exclude, addedAt }));
        const mode = match ?? 'any';
        return { sources, match: mode, query: streamQuery(sources, mode) };
      },
    }),
    listStreamPapers: tool({
      description: 'Page through loaded stream papers, filtering locally by category, words in title/abstract, or unread status (requires shelf access).',
      inputSchema: pageInput.extend({
        category: z.string().trim().min(1).max(80).optional(),
        query: z.string().trim().min(1).max(200).optional(),
        unreadOnly: z.boolean().optional(),
      }),
      execute: async ({ offset, limit, category, query, unreadOnly }) => {
        if (unreadOnly && !allowed.has('shelf.read')) return { error: 'Unread filtering requires the shelf.read grant.' };
        const seen = unreadOnly ? await readSeenPaperIds(read) : undefined;
        const terms = query?.toLowerCase().split(/\s+/);
        const papers = stream.filter(paper =>
          (!seen || !seen.has(baseId(paper.shortId))) &&
          (!category || paper.category === category || paper.categories.includes(category)) &&
          (!terms || terms.every(term => (paper.title + ' ' + paper.summary).toLowerCase().includes(term))));
        return page(papers.map(({ shortId, title, authors, category, summary, published }) => ({
          shortId, title, authors, category, published, preview: summary.slice(0, 240),
        })), offset, limit);
      },
    }),
    getStreamPaperDetails: tool({
      description: 'Get metadata and abstract for one paper from the loaded stream snapshot.',
      inputSchema: byPaper,
      execute: ({ paperId }) => {
        const id = normalizeArxivId(paperId);
        const paper = id && streamById.get(id);
        if (!paper) return noStreamPaper;
        const summary = paper.summary.slice(0, MAX_TOOL_TEXT);
        return { ...paper, summary, citationId: summary.trim() ? cite(paper, 'abstract', 'Abstract', 'abstract', summary) : undefined };
      },
    }),
    getReadingShelf: tool({
      description: 'List saved papers and reading progress, optionally filtered by status.',
      inputSchema: pageInput.extend({ status: z.enum(['queued', 'reading', 'done']).optional() }),
      execute: async ({ offset, limit, status }) => {
        const shelf = await read.readShelf();
        const entries = Object.values(shelf ?? {}).filter(entry => !status || entry.status === status)
          .sort((a, b) => b.updatedAt - a.updatedAt)
          .map(({ shortId, title, authors, category, status, sectionsRead, sectionCount, lastSection, addedAt, updatedAt }) =>
            ({ shortId, title, authors, category, status, sectionsRead, sectionCount, lastSection, addedAt, updatedAt }));
        return page(entries, offset, limit);
      },
    }),
    getReadPapers: tool({
      description: 'List IDs of papers marked read and overlap with any granted attached papers or stream snapshot.',
      inputSchema: pageInput,
      execute: async ({ offset, limit }) => {
        const ids = [...new Set((await read.readReadPapers() ?? []).map(baseId))];
        const readIds = new Set(ids);
        const matches = (papers: readonly AgentPaperRef[]) => papers.map(paper => paper.shortId).filter(id => readIds.has(baseId(id)));
        return {
          ...page(ids, offset, limit),
          ...(allowed.has('papers.attached') && { attached: matches(getAttachedPapers()) }),
          ...(allowed.has('stream.feed') && { stream: matches(stream) }),
        };
      },
    }),
    getPaperNotes: tool({
      description: 'Read bounded excerpts from the user’s local notes for one arXiv ID.',
      inputSchema: byPaper,
      execute: async ({ paperId }, { abortSignal }) => {
        const id = normalizeArxivId(paperId);
        if (!id) return { error: 'Invalid arXiv identifier.' };
        abortSignal?.throwIfAborted();
        const notes = await read.readNotes(id) ?? (id !== baseId(id) ? await read.readNotes(baseId(id)) : undefined);
        abortSignal?.throwIfAborted();
        let remaining = MAX_TOOL_TEXT;
        const excerpts: string[] = [];
        for (const { content } of notes?.notes ?? []) {
          if (remaining <= 0) break;
          const excerpt = content.slice(0, remaining);
          if (excerpt) excerpts.push(excerpt);
          remaining -= excerpt.length;
        }
        return { excerpts };
      },
    }),
    listAnnotatedPapers: tool({
      description: 'List local papers with notes, note counts, and short previews. Use the paper ID to request more detail.',
      inputSchema: pageInput,
      execute: async ({ offset, limit }) => {
        const { notes, total } = await read.readAnnotatedPapers(offset, limit);
        return {
          items: notes.slice(0, limit).map(({ paperId, paperTitle, notes }) => ({
            paperId, paperTitle, noteCount: notes.length, previews: notes.slice(0, 2).map(note => note.content.slice(0, 160)),
          })),
          total, nextOffset: offset + limit < total ? offset + limit : null,
        };
      },
    }),
    listPastAgentSessions: tool({
      description: 'List metadata for past local chats; never includes message text or transcripts.',
      inputSchema: pageInput,
      execute: async ({ offset, limit }) => {
        const sessions = await read.readPastSessions();
        const result = page([...sessions].sort((a, b) => b.updatedAt - a.updatedAt), offset, limit);
        return { ...result, items: result.items.map(({ id, updatedAt, paperIds, papers, messages }) => ({
          id, updatedAt, paperIds, paperTitles: papers.map(paper => paper.title), messageCount: messages.length,
        })) };
      },
    }),
  } satisfies ToolSet;
  const reserved = new Set<string>(Object.values(AGENT_GRANTS).flatMap(grant => [...grant.toolNames]));
  const composed: ToolSet = Object.fromEntries(Object.entries(extraTools ?? {}).filter(([name]) => !reserved.has(name)));
  for (const grant of Object.values(AGENT_GRANTS)) {
    if (allowed.has(grant.id)) for (const name of grant.toolNames) composed[name] = tools[name];
  }
  return composed;
}
