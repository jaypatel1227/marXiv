import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { ArxivPaper, PaperSection } from '@/lib/arxiv';
import { CATEGORY_GROUPS, CATEGORY_MAP } from '@/lib/categories';
import { getAllNotes, type PaperNote, type ShelfStatus } from '@/lib/storage';
import { baseId, useReadPapers } from '@/hooks/use-read-papers';
import { useShelf } from '@/hooks/use-shelf';
import { usePaperHtml } from '@/hooks/use-paper-html';
import { useStorage } from '@/hooks/use-storage';
import { cn, formatDate } from '@/lib/utils';
import MarkdownRenderer from '../MarkdownRenderer';
import PaperPane, { bibtex, pdfUrl, type PaneMode } from './PaperPane';
import { STATUS_LABEL, ShelfCard, StreamCard } from './PaperCards';
import ShortcutsDialog, { Kbd } from './ShortcutsDialog';

export type DeskSource = { kind: 'category'; id: string } | { kind: 'search'; query: string };

interface ReadingDeskProps {
  source: DeskSource;
  query: string;
  initialPapers: ArxivPaper[];
  totalResults: number;
  initialSelectedId?: string;
}

type Tab = 'stream' | 'shelf' | 'notes';

const PAGE_SIZE = 25;
const NOTES_EVENT = 'marxiv-notes-update';
const SHELF_ORDER: ShelfStatus[] = ['reading', 'queued', 'done'];
const titleComponents = { p: 'span' as const };

export default function ReadingDesk({ source, query, initialPapers, totalResults, initialSelectedId }: ReadingDeskProps) {
  const [tab, setTab] = useState<Tab>('stream');
  const [papers, setPapers] = useState(initialPapers);
  const [total, setTotal] = useState(totalResults);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [selectedId, setSelectedId] = useState<string | undefined>(initialSelectedId ?? initialPapers[0]?.shortId);
  const [mode, setMode] = useState<PaneMode>('overview');
  const [anchor, setAnchor] = useState<string>();
  const [unseenOnly, setUnseenOnly] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [annotated, setAnnotated] = useState<PaperNote[]>([]);
  const [fetched, setFetched] = useState<Record<string, ArxivPaper>>({});
  const [copied, setCopied] = useState(false);

  const { isRead, markRead, toggleRead } = useReadPapers();
  const { shelf, get: shelfEntry, setStatus, toggleSection, recordSectionCount } = useShelf();
  const { setTheme } = useStorage();
  const listRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const notesInputRef = useRef<HTMLTextAreaElement>(null);

  const hasMore = papers.length < total;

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

  const loadMore = useCallback(async () => {
    if (loading) return;
    setLoading(true);
    setFailed(false);
    try {
      const res = await fetch(`/api/search.json?q=${encodeURIComponent(query)}&start=${papers.length}&max_results=${PAGE_SIZE}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: { entries: ArxivPaper[]; totalResults: number } = await res.json();
      setPapers((prev) => {
        const seen = new Set(prev.map((p) => p.shortId));
        return [...prev, ...data.entries.filter((p) => !seen.has(p.shortId))];
      });
      setTotal(data.entries.length ? data.totalResults : papers.length);
    } catch (e) {
      console.error(e);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [loading, papers.length, query]);

  useEffect(() => {
    const target = sentinelRef.current;
    if (!target || tab !== 'stream') return;
    const observer = new IntersectionObserver(
      (entries) => { if (entries[0].isIntersecting && hasMore && !failed) loadMore(); },
      { root: listRef.current, rootMargin: '600px' }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMore, failed, loadMore, tab]);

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
    if (ids.length && (!selectedId || !ids.includes(selectedId))) setSelectedId(ids[0]);
    // Only re-anchor when the visible list itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, ids.length]);

  const selectedPaper = selectedId ? papers.find((p) => p.shortId === selectedId) ?? fetched[selectedId] : undefined;
  const { html, loading: htmlLoading } = usePaperHtml(selectedId);
  const selectedEntry = selectedId ? shelfEntry(selectedId) : undefined;

  useEffect(() => {
    if (!selectedId || selectedPaper) return;
    let cancelled = false;
    fetch(`/api/paper.json?id=${encodeURIComponent(selectedId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((paper: ArxivPaper | null) => { if (paper && !cancelled) setFetched((f) => ({ ...f, [selectedId]: paper })); })
      .catch(console.error);
    return () => { cancelled = true; };
  }, [selectedId, selectedPaper]);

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
    const timer = window.setTimeout(() => markRead(selectedId), 1500);
    return () => window.clearTimeout(timer);
  }, [selectedId, markRead]);

  const move = useCallback((delta: number) => {
    if (!ids.length) return;
    const index = selectedId ? ids.indexOf(selectedId) : -1;
    const next = Math.min(ids.length - 1, Math.max(0, index + delta));
    setSelectedId(ids[next]);
    if (tab === 'stream' && next >= ids.length - 3 && hasMore && !failed) loadMore();
  }, [ids, selectedId, tab, hasMore, failed, loadMore]);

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
    setAnchor(id);
    setMode('paper');
  }, [html]);

  const onToggleSection = useCallback((section: PaperSection) => {
    if (selectedPaper && html) toggleSection(selectedPaper, section, html.sections.length);
  }, [selectedPaper, html, toggleSection]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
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
        case '/': e.preventDefault(); document.getElementById('global-search')?.focus(); break;
        case 't': setTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'); break;
        case '?': setShowHelp((v) => !v); break;
        case 'Escape': setShowHelp(false); break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [move, html, selectedId, selectedPaper, toggleRead, toggleStatus, copyBibtex, setTheme]);

  const unseenCount = papers.filter((p) => !isRead(p.shortId)).length;
  const shelfCount = Object.keys(shelf).length;
  const readingCount = Object.values(shelf).filter((e) => e.status === 'reading').length;

  return (
    <div className="flex min-h-0 flex-1">
      <aside className="flex w-[400px] shrink-0 flex-col">
        <div className="px-4 pt-4 pb-3">
          {source.kind === 'category' ? (
            <label className="relative block">
              <span className="sr-only">Category</span>
              <select
                value={source.id}
                onChange={(e) => { window.location.href = `/?cat=${encodeURIComponent(e.target.value)}`; }}
                className="w-full cursor-pointer appearance-none truncate bg-transparent pr-6 text-[22px] font-medium tracking-[-0.02em] focus:outline-none"
              >
                {Object.entries(CATEGORY_GROUPS).map(([group, categoryIds]) => (
                  <optgroup key={group} label={group}>
                    {categoryIds.map((id) => <option key={id} value={id}>{CATEGORY_MAP[id]}</option>)}
                  </optgroup>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-0 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            </label>
          ) : (
            <h1 className="truncate text-[22px] font-medium tracking-[-0.02em]">“{source.query}”</h1>
          )}
          <p className="text-[22px] leading-tight font-medium tracking-[-0.02em] text-muted-foreground/70 tabular">
            {unseenCount} new · {readingCount} in progress
          </p>
          <p className="mt-1 text-xs text-muted-foreground tabular">
            {source.kind === 'category' && <><span className="font-mono">{source.id}</span> · </>}
            {total.toLocaleString('en-US')} papers on arXiv · {papers.length} loaded
          </p>

          <div role="tablist" className="mt-3 flex items-center gap-0.5 rounded-full bg-surface p-1 text-sm ring-1 ring-border">
            <TabButton active={tab === 'stream'} onClick={() => setTab('stream')} label="Stream" count={papers.length} />
            <TabButton active={tab === 'shelf'} onClick={() => setTab('shelf')} label="Shelf" count={shelfCount} />
            <TabButton active={tab === 'notes'} onClick={() => setTab('notes')} label="Notes" count={annotated.length} />
            {tab === 'stream' && (
              <button
                aria-pressed={unseenOnly}
                onClick={() => setUnseenOnly((v) => !v)}
                className={cn('ml-auto rounded-full px-2.5 py-1 text-xs transition-colors', unseenOnly ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}
              >
                New only <span className="font-mono opacity-60">u</span>
              </button>
            )}
          </div>
        </div>

        <div ref={listRef} role="listbox" aria-label="Papers" className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3 pb-3">
          {tab === 'stream' && (
            <>
              {streamRows.map((paper) => {
                const notes = notesByPaper.get(baseId(paper.shortId));
                return (
                  <StreamCard
                    key={paper.shortId}
                    paper={paper}
                    selected={paper.shortId === selectedId}
                    read={isRead(paper.shortId)}
                    noteCount={notes?.count ?? 0}
                    lastNote={notes?.latest}
                    entry={shelfEntry(paper.shortId)}
                    figure={paper.shortId === selectedId ? html?.figures[0] : undefined}
                    onSelect={() => setSelectedId(paper.shortId)}
                  />
                );
              })}
              <div ref={sentinelRef} className="px-4 py-5 text-center text-xs text-muted-foreground">
                {loading ? 'Loading more…' : failed ? (
                  <button onClick={loadMore} className="underline underline-offset-2 hover:text-foreground">Couldn’t load more. Retry</button>
                ) : !hasMore ? 'End of list' : null}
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
                    onSelect={() => setSelectedId(entry.shortId)}
                  />
                ))}
              </div>
            </section>
          )))}

          {tab === 'notes' && (annotated.length === 0 ? (
            <Empty>Papers you write notes on collect here. Notes stay in this browser.</Empty>
          ) : annotated.map((entry) => (
            <AnnotatedCard key={entry.paperId} entry={entry} selected={entry.paperId === selectedId} onSelect={() => setSelectedId(entry.paperId)} />
          )))}
        </div>

        <button
          onClick={() => setShowHelp(true)}
          className="flex shrink-0 items-center gap-3 border-t border-border px-4 py-2 text-[11px] text-muted-foreground hover:text-foreground"
        >
          <span className="flex items-center gap-1"><Kbd>j</Kbd><Kbd>k</Kbd> move</span>
          <span className="flex items-center gap-1"><Kbd>r</Kbd> read</span>
          <span className="flex items-center gap-1"><Kbd>q</Kbd> queue</span>
          <span className="flex items-center gap-1"><Kbd>n</Kbd> note</span>
          <span className="ml-auto flex items-center gap-1"><Kbd>?</Kbd> all</span>
        </button>
      </aside>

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
      />

      {showHelp && <ShortcutsDialog onClose={() => setShowHelp(false)} />}
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="px-6 py-12 text-center text-sm leading-relaxed text-muted-foreground">{children}</div>;
}

function TabButton({ active, onClick, label, count }: { active: boolean; onClick: () => void; label: string; count: number }) {
  return (
    <button
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn('rounded-full px-3 py-1 transition-colors', active ? 'bg-foreground font-medium text-background' : 'text-muted-foreground hover:text-foreground')}
    >
      {label} <span className="text-xs tabular opacity-60">{count}</span>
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
