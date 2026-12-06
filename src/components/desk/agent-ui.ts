import type { ArxivPaper } from '@/lib/arxiv';
import type { PaperCitation } from '@/lib/agent/citations';
import type { ShelfStatus } from '@/lib/storage';

export type AgentView = 'chat' | 'stream' | null;

export function queueRecommendation(
  paper: ArxivPaper, current: ShelfStatus | undefined, save: (paper: ArxivPaper, status: ShelfStatus) => Promise<void>,
): Promise<void> | undefined {
  if (current === undefined) return save(paper, 'queued');
}

export function citationSegments(text: string, citations: readonly PaperCitation[]) {
  const verified = new Map(citations.map(citation => [citation.refId, citation]));
  const segments: Array<string | PaperCitation> = [];
  let cursor = 0;
  for (const match of text.matchAll(/\[(cite:[^\s\[\]]+)\]/g)) {
    const citation = verified.get(match[1]);
    const before = text.slice(cursor, match.index);
    cursor = match.index + match[0].length;
    const preceding = !citation && /^[.,;:!?]/.test(text.slice(cursor)) ? before.trimEnd() : before;
    if (preceding) segments.push(preceding);
    if (citation) segments.push(citation);
  }
  if (cursor < text.length) segments.push(text.slice(cursor));
  return segments;
}

const toolLabels: Record<string, string> = {
  listAttachedPapers: 'Checking attached papers',
  getPaperAbstract: 'Reading the abstract',
  readPaperOutline: 'Reading the section outline',
  readPaperSection: 'Reading a paper section',
  getStreamRules: 'Checking stream rules',
  listStreamPapers: 'Looking through loaded papers',
  getStreamPaperDetails: 'Reading a stream paper',
  getReadingShelf: 'Checking your shelf',
  getReadPapers: 'Checking which papers you’ve read',
  getPaperNotes: 'Reading granted notes',
  listAnnotatedPapers: 'Checking annotated papers',
  listPastAgentSessions: 'Checking past chat summaries',
};

export function agentActivity(toolName: string) {
  return (toolLabels[toolName] ?? 'Reading context') + '…';
}
