import { useEffect, useRef, useState, type FormEvent } from 'react';
import { PaperAgentSession, classifyAgentError, type AgentTurnEvent, type StreamRecommendation } from '@/lib/agent';
import { AGENT_PRESETS, type AgentGrantId } from '@/lib/agent/grants';
import type { ArxivPaper } from '@/lib/arxiv';
import { categoryColor } from '@/lib/categories';
import AgentControls, { agentField, agentPrimary, agentSecondary, useAgentControls, type AgentConnection } from './AgentControls';
import { agentActivity } from './agent-ui';

const streamGrants = AGENT_PRESETS['stream-triage'];
const required: readonly AgentGrantId[] = ['stream.feed'];

export interface StreamTriagePanelProps {
  papers: readonly ArxivPaper[];
  connection: AgentConnection;
  onOpen: (paper: ArxivPaper) => void;
  onAsk: (paper: ArxivPaper) => void;
  onSave: (paper: ArxivPaper) => Promise<void> | undefined;
  isSaved: (paperId: string) => boolean;
}

export default function StreamTriagePanel({ papers, connection, onOpen, onAsk, onSave, isSaved }: StreamTriagePanelProps) {
  const settings = useAgentControls(streamGrants);
  const [focus, setFocus] = useState('');
  const [result, setResult] = useState<{ recommendations: StreamRecommendation[]; papers: readonly ArxivPaper[] }>();
  const [busy, setBusy] = useState(false);
  const [activity, setActivity] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState<string>();
  const active = useRef<{ session: PaperAgentSession; modelId: string } | null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const resultsHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => () => active.current?.session.abort(), []);

  const canReview = !busy && connection.hasKey && !connection.isLoading && Boolean(settings.modelId) && papers.length > 0;
  const review = async (event: FormEvent) => {
    event.preventDefault();
    if (!canReview) return;
    if (!active.current || active.current.modelId !== settings.modelId) {
      active.current = { session: new PaperAgentSession({ modelId: settings.modelId, grants: settings.grants }), modelId: settings.modelId };
    }
    const { session } = active.current;
    session.setGrants(settings.grants);
    session.setStreamPapers(papers);
    setBusy(true);
    setError('');
    setActivity('Reviewing loaded papers…');
    try {
      const turn = await session.triageStream({ focus: focus.trim(), onEvent: (part: AgentTurnEvent) => {
        if (part.type === 'tool_call') setActivity(agentActivity(part.toolName));
        if (part.type === 'text_delta') setActivity('Putting recommendations together…');
      } });
      setResult({ recommendations: turn.recommendations, papers });
      setFocus('');
      requestAnimationFrame(() => {
        if (resultsHeading.current && scroll.current?.clientHeight) resultsHeading.current.scrollIntoView({ block: 'nearest' });
      });
    } catch (cause) {
      const failure = classifyAgentError(cause);
      if (failure.code !== 'aborted') setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const save = async (paper: ArxivPaper) => {
    setSaving(paper.shortId);
    try { await onSave(paper); }
    catch { setError('This paper couldn’t be saved to your shelf.'); }
    finally { setSaving(undefined); }
  };

  return (
    <>
      <div ref={scroll} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <AgentControls settings={settings} connection={connection} busy={busy} required={required} />
        <div className="px-4 py-4">
          {!result ? (
            <div className="space-y-2 text-sm leading-relaxed text-muted-foreground">
              <p>Find papers worth opening from the latest {Math.min(papers.length, 100)} loaded in your stream.</p>
              {!papers.length && <p>Load some papers in the stream to start a review.</p>}
              {settings.grants.includes('shelf.read') && <p>Papers you’ve already read are skipped.</p>}
            </div>
          ) : (
            <>
              <h3 ref={resultsHeading} className="text-sm font-medium">Recommendations</h3>
              {result.recommendations.length === 0 && <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                No strong matches in the loaded papers. Try a different focus or load more papers in the stream.
              </p>}
              <ul className="mt-2 divide-y divide-border border-y border-border">
                {result.recommendations.map(recommendation => {
                  const paper = result.papers.find(p => p.shortId === recommendation.paperId);
                  if (!paper) return null;
                  const saved = isSaved(paper.shortId);
                  return (
                    <li key={paper.shortId} className="space-y-2 py-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="rounded-full bg-muted px-2 py-0.5 font-medium" style={{ color: categoryColor(paper.category) }}>{paper.category}</span>
                        <span className="rounded-full border border-border bg-note px-2 py-0.5 text-muted-foreground">{recommendation.relevance === 'high' ? 'High' : 'Medium'} relevance</span>
                      </div>
                      <h4 className="text-[16px] leading-tight font-medium">{paper.title}</h4>
                      <p className="text-sm leading-relaxed">{recommendation.reason}</p>
                      <ul aria-label="Matched interests" className="flex flex-wrap gap-1">
                        {recommendation.matchedSignals.map((signal, index) => <li key={index} className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{signal}</li>)}
                      </ul>
                      <div className="flex flex-wrap gap-x-3 gap-y-2 pt-1 text-xs font-medium">
                        <button type="button" className="text-brand underline underline-offset-2" onClick={() => onOpen(paper)}>Open in reader</button>
                        <button type="button" className="underline underline-offset-2 disabled:text-muted-foreground disabled:no-underline"
                          disabled={saved || saving !== undefined} onClick={() => void save(paper)}>{saved ? 'On shelf' : saving === paper.shortId ? 'Saving…' : 'Save to shelf'}</button>
                        <button type="button" className="text-brand underline underline-offset-2" onClick={() => onAsk(paper)}>Ask about it</button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </div>
      <form onSubmit={review} className="shrink-0 space-y-2 border-t border-border bg-surface p-4">
        {busy && <p role="status" className="text-xs text-muted-foreground">{activity}</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <label htmlFor="stream-review-focus" className="block text-xs font-medium">{result ? 'Follow-up focus' : 'Focus (optional)'}</label>
        <input id="stream-review-focus" value={focus} onChange={event => setFocus(event.target.value)} maxLength={500}
          placeholder={result ? 'Narrow the review or ask for other papers…' : 'A topic or question…'} className={agentField} />
        <div className="flex justify-end">
          {busy ? <button type="button" className={agentSecondary} onClick={() => active.current?.session.abort()}>Stop</button>
            : <button type="submit" className={agentPrimary} disabled={!canReview}>{result ? 'Review again' : 'Review stream'}</button>}
        </div>
      </form>
    </>
  );
}
