import { z } from 'zod';
import { normalizeArxivId, type ArxivPaper } from '../arxiv';

export const STREAM_TRIAGE_INSTRUCTIONS = [
  'Review the loaded stream snapshot and recommend papers the reader might want to read next.',
  'Use available stream rules, shelf, and reading history to ground recommendations. Ask listStreamPapers for unreadOnly if the shelf tools are granted.',
  'Use only granted tools; use notes for personalization only if granted. Never invent a paper, reading preference, or interest signal.',
  'Respond with JSON only: {"recommendations":[{"paperId":"exact loaded arXiv ID","title":"paper title","relevance":"high or medium","reason":"why it fits","matchedSignals":["specific observed signal"]}]}.',
  'Return an empty recommendations array if nothing is a good match.',
].join(' ');

export const MAX_RECOMMENDATIONS = 10;
export const basePaperId = (id: string) => id.replace(/v\d+$/, '');

const recommendation = z.object({
  paperId: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1),
  relevance: z.enum(['high', 'medium']),
  reason: z.string().trim().min(1).max(800),
  matchedSignals: z.array(z.string().trim().min(1).max(200)).min(1).max(8),
});

export type StreamRecommendation = z.infer<typeof recommendation>;

export function parseStreamRecommendations(
  text: string,
  streamPapers: readonly Pick<ArxivPaper, 'shortId' | 'title'>[],
  { seen = new Set<string>(), limit = MAX_RECOMMENDATIONS }: { seen?: ReadonlySet<string>; limit?: number } = {},
): StreamRecommendation[] {
  if (!Number.isInteger(limit) || limit < 1 || text.length > 60_000) return [];
  let decoded: unknown;
  try {
    decoded = JSON.parse(text.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1'));
  } catch {
    return [];
  }
  const result = z.object({ recommendations: z.array(z.unknown()) }).safeParse(decoded);
  if (!result.success) return [];
  const papers = new Map(streamPapers.map(paper => [paper.shortId, paper.title]));
  const accepted = new Map<string, StreamRecommendation>();
  const read = new Set([...seen].map(basePaperId));
  for (const entry of result.data.recommendations) {
    const parsed = recommendation.safeParse(entry);
    if (!parsed.success) continue;
    const id = normalizeArxivId(parsed.data.paperId);
    if (!id) continue;
    const base = basePaperId(id);
    const title = papers.get(id);
    if (title === undefined || read.has(base) || accepted.has(base)) continue;
    accepted.set(base, { ...parsed.data, title });
    if (accepted.size >= Math.min(limit, MAX_RECOMMENDATIONS)) break;
  }
  return [...accepted.values()];
}
