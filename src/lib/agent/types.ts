import type { LanguageModelUsage } from 'ai';
import type { PaperCitation } from './citations';

/** Public paper metadata; never includes notes or credentials. */
export interface AgentPaperRef {
  shortId: string;
  title: string;
  summary: string;
  authors: readonly string[];
}

export interface PaperSection {
  index: number;
  anchorId?: string;
  heading: string;
  text: string;
  charCount: number;
}

export interface PaperContext {
  source: 'full-html' | 'truncated-html' | 'abstract-only';
  sections: PaperSection[];
  truncated: boolean;
}

export type PaperPromptIntent =
  | { type: 'ask'; question: string }
  | { type: 'summarize' }
  | { type: 'triage-stream' }
  | { type: 'clarify'; target: string; question?: string };

/** Only final messages and cited sources are persisted. */
export type AgentMessage =
  | { role: 'user'; content: string; intent?: PaperPromptIntent }
  | { role: 'assistant'; content: string; usage?: LanguageModelUsage; citations?: PaperCitation[] };

export interface AgentSessionSnapshot {
  id: string;
  updatedAt: number;
  paperIds: string[];
  papers: AgentPaperRef[];
  messages: AgentMessage[];
}

export interface AgentSessionStore {
  get(id: string): Promise<AgentSessionSnapshot | undefined>;
  list(paperId?: string): Promise<AgentSessionSnapshot[]>;
  save(snapshot: AgentSessionSnapshot): Promise<void>;
  delete(id: string): Promise<void>;
}

export type PaperAgentErrorCode =
  | 'missing_api_key' | 'unauthorized' | 'insufficient_credits'
  | 'rate_limited' | 'model_unavailable' | 'aborted' | 'network_error'
  | 'provider_error' | 'browser_required' | 'turn_in_progress' | 'invalid_prompt' | 'grant_required';
