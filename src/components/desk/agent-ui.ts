import type { ArxivPaper } from '@/lib/arxiv';
import type { PaperCitation } from '@/lib/agent/citations';
import type { ShelfStatus } from '@/lib/storage';

export type AgentView = 'chat' | 'stream' | null;

export function isNearTranscriptEnd({ clientHeight, scrollHeight, scrollTop }: Pick<HTMLElement, 'clientHeight' | 'scrollHeight' | 'scrollTop'>) {
  return scrollHeight - scrollTop - clientHeight < 80;
}

export function queueRecommendation(
  paper: ArxivPaper, current: ShelfStatus | undefined, save: (paper: ArxivPaper, status: ShelfStatus) => Promise<void>,
): Promise<void> | undefined {
  if (current === undefined) return save(paper, 'queued');
}

export function citationSegments(text: string, citations: readonly PaperCitation[]) {
  const verified = new Map(citations.map(citation => [citation.refId, citation]));
  const segments: Array<string | PaperCitation> = [];
  let cursor = 0;
  let afterCitation = false;
  const trimBeforePunctuation = (value: string) => value.replace(/^\s+(?=[.,;:!?])/u, '');
  for (const match of text.matchAll(/\[(cite:[^\s\[\]]+)\]/g)) {
    const citation = verified.get(match[1]);
    const gap = text.slice(cursor, match.index);
    const before = afterCitation ? trimBeforePunctuation(gap) : gap;
    cursor = match.index + match[0].length;
    const preceding = !citation && /^[.,;:!?]/.test(text.slice(cursor)) ? before.trimEnd() : before;
    if (preceding) segments.push(preceding);
    if (citation) segments.push(citation);
    afterCitation = Boolean(citation) || (afterCitation && !gap.trim());
  }
  if (cursor < text.length) segments.push(afterCitation ? trimBeforePunctuation(text.slice(cursor)) : text.slice(cursor));
  return segments;
}

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

export function chatAge(updatedAt: number, now = Date.now()) {
  const minutes = Math.max(0, Math.floor((now - updatedAt) / 60_000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return relative.format(-minutes, 'minute');
  if (minutes < 1440) return relative.format(-Math.floor(minutes / 60), 'hour');
  if (minutes < 10_080) return relative.format(-Math.floor(minutes / 1440), 'day');
  return new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(updatedAt);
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

export function agentActivity(toolName: string, input?: unknown) {
  if (toolName === 'readPaperSection' && input && typeof input === 'object' && 'heading' in input && typeof input.heading === 'string' && input.heading.trim()) {
    return `Reading ${input.heading.trim().slice(0, 80)}…`;
  }
  return (toolLabels[toolName] ?? 'Reading context') + '…';
}
