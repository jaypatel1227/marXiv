export type AgentGrantId =
  | 'papers.attached' | 'stream.config' | 'stream.feed'
  | 'shelf.read' | 'notes.read' | 'sessions.read';

interface AgentGrant {
  readonly id: AgentGrantId;
  readonly label: string;
  readonly description: string;
  readonly dataExposed: readonly string[];
  readonly toolNames: readonly string[];
}

export const AGENT_GRANTS = {
  'papers.attached': {
    id: 'papers.attached', label: 'Attached papers', description: 'Read papers attached to this chat.',
    dataExposed: ['Public paper metadata, abstracts, section outlines and section excerpts'],
    toolNames: ['listAttachedPapers', 'getPaperAbstract', 'readPaperOutline', 'readPaperSection'],
  },
  'stream.config': {
    id: 'stream.config', label: 'Stream rules', description: 'See how your stream is configured.',
    dataExposed: ['Include and exclude rules, matching mode, and compiled search query'],
    toolNames: ['getStreamRules'],
  },
  'stream.feed': {
    id: 'stream.feed', label: 'Loaded stream papers', description: 'Read a bounded snapshot of the stream already loaded in your browser.',
    dataExposed: ['Public metadata and abstracts of loaded papers'],
    toolNames: ['listStreamPapers', 'getStreamPaperDetails'],
  },
  'shelf.read': {
    id: 'shelf.read', label: 'Shelf and reading activity', description: 'See your saved papers and reading progress.',
    dataExposed: ['Shelf status, section progress, last section, timestamps and read paper IDs'],
    toolNames: ['getReadingShelf', 'getReadPapers'],
  },
  'notes.read': {
    id: 'notes.read', label: 'Personal notes', description: 'Share excerpts from your local notes with the model.',
    dataExposed: ['Annotated paper titles, note counts, previews and excerpts'],
    toolNames: ['getPaperNotes', 'listAnnotatedPapers'],
  },
  'sessions.read': {
    id: 'sessions.read', label: 'Past agent sessions', description: 'See metadata about past chats, but not their transcripts.',
    dataExposed: ['Session IDs, update times, attached paper IDs and titles, and message counts'],
    toolNames: ['listPastAgentSessions'],
  },
} as const satisfies Record<AgentGrantId, AgentGrant>;

export const STREAM_TRIAGE_PRESET = ['stream.config', 'stream.feed', 'shelf.read'] as const;

export const AGENT_PRESETS = {
  'paper-chat': ['papers.attached'],
  'stream-triage': STREAM_TRIAGE_PRESET,
  'research-assistant': ['papers.attached', ...STREAM_TRIAGE_PRESET],
} as const satisfies Record<string, readonly AgentGrantId[]>;

export function describeGrants(grants: Iterable<AgentGrantId>): AgentGrant[] {
  return [...new Set(grants)].filter(id => Object.hasOwn(AGENT_GRANTS, id)).map(id => ({
    ...AGENT_GRANTS[id],
    dataExposed: [...AGENT_GRANTS[id].dataExposed],
    toolNames: [...AGENT_GRANTS[id].toolNames],
  }));
}

export function summarizeSharedAccess(grants: Iterable<AgentGrantId>): string {
  const active = new Set(grants);
  const labels: string[] = [];
  if (active.has('papers.attached')) labels.push('this paper');
  if (active.has('stream.feed')) labels.push('stream');
  else if (active.has('stream.config')) labels.push('stream rules');
  if (active.has('shelf.read')) labels.push('shelf');
  if (active.has('notes.read')) labels.push('notes');
  if (active.has('sessions.read')) labels.push('chat history details');
  if (!labels.length) return 'No extra context';
  const summary = labels.length > 3 ? [...labels.slice(0, 2), `${labels.length - 2} more`] : labels;
  const text = summary.join(' + ');
  return text[0].toUpperCase() + text.slice(1);
}
