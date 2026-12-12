import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { PaperAgentSession, classifyAgentError, type AgentTurnEvent, type StreamRecommendation } from '@/lib/agent';
import { AGENT_PRESETS, type AgentGrantId } from '@/lib/agent/grants';
import type { ArxivPaper } from '@/lib/arxiv';
import { categoryColor } from '@/lib/categories';
import { cn } from '@/lib/utils';
import AgentControls, { agentField, agentPrimary, agentSecondary, useAgentControls } from './AgentControls';
import { agentActivity } from './agent-ui';

const streamGrants = AGENT_PRESETS['stream-triage'];
const required: readonly AgentGrantId[] = ['stream.feed'];
const quickFocus = ['Most relevant to my stream', 'Methods & architectures', 'Benchmarks & evaluations', 'Unexpected finds'];
const cardAction = agentSecondary + ' px-2.5 py-1 text-xs';

export interface StreamTriagePanelProps {
  papers: readonly ArxivPaper[];
  connected: boolean;
  setup: ReactNode;
  header: ReactNode;
  onOpen: (paper: ArxivPaper) => void;
  onAsk: (paper: ArxivPaper) => void;
  onSave: (paper: ArxivPaper) => Promise<void> | undefined;
  isSaved: (paperId: string) => boolean;
}

export default function StreamTriagePanel({ papers, connected, setup, header, onOpen, onAsk, onSave, isSaved }: StreamTriagePanelProps) {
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

  const canReview = !busy && connected && Boolean(settings.modelId) && papers.length > 0;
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
        if (part.type === 'tool_call') setActivity(agentActivity(part.toolName, part.input));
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
      {header}
      <div ref={scroll} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="space-y-4 px-4 py-5 xl:px-5">
          {setup}
          {!result ? connected && (
            <div className="space-y-4 text-sm leading-relaxed">
              <div>
                <p className="text-xs text-muted-foreground">{papers.length} {papers.length === 1 ? 'paper' : 'papers'} loaded · {settings.grants.length} {settings.grants.length === 1 ? 'grant' : 'grants'} active</p>
                <h3 className="mt-1 text-[17px] font-semibold tracking-tight">Find your next read</h3>
                {papers.length > 100 && <p className="text-xs text-muted-foreground">Review uses the first 100 loaded papers.</p>}
              </div>
              {!papers.length && <p>Load some papers in the stream to start a review.</p>}
              {papers.length > 0 && <div aria-label="Suggested review focuses" className="flex flex-wrap gap-2">
                {quickFocus.map(option => <button key={option} type="button" aria-pressed={focus === option} disabled={busy}
                  className={cn(agentSecondary, 'text-xs', focus === option && 'border-brand/40 bg-note text-brand')}
                  onClick={() => setFocus(current => current === option ? '' : option)}>{option}</button>)}
              </div>}
              {settings.grants.includes('shelf.read') && <p className="text-xs text-muted-foreground">Already-read papers are skipped.</p>}
            </div>
          ) : (
            <>
              <h3 ref={resultsHeading} className="text-sm font-medium">Recommendations</h3>
              {result.recommendations.length === 0 && <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                No strong matches in the loaded papers. Try a different focus or load more papers in the stream.
              </p>}
              <ul className="space-y-3">
                {result.recommendations.map(recommendation => {
                  const paper = result.papers.find(p => p.shortId === recommendation.paperId);
                  if (!paper) return null;
                  const saved = isSaved(paper.shortId);
                  return (
                    <li key={paper.shortId} className="space-y-2.5 rounded-xl border border-border p-3.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="rounded-full bg-muted px-2 py-0.5 font-medium" style={{ color: categoryColor(paper.category) }}>{paper.category}</span>
                        <span className={cn('rounded-full px-2 py-0.5', recommendation.relevance === 'high' ? 'bg-brand/10 text-brand' : 'bg-note text-muted-foreground')}>
                          {recommendation.relevance === 'high' ? 'High match' : 'Worth a look'}
                        </span>
                        <span className="ml-auto font-mono text-[11px] text-muted-foreground">{paper.shortId}</span>
                      </div>
                      <h4 className="text-base leading-snug font-medium"><button type="button" className="text-left hover:text-brand hover:underline hover:underline-offset-2" onClick={() => onOpen(paper)}>{paper.title}</button></h4>
                      <p className="text-sm leading-relaxed">{recommendation.reason}</p>
                      <ul aria-label="Matched interests" className="flex flex-wrap gap-1">
                        {recommendation.matchedSignals.map((signal, index) => <li key={index} className="rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">{signal}</li>)}
                      </ul>
                      <div className="flex flex-wrap gap-2 border-t border-border pt-2.5">
                        <button type="button" className={cardAction + ' text-brand'} onClick={() => onOpen(paper)}>Read</button>
                        {saved ? <span className="rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">On shelf ✓</span>
                          : <button type="button" className={cardAction} disabled={saving !== undefined} onClick={() => void save(paper)}>{saving === paper.shortId ? 'Saving…' : 'Save to shelf'}</button>}
                        <button type="button" className={cardAction} onClick={() => onAsk(paper)}>Ask</button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </div>
      {connected && <form onSubmit={review} className="relative shrink-0 space-y-2 border-t border-border bg-surface p-4 xl:px-5">
        {busy && <p role="status" className="text-xs text-muted-foreground">{activity}</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <label htmlFor="stream-review-focus" className="sr-only">{result ? 'Follow-up focus' : 'Focus (optional)'}</label>
        <input id="stream-review-focus" value={focus} onChange={event => setFocus(event.target.value)} maxLength={500}
          placeholder={result ? 'Narrow down, compare, or try another angle…' : 'Add an optional focus…'} className={agentField} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <AgentControls settings={settings} busy={busy} required={required} />
          {busy ? <button type="button" className={agentSecondary} onClick={() => active.current?.session.abort()}>Stop</button>
            : <button type="submit" className={agentPrimary} disabled={!canReview}>{result ? 'Review again' : 'Review stream'}</button>}
        </div>
      </form>}
    </>
  );
}
