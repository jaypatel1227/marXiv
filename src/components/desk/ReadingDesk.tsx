import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, StickyNote } from 'lucide-react';
import type { ArxivPaper } from '@/lib/arxiv';
import { CATEGORY_GROUPS, CATEGORY_MAP, categoryColor } from '@/lib/categories';
import { getAllNotes, type PaperNote } from '@/lib/storage';
import { useReadPapers } from '@/hooks/use-read-papers';
import { useStorage } from '@/hooks/use-storage';
import { cn, formatAuthors, formatDate } from '@/lib/utils';
import MarkdownRenderer from '../MarkdownRenderer';
import PaperPane, { bibtex, pdfUrl, type PaneMode } from './PaperPane';
import ShortcutsDialog, { Kbd } from './ShortcutsDialog';

export type DeskSource = { kind: 'category'; id: string } | { kind: 'search'; query: string };

interface ReadingDeskProps {
  source: DeskSource;
  query: string;
  initialPapers: ArxivPaper[];
  totalResults: number;
  initialSelectedId?: string;
}

type Tab = 'stream' | 'annotated';

const PAGE_SIZE = 25;
const NOTES_EVENT = 'marxiv-notes-update';
const titleComponents = { p: 'span' as const };

export default function ReadingDesk({ source, query, initialPapers, totalResults, initialSelectedId }: ReadingDeskProps) {
  const [tab, setTab] = useState<Tab>('stream');
  const [papers, setPapers] = useState(initialPapers);
  const [total, setTotal] = useState(totalResults);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [selectedId, setSelectedId] = useState<string | undefined>(initialSelectedId ?? initialPapers[0]?.shortId);
  const [mode, setMode] = useState<PaneMode>('abstract');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [annotated, setAnnotated] = useState<PaperNote[]>([]);
  const [fetched, setFetched] = useState<Record<string, ArxivPaper>>({});
  const [copied, setCopied] = useState(false);

  const { isRead, markRead, toggleRead } = useReadPapers();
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

  const noteCounts = useMemo(() => new Map(annotated.map((p) => [p.paperId, p.notes.length])), [annotated]);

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
    () => (unreadOnly ? papers.filter((p) => !isRead(p.shortId) || p.shortId === selectedId) : papers),
    [papers, unreadOnly, isRead, selectedId]
  );
  const ids = useMemo(
    () => (tab === 'stream' ? streamRows.map((p) => p.shortId) : annotated.map((p) => p.paperId)),
    [tab, streamRows, annotated]
  );

  useEffect(() => {
    if (ids.length && (!selectedId || !ids.includes(selectedId))) setSelectedId(ids[0]);
    // Only re-anchor when the visible list itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, ids.length]);

  const selectedPaper = selectedId ? papers.find((p) => p.shortId === selectedId) ?? fetched[selectedId] : undefined;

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
    if (!selectedId) return;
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement;
      if (target.closest('input, textarea, select, [contenteditable="true"]')) {
        if (e.key === 'Escape') target.blur();
        return;
      }
      switch (e.key) {
        case 'j': case 'ArrowDown': e.preventDefault(); move(1); break;
        case 'k': case 'ArrowUp': e.preventDefault(); move(-1); break;
        case 'a': setMode('abstract'); break;
        case 'p': setMode('pdf'); break;
        case 'Enter': if (target.tagName !== 'BUTTON' && target.tagName !== 'A') setMode((m) => (m === 'pdf' ? 'abstract' : 'pdf')); break;
        case 'o': if (selectedPaper) window.open(pdfUrl(selectedPaper), '_blank', 'noopener'); break;
        case 'n': e.preventDefault(); notesInputRef.current?.focus(); break;
        case 'm': if (selectedId) toggleRead(selectedId); break;
        case 'u': setUnreadOnly((v) => !v); break;
        case 'b': copyBibtex(); break;
        case '1': setTab('stream'); break;
        case '2': setTab('annotated'); break;
        case '/': e.preventDefault(); document.getElementById('global-search')?.focus(); break;
        case 't': setTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'); break;
        case '?': setShowHelp((v) => !v); break;
        case 'Escape': setShowHelp(false); break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [move, selectedId, selectedPaper, toggleRead, copyBibtex, setTheme]);

  const unreadCount = papers.filter((p) => !isRead(p.shortId)).length;

  return (
    <div className="flex min-h-0 flex-1">
      <aside className="flex w-[400px] shrink-0 flex-col border-r border-border bg-surface">
        <div className="border-b border-border px-4 pt-3 pb-2.5">
          {source.kind === 'category' ? (
            <label className="relative block">
              <span className="sr-only">Category</span>
              <select
                value={source.id}
                onChange={(e) => { window.location.href = `/?cat=${encodeURIComponent(e.target.value)}`; }}
                className="w-full cursor-pointer appearance-none truncate bg-transparent pr-6 font-serif text-lg font-semibold focus:outline-none"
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
            <h1 className="truncate font-serif text-lg font-semibold">“{source.query}”</h1>
          )}
          <p className="mt-0.5 text-xs text-muted-foreground tabular">
            {source.kind === 'category' && <span className="font-mono" style={{ color: categoryColor(source.id) }}>{source.id}</span>}
            {source.kind === 'category' && ' · '}
            {total.toLocaleString('en-US')} papers · {unreadCount} unread of {papers.length} loaded
          </p>

          <div className="mt-3 flex items-center gap-1 text-sm">
            <TabButton active={tab === 'stream'} onClick={() => setTab('stream')} label="Stream" count={papers.length} />
            <TabButton active={tab === 'annotated'} onClick={() => setTab('annotated')} label="Annotated" count={annotated.length} />
            <button
              aria-pressed={unreadOnly}
              onClick={() => setUnreadOnly((v) => !v)}
              disabled={tab !== 'stream'}
              className={cn(
                'ml-auto rounded-full border px-2.5 py-0.5 text-xs transition-colors disabled:opacity-40',
                unreadOnly ? 'border-accent bg-accent/10 text-accent' : 'border-border text-muted-foreground hover:text-foreground'
              )}
            >
              Unread only <span className="font-mono opacity-60">u</span>
            </button>
          </div>
        </div>

        <div ref={listRef} role="listbox" aria-label="Papers" className="min-h-0 flex-1 overflow-y-auto">
          {tab === 'stream' ? (
            <>
              {streamRows.map((paper) => (
                <StreamRow
                  key={paper.shortId}
                  paper={paper}
                  selected={paper.shortId === selectedId}
                  read={isRead(paper.shortId)}
                  noteCount={noteCounts.get(paper.shortId) ?? 0}
                  onSelect={() => setSelectedId(paper.shortId)}
                />
              ))}
              <div ref={sentinelRef} className="px-4 py-5 text-center text-xs text-muted-foreground">
                {loading ? 'Loading more…' : failed ? (
                  <button onClick={loadMore} className="underline underline-offset-2 hover:text-foreground">Couldn’t load more. Retry</button>
                ) : !hasMore ? 'End of list' : null}
              </div>
            </>
          ) : annotated.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-muted-foreground">
              Papers you write notes on collect here. Notes never leave this browser.
            </div>
          ) : (
            annotated.map((entry) => (
              <AnnotatedRow
                key={entry.paperId}
                entry={entry}
                selected={entry.paperId === selectedId}
                onSelect={() => setSelectedId(entry.paperId)}
              />
            ))
          )}
        </div>

        <button
          onClick={() => setShowHelp(true)}
          className="flex shrink-0 items-center gap-3 border-t border-border px-4 py-2 text-[11px] text-muted-foreground hover:text-foreground"
        >
          <span className="flex items-center gap-1"><Kbd>j</Kbd><Kbd>k</Kbd> move</span>
          <span className="flex items-center gap-1"><Kbd>p</Kbd> PDF</span>
          <span className="flex items-center gap-1"><Kbd>n</Kbd> note</span>
          <span className="ml-auto flex items-center gap-1"><Kbd>?</Kbd> all shortcuts</span>
        </button>
      </aside>

      <PaperPane
        paper={selectedPaper}
        mode={mode}
        onModeChange={setMode}
        isRead={selectedId ? isRead(selectedId) : false}
        onToggleRead={() => selectedId && toggleRead(selectedId)}
        copied={copied}
        onCopyBibtex={copyBibtex}
        notesInputRef={notesInputRef}
      />

      {showHelp && <ShortcutsDialog onClose={() => setShowHelp(false)} />}
    </div>
  );
}

function TabButton({ active, onClick, label, count }: { active: boolean; onClick: () => void; label: string; count: number }) {
  return (
    <button
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn('rounded-md px-2.5 py-1 transition-colors', active ? 'bg-muted font-medium text-foreground' : 'text-muted-foreground hover:text-foreground')}
    >
      {label} <span className="text-xs text-muted-foreground tabular">{count}</span>
    </button>
  );
}

function StreamRow({ paper, selected, read, noteCount, onSelect }: {
  paper: ArxivPaper;
  selected: boolean;
  read: boolean;
  noteCount: number;
  onSelect: () => void;
}) {
  const color = categoryColor(paper.category);
  const base = paper.shortId.replace(/v\d+$/, '');

  return (
    <button
      data-id={paper.shortId}
      role="option"
      aria-selected={selected}
      onClick={onSelect}
      className={cn(
        'relative block w-full border-b border-border/70 py-2.5 pr-4 pl-5 text-left transition-colors',
        selected ? 'bg-accent/[0.08]' : 'hover:bg-muted/60'
      )}
    >
      <span aria-hidden className={cn('absolute inset-y-0 left-0 w-[3px]', selected ? 'bg-accent' : 'bg-transparent')} />
      <div className="flex items-center gap-2 text-[11px] text-muted-foreground tabular">
        <span aria-hidden className="h-2 w-2 shrink-0 rounded-sm" style={{ background: color }} />
        <span className="font-medium" style={{ color }}>{paper.category}</span>
        <span className="font-mono">{base}</span>
        <span>{formatDate(paper.published)}</span>
        <span className="ml-auto flex items-center gap-2">
          {noteCount > 0 && (
            <span className="flex items-center gap-0.5" title={`${noteCount} note${noteCount === 1 ? '' : 's'}`}>
              <StickyNote className="h-3 w-3" aria-hidden />{noteCount}
            </span>
          )}
          {!read && <span className="h-1.5 w-1.5 rounded-full bg-accent" title="Unread" />}
        </span>
      </div>
      <p className={cn('mt-1 line-clamp-2 font-serif text-[15px] leading-snug', read && !selected ? 'text-muted-foreground' : 'font-medium text-foreground')}>
        <MarkdownRenderer content={paper.title} components={titleComponents} />
      </p>
      <p className="mt-0.5 truncate text-xs text-muted-foreground">{formatAuthors(paper.authors, 2)}</p>
    </button>
  );
}

function AnnotatedRow({ entry, selected, onSelect }: { entry: PaperNote; selected: boolean; onSelect: () => void }) {
  const latest = [...entry.notes].sort((a, b) => b.updatedAt - a.updatedAt)[0];
  return (
    <button
      data-id={entry.paperId}
      role="option"
      aria-selected={selected}
      onClick={onSelect}
      className={cn(
        'relative block w-full border-b border-border/70 py-3 pr-4 pl-5 text-left transition-colors',
        selected ? 'bg-accent/[0.08]' : 'hover:bg-muted/60'
      )}
    >
      <span aria-hidden className={cn('absolute inset-y-0 left-0 w-[3px]', selected ? 'bg-accent' : 'bg-transparent')} />
      <div className="flex items-center gap-2 text-[11px] text-muted-foreground tabular">
        <span className="font-mono">{entry.paperId.replace(/v\d+$/, '')}</span>
        <span className="ml-auto flex items-center gap-1"><StickyNote className="h-3 w-3" aria-hidden />{entry.notes.length}</span>
        {latest && <span>{formatDate(new Date(latest.updatedAt).toISOString())}</span>}
      </div>
      <p className="mt-1 line-clamp-2 font-serif text-[15px] leading-snug font-medium">
        <MarkdownRenderer content={entry.paperTitle} components={titleComponents} />
      </p>
      {latest && (
        <p className="mt-1.5 line-clamp-2 border-l-2 border-accent/40 pl-2 text-xs text-muted-foreground">{latest.content}</p>
      )}
    </button>
  );
}
