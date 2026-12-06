import { tool, type ToolSet } from 'ai';
import { z } from 'zod';
import { normalizeArxivId } from '../arxiv';
import { getNotesByPaperId } from '../storage';
import { loadPaperContext, type LoadPaperContextOptions } from './paper-context';
import type { AgentPaperRef, PaperContext } from './types';

export interface PaperToolsOptions extends Omit<LoadPaperContextOptions, 'signal'> {
  getAttachedPapers: () => readonly AgentPaperRef[];
  allowNotesAccess?: boolean;
  extraTools?: ToolSet;
  readNotes?: typeof getNotesByPaperId;
}

const byPaper = z.object({ paperId: z.string().min(1).max(80) });
const MAX_TOOL_TEXT = 8_000;
const noPaper = { error: 'Only papers attached to this session are available.' } as const;

/** Copy the public fields explicitly so caller-supplied metadata cannot include private payloads. */
export function copyPaperRef(paper: AgentPaperRef): AgentPaperRef {
  return { shortId: paper.shortId, title: paper.title, summary: paper.summary, authors: [...paper.authors] };
}

export function createPaperTools({
  getAttachedPapers, allowNotesAccess = false, extraTools, readNotes, ...contextOptions
}: PaperToolsOptions) {
  const contextCache = new Map<string, Promise<PaperContext>>();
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
        return paper ? { ...copyPaperRef(paper), summary: paper.summary.slice(0, MAX_TOOL_TEXT) } : noPaper;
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
        return { source, truncated, sections: sections.map(({ index, heading, charCount }) => ({ index, heading, charCount })) };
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
        return { ...section, text, source, truncated: truncated || text.length < section.charCount };
      },
    }),
  };
  const composed: ToolSet = { ...extraTools, ...tools };
  delete composed.getPaperNotes;
  if (allowNotesAccess) {
    composed.getPaperNotes = tool({
      description: 'Read local notes for an attached paper. The user has opted in to sharing their notes with the model.',
      inputSchema: byPaper,
      execute: async ({ paperId }, { abortSignal }) => {
        const paper = attached(paperId);
        if (!paper) return noPaper;
        abortSignal?.throwIfAborted();
        const notes = await (readNotes ?? getNotesByPaperId)(paper.shortId);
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
    });
  }
  return { ...composed, ...tools };
}
