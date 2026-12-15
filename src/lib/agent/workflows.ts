import { AGENT_PRESETS } from './grants';
import { PaperAgentError } from './provider';
import {
  createPaperAgent, createTurnTransport, PaperAgentSession,
  type PaperAgentOptions, type PaperAgentSessionOptions, type StreamTriageTurnOptions,
} from './session';
import { parseStreamRecommendations, STREAM_TRIAGE_INSTRUCTIONS } from './stream-triage';
import { readSeenPaperIds, snapshotStreamPapers } from './tools';

export { parseStreamRecommendations, type StreamRecommendation } from './stream-triage';

function triageOptions<T extends PaperAgentOptions>(options: T): T {
  const grants = options.grants ?? AGENT_PRESETS['stream-triage'];
  if (!grants.includes('stream.feed')) throw new PaperAgentError('grant_required');
  return { ...options, grants: [...grants], streamPapers: snapshotStreamPapers(options.streamPapers ?? []) };
}

export function createStreamTriageAgent(options: PaperAgentOptions) {
  return createPaperAgent(triageOptions(options), STREAM_TRIAGE_INSTRUCTIONS);
}

export function createStreamTriageTransport(options: PaperAgentOptions) {
  const prepared = triageOptions(options);
  return createTurnTransport(prepared, STREAM_TRIAGE_INSTRUCTIONS, async signal => {
    signal?.throwIfAborted();
    const seen = prepared.grants?.includes('shelf.read') ? await readSeenPaperIds(prepared.readers ?? {}) : undefined;
    return text => ({ recommendations: parseStreamRecommendations(text, prepared.streamPapers ?? [], { seen }) });
  });
}

export function triageStream(options: PaperAgentSessionOptions, turnOptions?: StreamTriageTurnOptions) {
  return new PaperAgentSession(triageOptions(options)).triageStream(turnOptions);
}
