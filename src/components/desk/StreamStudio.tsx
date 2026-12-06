import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { ArxivPaper } from '@/lib/arxiv';
import { CATEGORY_MAP, categoryColor } from '@/lib/categories';
import type { StreamMatch, StreamSource, StreamSourceKind } from '@/lib/storage';
import { FIELD_LABEL, isValidSource, matchSource, sourceKey, sourceLabel, sourceMatches, streamQuery } from '@/lib/stream';
import { useStreamSources } from '@/hooks/use-stream-sources';
import { cn, dayLabel, formatAuthors } from '@/lib/utils';
import SimpleEditor, { categoryMatches, inputClass } from './StreamBuilder';

type View = 'simple' | 'rules' | 'query';
const FIELDS: StreamSourceKind[] = ['category', 'keyword', 'title', 'abstract', 'author', 'query'];
const PREVIEW_SIZE = 12;

function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex shrink-0 rounded-full bg-muted p-1 text-xs">
      {options.map(([id, name]) => (
        <button key={id} type="button" role="radio" aria-checked={value === id} onClick={() => onChange(id)}
          className={cn('rounded-full px-3 py-1 transition-colors', value === id ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}>
          {name}
        </button>
      ))}
    </div>
  );
}

function FieldMenu({ value, onChange }: { value: StreamSourceKind; onChange: (k: StreamSourceKind) => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  return (
    <div ref={root} className="relative shrink-0">
      <button type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="w-[104px] rounded-full bg-muted px-3 py-2 text-left text-sm">
        {FIELD_LABEL[value]}
      </button>
      {open && (
        <ul role="listbox" className="absolute left-0 top-full z-30 mt-1 w-40 rounded-xl bg-surface p-1 shadow-[0_16px_40px_-16px_rgba(0,0,0,0.4)] ring-1 ring-border">
          {FIELDS.map((k) => (
            <li key={k}>
              <button type="button" role="option" aria-selected={k === value} onClick={() => { onChange(k); setOpen(false); }}
                className={cn('w-full rounded-lg px-2.5 py-1.5 text-left text-sm', k === value ? 'bg-foreground text-background' : 'hover:bg-muted')}>
                {FIELD_LABEL[k]}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function RuleRow({ rule, hits, previewSize, onChange, onRemove }: { rule: StreamSource; hits?: number; previewSize: number; onChange: (r: StreamSource) => void; onRemove: () => void }) {
  const [focused, setFocused] = useState(false);
  const suggestions = rule.kind === 'category' && focused && !CATEGORY_MAP[rule.value] ? categoryMatches(rule.value, 6) : [];
  const invalid = rule.value.trim() !== '' && !isValidSource(rule);
  return (
    <li className="rounded-2xl bg-background/60 p-2 ring-1 ring-border">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented label="Include or exclude" value={rule.exclude ? 'exclude' : 'include'} options={[['include', 'Include'], ['exclude', 'Exclude']]} onChange={(v) => onChange({ ...rule, exclude: v === 'exclude' })} />
        <FieldMenu value={rule.kind} onChange={(kind) => onChange({ ...rule, kind })} />
        <input value={rule.value} onChange={(e) => onChange({ ...rule, value: e.target.value })} onFocus={() => setFocused(true)} onBlur={() => setTimeout(() => setFocused(false), 150)}
          aria-label={FIELD_LABEL[rule.kind] + ' value'}
          placeholder={rule.kind === 'category' ? 'cs.LG' : rule.kind === 'author' ? 'Author name' : rule.kind === 'query' ? 'au:hinton AND ti:capsule' : 'phrase'}
          className={cn(inputClass, 'min-w-[160px] flex-1', (rule.kind === 'category' || rule.kind === 'query') && 'font-mono', invalid && 'ring-2 ring-destructive/40')} />
        <span className="w-14 shrink-0 text-right text-xs text-muted-foreground tabular" title={'Matches among the ' + previewSize + ' newest papers in the preview'}>
          {rule.exclude || rule.kind === 'query' || hits === undefined ? '' : hits + '/' + previewSize}
        </span>
        <button type="button" onClick={onRemove} aria-label="Remove rule" className="rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
      </div>
      {suggestions.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1 pl-1">
          {suggestions.map((id) => (
            <button key={id} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => onChange({ ...rule, value: id })} className="flex items-center gap-1.5 rounded-full bg-surface px-2.5 py-1 text-xs ring-1 ring-border hover:bg-muted">
              <span aria-hidden className="h-1.5 w-1.5 rounded-full" style={{ background: categoryColor(id) }} />{CATEGORY_MAP[id]} <span className="font-mono opacity-60">{id}</span>
            </button>
          ))}
        </div>
      )}
    </li>
  );
}

function usePreview(query: string) {
  const [state, setState] = useState<{ query: string; papers: ArxivPaper[]; total: number; failed?: 'busy' | 'query' }>({ query: '', papers: [], total: 0 });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!query) return;
    const ctl = new AbortController();
    let retry: ReturnType<typeof setTimeout> | undefined;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch('/api/search.json?raw=1&max_results=' + PREVIEW_SIZE + '&q=' + encodeURIComponent(query), { signal: ctl.signal });
        if (res.status === 503) {
          setState((s) => ({ ...s, query, failed: 'busy' }));
          retry = setTimeout(() => setAttempt((n) => n + 1), 5000);
          return;
        }
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data: { entries: ArxivPaper[]; totalResults: number } = await res.json();
        setState({ query, papers: data.entries, total: data.totalResults });
      } catch (e) {
        if (!ctl.signal.aborted) setState({ query, papers: [], total: 0, failed: 'query' });
      }
    }, 1200);
    return () => { clearTimeout(timer); if (retry) clearTimeout(retry); ctl.abort(); };
  }, [query, attempt]);
  return { ...state, loading: Boolean(query) && state.query !== query };
}

export default function StreamStudio() {
  const { sources, match: savedMatch, loaded, save } = useStreamSources();
  const onboarding = loaded && (sources?.length ?? 0) === 0;
  const [draft, setDraft] = useState<StreamSource[]>();
  const [match, setMatch] = useState<StreamMatch>('any');
  const [view, setView] = useState<View>('simple');
  const [rawQuery, setRawQuery] = useState('');

  useEffect(() => {
    if (loaded && sources && draft === undefined) {
      setDraft(sources);
      setMatch(savedMatch);
      if (sources.some((s) => s.exclude || !['category', 'keyword', 'author'].includes(s.kind)) || savedMatch === 'all') setView('rules');
    }
  }, [loaded, sources, savedMatch, draft]);

  const rules = draft ?? [];
  const query = useMemo(() => streamQuery(rules, match), [rules, match]);
  const preview = usePreview(query);
  const hits = useMemo(() => new Map(rules.map((r) => [sourceKey(r), preview.papers.filter((p) => sourceMatches(p, r)).length])), [rules, preview.papers]);
  const dirty = JSON.stringify(rules) !== JSON.stringify(sources ?? []) || match !== savedMatch;

  if (!loaded || !draft) return null;

  const update = (i: number, r: StreamSource) => setDraft(rules.map((x, j) => (j === i ? r : x)));
  const commit = async () => { await save(rules.filter(isValidSource), match); window.location.href = '/'; };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 lg:flex-row lg:overflow-hidden">
      <section className="flex min-w-0 shrink-0 flex-col rounded-3xl bg-surface ring-1 ring-border lg:flex-1 lg:shrink lg:overflow-hidden">
        <div className="px-5 pt-6 pb-4 sm:px-6">
          <h1 className="text-[28px] leading-[1.05] sm:text-[34px] font-medium tracking-[-0.03em]">{onboarding ? 'Build your stream.' : 'Your stream.'}</h1>
          <p className="text-[28px] leading-[1.05] sm:text-[34px] font-medium tracking-[-0.03em] text-muted-foreground/60">
            {onboarding ? 'Follow what you read; skip the rest.' : rules.length + (rules.length === 1 ? ' rule' : ' rules')}
          </p>
          <p className="mt-3 max-w-[620px] text-sm leading-relaxed text-muted-foreground">
            A stream is the set of arXiv papers you follow. Add areas, keywords or authors, and papers matching them arrive newest first. Use Rules to exclude things or require several at once.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <Segmented label="Editor" value={view} options={[['simple', 'Simple'], ['rules', 'Rules'], ['query', 'arXiv query']]} onChange={setView} />
            <p className="text-xs text-muted-foreground">Saved only in this browser.</p>
          </div>
        </div>

        <div className="min-h-0 flex-1 border-t border-border px-5 py-5 sm:px-6 lg:overflow-y-auto">
          {view === 'simple' && <SimpleEditor value={rules} onChange={setDraft} />}
          {view === 'rules' && (
            <div>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                Show papers matching
                <Segmented label="Match" value={match} options={[['any', 'any'], ['all', 'all']]} onChange={setMatch} />
                of the include rules.
              </div>
              <ul className="mt-4 space-y-2">
                {rules.map((r, i) => (
                  <RuleRow key={i} rule={r} hits={hits.get(sourceKey(r))} previewSize={preview.papers.length} onChange={(next) => update(i, next)} onRemove={() => setDraft(rules.filter((_, j) => j !== i))} />
                ))}
              </ul>
              <button type="button" onClick={() => setDraft([...rules, { kind: 'keyword', value: '', addedAt: Date.now() }])} className="mt-3 rounded-full px-4 py-2 text-sm ring-1 ring-border hover:bg-muted">
                Add rule
              </button>
            </div>
          )}
          {view === 'query' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-medium">Current query</h3>
                <p className="mt-0.5 text-xs text-muted-foreground">What marXiv sends to the arXiv API. The proxy forwards it and stores nothing.</p>
                <pre className="mt-2 overflow-x-auto whitespace-pre-wrap rounded-2xl bg-muted p-4 font-mono text-xs leading-relaxed">{query || 'Add a rule to build a query.'}</pre>
              </div>
              <form onSubmit={(e) => { e.preventDefault(); if (rawQuery.trim()) { setDraft([{ kind: 'query', value: rawQuery.trim(), addedAt: Date.now() }]); setMatch('any'); setView('rules'); } }}>
                <h3 className="text-sm font-medium">Write your own</h3>
                <p className="mt-0.5 text-xs text-muted-foreground">arXiv syntax: <span className="font-mono">cat:</span> <span className="font-mono">ti:</span> <span className="font-mono">abs:</span> <span className="font-mono">au:</span> with AND, OR, ANDNOT and parentheses. This replaces your rules.</p>
                <textarea value={rawQuery} onChange={(e) => setRawQuery(e.target.value)} rows={3} aria-label="arXiv query" placeholder='(cat:cs.LG OR cat:stat.ML) AND abs:"in-context learning" ANDNOT ti:survey'
                  className="mt-2 w-full rounded-2xl bg-muted p-4 font-mono text-xs placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/30" />
                <button type="submit" disabled={!rawQuery.trim()} className="mt-2 rounded-full px-4 py-2 text-sm ring-1 ring-border disabled:opacity-40">Use this query</button>
              </form>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3 sm:px-6">
          <ul className="flex min-w-0 flex-wrap gap-1">
            {rules.filter(isValidSource).map((s) => (
              <li key={sourceKey(s)} className={cn('flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ring-1 ring-border', s.exclude && 'text-muted-foreground line-through decoration-foreground/30')}>
                {s.kind === 'category' && <span aria-hidden className="h-1.5 w-1.5 rounded-full" style={{ background: categoryColor(s.value) }} />}
                {sourceLabel(s)}
              </li>
            ))}
          </ul>
          <div className="flex shrink-0 items-center gap-2">
            <a href="/" className="rounded-full px-3 py-2 text-sm text-muted-foreground hover:text-foreground">{onboarding ? 'Back' : 'Cancel'}</a>
            <button type="button" disabled={!query || (!dirty && !onboarding)} onClick={commit} className="rounded-full bg-brand px-4 py-2 text-sm font-medium text-brand-foreground disabled:opacity-40">
              {onboarding ? 'Start reading' : 'Save stream'}
            </button>
          </div>
        </div>
      </section>

      <aside aria-label="Live preview" className="flex max-h-[80vh] w-full shrink-0 flex-col overflow-hidden rounded-3xl bg-anchor text-anchor-foreground lg:max-h-none lg:w-[440px]">
        <div className="px-6 pt-6 pb-4">
          <p className="text-[22px] leading-tight font-medium tracking-[-0.02em]">Coming in</p>
          <p className="text-[22px] leading-tight font-medium tracking-[-0.02em] text-anchor-muted">{!query ? 'Nothing yet' : preview.failed === 'busy' ? 'Waiting for arXiv' : preview.loading ? 'Checking arXiv…' : preview.papers.length ? 'Newest ' + preview.papers.length + ' matches' : 'No matches'}</p>
          <p className="mt-1 text-xs text-anchor-muted">{query ? 'Updates as you edit.' : 'Pick something to follow to see its newest papers here.'}</p>
        </div>
        <ol className={cn('min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3 pb-3 transition-opacity', preview.loading && 'opacity-50')}>
          {preview.failed === 'query' && <li className="px-3 text-sm text-anchor-muted">arXiv didn't accept this query. Check the syntax.</li>}
          {preview.failed === 'busy' && <li className="px-3 text-sm text-anchor-muted">arXiv is rate-limiting requests. Retrying in a few seconds.</li>}
          {preview.papers.map((p, i) => {
            const via = matchSource(p, rules);
            const day = dayLabel(p.published);
            const newDay = i === 0 || dayLabel(preview.papers[i - 1].published) !== day;
            return (
              <li key={p.shortId}>
                {newDay && <p className="px-1 pt-2 pb-1.5 text-xs text-anchor-muted">{day}</p>}
                <div className="rounded-2xl bg-anchor-foreground/[0.06] px-4 py-3">
                <div className="flex items-center gap-2 text-[11px] text-anchor-muted tabular">
                  <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: categoryColor(p.category) }} />
                  <span>{p.category}</span>
                  <span className="font-mono">{p.shortId}</span>
                  {via && <span className="truncate">via {sourceLabel(via)}</span>}
                </div>
                <p className="mt-1 line-clamp-2 text-sm font-medium leading-snug">{p.title}</p>
                <p className="mt-0.5 truncate text-xs text-anchor-muted">{formatAuthors(p.authors, 2)}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </aside>
    </div>
  );
}
