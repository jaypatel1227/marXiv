import { Fragment, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PaperCitation } from '@/lib/agent/citations';
import type { ArxivPaper, PaperSection } from '@/lib/arxiv';
import { ARXIV_PAGE_SIZE, arxivClient } from '@/lib/arxiv-client';
import { getAllNotes, type PaperNote, type ShelfStatus } from '@/lib/storage';
import { baseId, useReadPapers } from '@/hooks/use-read-papers';
import { useShelf } from '@/hooks/use-shelf';
import DeskHeader from './DeskHeader';
import { matchSource, sourceLabel } from '@/lib/stream';
import type { StreamSource } from '@/lib/storage';
import { usePaperHtml } from '@/hooks/use-paper-html';
import { useStorage } from '@/hooks/use-storage';
import { cn, dayLabel, formatDate } from '@/lib/utils';
import MarkdownRenderer from '../MarkdownRenderer';
import PaperPane, { bibtex, pdfUrl, type PaneMode } from './PaperPane';
import { STATUS_LABEL, ShelfCard, StreamCard } from './PaperCards';
import ShortcutsDialog, { Kbd } from './ShortcutsDialog';
import { queueRecommendation, type AgentView } from './agent-ui';

const AgentWorkspace = lazy(() => import('./AgentWorkspace'));

export type DeskSource = { kind: 'category'; id: string } | { kind: 'search'; query: string } | { kind: 'stream'; sources: StreamSource[] } | { kind: 'paper'; id: string };

interface ReadingDeskProps {
  source: DeskSource;
  query: string;
  initialSelectedId?: string;
}

type Tab = 'stream' | 'shelf' | 'notes';

const NOTES_EVENT = 'marxiv-notes-update';
const SHELF_ORDER: ShelfStatus[] = ['reading', 'queued', 'done'];
const titleComponents = { p: 'span' as const };

export default function ReadingDesk({ source, query, initialSelectedId }: ReadingDeskProps) {
  const [tab, setTab] = useState<Tab>('stream');
  const [papers, setPapers] = useState<ArxivPaper[]>([]);
  const [total, setTotal] = useState<number>();
  const [offset, setOffset] = useState(0);
  const [showPaper, setShowPaper] = useState(source.kind === 'paper');
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [selectedId, setSelectedId] = useState(initialSelectedId);
  const [mode, setMode] = useState<PaneMode>('overview');
  const [anchor, setAnchor] = useState<{ id: string }>();
  const [unseenOnly, setUnseenOnly] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [annotated, setAnnotated] = useState<PaperNote[]>([]);
  const [fetched, setFetched] = useState<Record<string, ArxivPaper>>({});
  const [copied, setCopied] = useState(false);
  const [agentView, setAgentView] = useState<AgentView>(null);
  const [chatPaper, setChatPaper] = useState<ArxivPaper>();
  const [hasReviewed, setHasReviewed] = useState(false);
  const [citationTarget, setCitationTarget] = useState<PaperCitation>();
  const [returnFrom, setReturnFrom] = useState<'chat' | 'stream'>();
  const agentLauncher = useRef<HTMLElement | null>(null);

  const { isRead, markRead, toggleRead } = useReadPapers();
  const { shelf, get: shelfEntry, setStatus, toggleSection, recordSectionCount } = useShelf();
  const { setTheme } = useStorage();
  const listRef = useRef<HTMLDivElement>(null);
  const pagePending = useRef(false);
  const notesInputRef = useRef<HTMLTextAreaElement>(null);

  const hasMore = total !== undefined && offset < total;

  const loadAnnotated = useCallback(async () => {
    try {
      const { notes } = await getAllNotes(0, 10000);
      const latest = (p: PaperNote) => Math.max(0, ...p.notes.map((n) => n.updatedAt));
      setAnnotated(notes.sort((a, b) => latest(b) - latest(a)));
    } catch (e) {
      console.error('Failed to load notes:', e);
    }
  }, []);

  useEffect(() => {
    loadAnnotated();
    window.addEventListener(NOTES_EVENT, loadAnnotated);
    return () => window.removeEventListener(NOTES_EVENT, loadAnnotated);
  }, [loadAnnotated]);

  const notesByPaper = useMemo(() => new Map(annotated.map((p) => {
    const latest = [...p.notes].sort((a, b) => b.updatedAt - a.updatedAt)[0];
    return [baseId(p.paperId), { count: p.notes.length, latest: latest?.content }];
  })), [annotated]);

  const shelfGroups = useMemo(() => {
    const entries = Object.values(shelf).sort((a, b) => b.updatedAt - a.updatedAt);
    return SHELF_ORDER.map((status) => [status, entries.filter((e) => e.status === status)] as const).filter(([, list]) => list.length);
  }, [shelf]);

  const loadMore = useCallback(async (signal?: AbortSignal) => {
    if (pagePending.current) return;
    pagePending.current = true;
    setLoading(true);
    setFailed(false);
    try {
      if (source.kind === 'paper') {
        const paper = await arxivClient.paper(source.id, signal);
        if (signal?.aborted) return;
        setPapers(paper ? [paper] : []);
        setTotal(paper ? 1 : 0);
        setOffset(1);
        setSelectedId(paper?.shortId);
        return;
      }
      const data = await arxivClient.search(query, offset, ARXIV_PAGE_SIZE, source.kind !== 'search', signal);
      if (signal?.aborted) return;
      setPapers((prev) => {
        const seen = new Set(prev.map((p) => p.shortId));
        return [...prev, ...data.entries.filter((p) => !seen.has(p.shortId))];
      });
      setOffset(data.entries.length ? offset + data.entries.length : data.totalResults);
      setTotal(data.totalResults);
      setSelectedId((id) => id ?? data.entries[0]?.shortId);
    } catch {
      if (!signal?.aborted) setFailed(true);
    } finally {
      if (!signal?.aborted) {
        pagePending.current = false;
        setLoading(false);
      }
    }
  }, [offset, query, source]);

  useEffect(() => {
    const controller = new AbortController();
    loadMore(controller.signal);
    return () => {
      controller.abort();
      pagePending.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const streamRows = useMemo(
    () => (unseenOnly ? papers.filter((p) => !isRead(p.shortId) || p.shortId === selectedId) : papers),
    [papers, unseenOnly, isRead, selectedId]
  );
  const ids = useMemo(() => {
    if (tab === 'stream') return streamRows.map((p) => p.shortId);
    if (tab === 'shelf') return shelfGroups.flatMap(([, list]) => list.map((e) => e.shortId));
    return annotated.map((p) => p.paperId);
  }, [tab, streamRows, shelfGroups, annotated]);

  useEffect(() => {
    if (ids.length && (!selectedId || ((tab !== 'stream' || selectedId !== initialSelectedId) && !ids.includes(selectedId)))) setSelectedId(ids[0]);
    // Only re-anchor when the visible list itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, ids.length]);

  const selectedPaper = selectedId ? papers.find((p) => p.shortId === selectedId) ?? fetched[selectedId] : undefined;
  const { html, loading: htmlLoading } = usePaperHtml(selectedId);
  const selectedEntry = selectedId ? shelfEntry(selectedId) : undefined;

  useEffect(() => {
    if (!selectedId || selectedPaper || (tab === 'stream' && total === undefined)) return;
    const controller = new AbortController();
    arxivClient.paper(selectedId, controller.signal)
      .then((paper) => { if (paper && !controller.signal.aborted) setFetched((f) => ({ ...f, [selectedId]: paper })); })
      .catch(() => {});
    return () => controller.abort();
  }, [selectedId, selectedPaper, tab, total]);

  useEffect(() => {
    if (selectedPaper && html) recordSectionCount(selectedPaper, html.sections.length);
  }, [selectedPaper, html, recordSectionCount]);

  useEffect(() => {
    if (!selectedId) return;
    setAnchor(undefined);
    setMode((m) => (m === 'paper' ? 'overview' : m));
    const url = new URL(window.location.href);
    url.searchParams.set('p', selectedId);
    window.history.replaceState(null, '', url);
    listRef.current?.querySelector(`[data-id="${CSS.escape(selectedId)}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    const timer = (showPaper || window.matchMedia('(min-width: 1024px)').matches)
      ? window.setTimeout(() => markRead(selectedId), 1500) : undefined;
    return () => window.clearTimeout(timer);
  }, [selectedId, markRead, showPaper]);

  const move = useCallback((delta: number) => {
    if (!ids.length) return;
    const index = selectedId ? ids.indexOf(selectedId) : -1;
    const next = Math.min(ids.length - 1, Math.max(0, index + delta));
    setSelectedId(ids[next]);
  }, [ids, selectedId]);

  const copyBibtex = useCallback(() => {
    if (!selectedPaper) return;
    navigator.clipboard.writeText(bibtex(selectedPaper)).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    }).catch(console.error);
  }, [selectedPaper]);

  const changeStatus = useCallback((status: ShelfStatus | undefined) => {
    if (selectedPaper) setStatus(selectedPaper, status);
  }, [selectedPaper, setStatus]);

  const toggleStatus = useCallback((status: ShelfStatus) => {
    changeStatus(selectedEntry?.status === status ? undefined : status);
  }, [changeStatus, selectedEntry]);

  const openAnchor = useCallback((id: string) => {
    if (!html) return;
    setAnchor({ id });
    setMode('paper');
  }, [html]);

  useEffect(() => {
    if (!citationTarget || citationTarget.paperId !== selectedId || !selectedPaper) return;
    if (citationTarget.source === 'html-section' && htmlLoading) return;
    if (citationTarget.source === 'html-section' && html) openAnchor(citationTarget.anchorId);
    else { setAnchor(undefined); setMode('overview'); }
    setCitationTarget(undefined);
  }, [citationTarget, selectedId, selectedPaper, html, htmlLoading, openAnchor]);

  const onToggleSection = useCallback((section: PaperSection) => {
    if (selectedPaper && html) toggleSection(selectedPaper, section, html.sections.length);
  }, [selectedPaper, html, toggleSection]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest('[data-agent-surface]')) return;
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); document.getElementById('global-search')?.focus(); return; }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement;
      if (target.closest('input, textarea, select, [contenteditable="true"]')) {
        if (e.key === 'Escape') target.blur();
        return;
      }
      switch (e.key) {
        case 'j': case 'ArrowDown': e.preventDefault(); move(1); break;
        case 'k': case 'ArrowUp': e.preventDefault(); move(-1); break;
        case 'a': setMode('overview'); break;
        case 'h': if (html) { setAnchor(undefined); setMode('paper'); } break;
        case 'p': setMode('pdf'); break;
        case 'o': if (selectedPaper) window.open(pdfUrl(selectedPaper), '_blank', 'noopener'); break;
        case 'q': toggleStatus('queued'); break;
        case 'r': toggleStatus('reading'); break;
        case 'd': toggleStatus('done'); break;
        case 'n': e.preventDefault(); notesInputRef.current?.focus(); break;
        case 'm': if (selectedId) toggleRead(selectedId); break;
        case 'u': setUnseenOnly((v) => !v); break;
        case 'b': copyBibtex(); break;
        case '1': setTab('stream'); break;
        case '2': setTab('shelf'); break;
        case '3': setTab('notes'); break;
        case 'c': if (source.kind !== 'search') { e.preventDefault(); document.getElementById('category-picker')?.click(); } break;
        case '/': e.preventDefault(); document.getElementById('global-search')?.focus(); break;
        case 't': setTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'); break;
        case '?': setShowHelp((v) => !v); break;
        case 'Escape': setShowHelp(false); break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [move, html, selectedId, selectedPaper, toggleRead, toggleStatus, copyBibtex, setTheme]);

  const openPaper = (id: string) => { setCitationTarget(undefined); setReturnFrom(undefined); setSelectedId(id); setShowPaper(true); };
  const openChat = (paper: ArxivPaper, trigger?: HTMLElement) => {
    if (trigger) agentLauncher.current = trigger;
    setChatPaper(paper);
    setAgentView('chat');
  };
  const resumeChat = (trigger: HTMLElement) => {
    if (!chatPaper) return;
    setReturnFrom(undefined);
    openChat(chatPaper, trigger);
  };
  const closeAgent = () => {
    if (agentView === 'stream' && !window.matchMedia('(min-width: 1024px)').matches) setShowPaper(false);
    setAgentView(null);
    requestAnimationFrame(() => {
      if (agentLauncher.current?.getClientRects().length) agentLauncher.current.focus({ preventScroll: true });
      else document.getElementById('desk-selected-paper')?.focus({ preventScroll: true });
    });
  };
  const openFromAgent = (paperId: string, origin: 'chat' | 'stream') => {
    openPaper(paperId);
    if (!window.matchMedia('(min-width: 1024px)').matches) {
      setReturnFrom(origin);
      setAgentView(null);
      requestAnimationFrame(() => document.getElementById('desk-selected-paper')?.focus({ preventScroll: true }));
    }
  };
  const jumpToCitation = (citation: PaperCitation) => {
    openFromAgent(citation.paperId, 'chat');
    setCitationTarget(citation);
  };
  const workspace = (chatPaper || hasReviewed) && (
    <Suspense fallback={agentView && <p role="status" className="p-5 text-sm text-muted-foreground">Opening workspace…</p>}>
      <AgentWorkspace view={agentView} chatPaper={chatPaper} streamPapers={source.kind === 'stream' ? papers : undefined} showStream={hasReviewed}
        paperContext={chatPaper?.shortId !== selectedId ? 'Attached paper' : htmlLoading ? 'Checking full text…' : html ? 'Full text available' : 'Abstract only'}
        readerMatchesChat={chatPaper?.shortId === selectedId}
        onClose={closeAgent} onCitation={jumpToCitation} onOpen={paper => openFromAgent(paper.shortId, 'stream')}
        onAsk={paper => { openPaper(paper.shortId); openChat(paper); }}
        onSave={paper => queueRecommendation(paper, shelfEntry(paper.shortId)?.status, setStatus)}
        isSaved={paperId => Boolean(shelfEntry(paperId))}
      />
    </Suspense>
  );
  const shelfCount = Object.keys(shelf).length;
  const readingCount = Object.values(shelf).filter((e) => e.status === 'reading').length;

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <aside className={cn('w-full shrink-0 flex-col lg:flex lg:w-[400px]', showPaper || agentView ? 'hidden' : 'flex')}>
        <div className="px-4 pt-4 pb-3">
          <DeskHeader source={source} readingCount={readingCount} />

          <div role="tablist" className="mt-3 flex items-center gap-0.5 rounded-full bg-surface p-1 text-sm ring-1 ring-border">
            <TabButton active={tab === 'stream'} onClick={() => setTab('stream')} label="Stream" />
            <TabButton active={tab === 'shelf'} onClick={() => setTab('shelf')} label="Shelf" count={shelfCount} />
            <TabButton active={tab === 'notes'} onClick={() => setTab('notes')} label="Notes" count={annotated.length} />
          </div>
          {tab === 'stream' && (
            <div className="mt-2 flex justify-end gap-2">
              <button type="button" aria-pressed={unseenOnly} onClick={() => setUnseenOnly((v) => !v)}
                className={cn('rounded-full border border-border px-3 py-1.5 text-xs transition-colors', unseenOnly ? 'bg-foreground text-background' : 'bg-surface text-muted-foreground hover:text-foreground')}>
                New only <span className="font-mono opacity-60">u</span>
              </button>
              {source.kind === 'stream' && <button type="button" disabled={!papers.length} aria-expanded={agentView === 'stream'}
                onClick={event => { agentLauncher.current = event.currentTarget; setHasReviewed(true); setAgentView('stream'); }}
                className="rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium text-brand hover:bg-note disabled:opacity-50">
                Review stream
              </button>}
            </div>
          )}
        </div>

        <div ref={listRef} role="listbox" aria-label="Papers" className="min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain px-3 pb-3">
          {tab === 'stream' && (
            <>
              {streamRows.map((paper, i) => {
                const notes = notesByPaper.get(baseId(paper.shortId));
                const day = dayLabel(paper.published);
                const newDay = i === 0 || dayLabel(streamRows[i - 1].published) !== day;
                return (
                  <Fragment key={paper.shortId}>
                  {newDay && <p role="presentation" className="px-2 pt-3 pb-1 text-xs text-muted-foreground first:pt-0">{day}</p>}
                  <StreamCard
                    key={paper.shortId}
                    paper={paper}
                    tag={source.kind === 'stream' ? (() => { const s = matchSource(paper, source.sources); return s && 'via ' + sourceLabel(s); })() : source.kind === 'category' && paper.category !== source.id ? 'cross-list' : undefined}
                    selected={paper.shortId === selectedId}
                    read={isRead(paper.shortId)}
                    noteCount={notes?.count ?? 0}
                    lastNote={notes?.latest}
                    entry={shelfEntry(paper.shortId)}
                    figure={paper.shortId === selectedId ? html?.figures[0] : undefined}
                    onSelect={() => openPaper(paper.shortId)}
                  />
                  </Fragment>
                );
              })}
              <div className="px-4 py-5 text-center text-xs text-muted-foreground">
                {loading ? 'Loading earlier papers…' : failed || hasMore ? (
                  <button type="button" onClick={() => loadMore()} className="underline underline-offset-2 hover:text-foreground">
                    {failed ? 'arXiv didn’t respond. Retry' : 'Load more papers'}
                  </button>
                ) : total === 0 ? 'No papers found' : total !== undefined && source.kind !== 'paper' ? 'That’s everything.' : null}
              </div>
            </>
          )}

          {tab === 'shelf' && shelfCount > 0 && (
            <div className="grid grid-cols-3 gap-1.5 pb-1">
              {SHELF_ORDER.map((status) => (
                <div key={status} className="rounded-2xl bg-surface px-3 py-2.5">
                  <div className="text-[32px] leading-none font-light tracking-[-0.03em] tabular">{Object.values(shelf).filter((e) => e.status === status).length}</div>
                  <div className="mt-1 text-xs text-muted-foreground">{STATUS_LABEL[status]}</div>
                </div>
              ))}
            </div>
          )}
          {tab === 'shelf' && (shelfGroups.length === 0 ? (
            <Empty>Press <Kbd>q</Kbd> to queue a paper or <Kbd>r</Kbd> to start reading it. Your shelf is stored only in this browser.</Empty>
          ) : shelfGroups.map(([status, list]) => (
            <section key={status} className="pb-2">
              <h2 className="flex items-baseline justify-between px-1 pt-3 pb-1.5 text-xs font-medium text-muted-foreground">
                {STATUS_LABEL[status]} <span className="font-normal tabular">{list.length}</span>
              </h2>
              <div className="space-y-1.5">
                {list.map((entry) => (
                  <ShelfCard
                    key={entry.shortId}
                    entry={entry}
                    selected={entry.shortId === selectedId}
                    lastNote={notesByPaper.get(baseId(entry.shortId))?.latest}
                    onSelect={() => openPaper(entry.shortId)}
                  />
                ))}
              </div>
            </section>
          )))}

          {tab === 'notes' && (annotated.length === 0 ? (
            <Empty>Papers you write notes on collect here. Notes stay in this browser.</Empty>
          ) : annotated.map((entry) => (
            <AnnotatedCard key={entry.paperId} entry={entry} selected={entry.paperId === selectedId} onSelect={() => openPaper(entry.paperId)} />
          )))}
        </div>

        <button
          onClick={() => setShowHelp(true)}
          className="hidden shrink-0 items-center gap-3 border-t border-border px-4 py-2 text-[11px] text-muted-foreground hover:text-foreground lg:flex"
        >
          <span className="flex items-center gap-1"><Kbd>j</Kbd><Kbd>k</Kbd> move</span>
          <span className="flex items-center gap-1"><Kbd>r</Kbd> read</span>
          <span className="flex items-center gap-1"><Kbd>q</Kbd> queue</span>
          <span className="flex items-center gap-1"><Kbd>n</Kbd> note</span>
          <span className="ml-auto flex items-center gap-1"><Kbd>?</Kbd> all</span>
        </button>
      </aside>

      <div className={cn('min-h-0 min-w-0 flex-1 flex-col lg:flex', showPaper || agentView ? 'flex' : 'hidden')}>
      {returnFrom && !agentView ? (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-surface px-4 py-2 lg:hidden">
          <button type="button" className="rounded-full border border-brand/25 bg-brand/5 px-3 py-1.5 text-sm font-medium text-brand"
            onClick={event => {
              if (returnFrom === 'chat') resumeChat(event.currentTarget);
              else { setReturnFrom(undefined); setAgentView('stream'); }
            }}>{returnFrom === 'chat' ? 'Back to chat' : 'Back to review'}</button>
          {returnFrom === 'chat' && <span className="text-xs text-muted-foreground">Checking a citation</span>}
        </div>
      ) : <button type="button" onClick={() => { setShowPaper(false); setReturnFrom(undefined); }} className={cn('mx-3 mt-3 self-start rounded-full bg-surface px-3 py-1.5 text-sm ring-1 ring-border lg:hidden', agentView && 'invisible')}>Back to papers</button>}
      <PaperPane
        paper={selectedPaper}
        mode={mode}
        onModeChange={setMode}
        anchor={anchor}
        onOpenAnchor={openAnchor}
        html={html}
        htmlLoading={htmlLoading}
        entry={selectedEntry}
        onStatus={changeStatus}
        onToggleSection={onToggleSection}
        copied={copied}
        onCopyBibtex={copyBibtex}
        notesInputRef={notesInputRef}
        agentOpen={agentView !== null}
        chatOpen={agentView === 'chat' && chatPaper?.shortId === selectedId}
        resumeChat={returnFrom === 'chat' && agentView === null}
        agentWorkspace={workspace}
        onAsk={trigger => {
          if (returnFrom === 'chat' && chatPaper) resumeChat(trigger);
          else if (agentView === 'chat' && chatPaper?.shortId === selectedId) closeAgent();
          else if (selectedPaper) openChat(selectedPaper, trigger);
        }}
      />
      </div>

      {showHelp && <ShortcutsDialog onClose={() => setShowHelp(false)} />}
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="px-6 py-12 text-center text-sm leading-relaxed text-muted-foreground">{children}</div>;
}

function TabButton({ active, onClick, label, count }: { active: boolean; onClick: () => void; label: string; count?: number }) {
  return (
    <button
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn('rounded-full px-3 py-1 transition-colors', active ? 'bg-foreground font-medium text-background' : 'text-muted-foreground hover:text-foreground')}
    >
      {label}{count !== undefined && <span className="text-xs tabular opacity-60"> {count}</span>}
    </button>
  );
}

function AnnotatedCard({ entry, selected, onSelect }: { entry: PaperNote; selected: boolean; onSelect: () => void }) {
  const latest = [...entry.notes].sort((a, b) => b.updatedAt - a.updatedAt)[0];
  return (
    <button
      data-id={entry.paperId}
      role="option"
      aria-selected={selected}
      onClick={onSelect}
      className={cn('block w-full rounded-2xl px-4 py-3 text-left transition-colors', selected ? 'bg-anchor text-anchor-foreground' : 'bg-surface hover:ring-1 hover:ring-border')}
    >
      <div className="flex items-center gap-2 text-[11px] text-muted-foreground tabular">
        <span className="font-mono">{baseId(entry.paperId)}</span>
        <span className="ml-auto">{entry.notes.length} {entry.notes.length === 1 ? 'note' : 'notes'}</span>
        {latest && <span>{formatDate(new Date(latest.updatedAt).toISOString())}</span>}
      </div>
      <p className="mt-1 line-clamp-2 text-[15px] leading-snug font-medium tracking-[-0.01em]">
        <MarkdownRenderer content={entry.paperTitle} components={titleComponents} />
      </p>
      {latest && <p className={cn('mt-2 line-clamp-3 rounded-lg px-2.5 py-1.5 text-xs', selected ? 'bg-anchor-foreground/10' : 'bg-note text-foreground/80')}>{latest.content}</p>}
    </button>
  );
}
