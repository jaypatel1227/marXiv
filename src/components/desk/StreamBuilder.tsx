import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { CATEGORY_MAP, FEATURED_CATEGORIES, categoryColor } from '@/lib/categories';
import type { StreamSource, StreamSourceKind } from '@/lib/storage';
import { sourceKey, sourceLabel } from '@/lib/stream';
import { cn } from '@/lib/utils';

interface StreamBuilderProps {
  initial: StreamSource[];
  saveLabel: string;
  onSave: (sources: StreamSource[]) => void;
  secondary?: React.ReactNode;
}

const TERM_KINDS: { id: Extract<StreamSourceKind, 'keyword' | 'author'>; label: string; placeholder: string }[] = [
  { id: 'keyword', label: 'Keyword', placeholder: 'e.g. diffusion, dark matter' },
  { id: 'author', label: 'Author', placeholder: 'e.g. Yann LeCun' },
];

export default function StreamBuilder({ initial, saveLabel, onSave, secondary }: StreamBuilderProps) {
  const [draft, setDraft] = useState<StreamSource[]>(initial);
  const [catFilter, setCatFilter] = useState('');
  const [term, setTerm] = useState('');
  const [termKind, setTermKind] = useState<'keyword' | 'author'>('keyword');

  const keys = new Set(draft.map(sourceKey));
  const toggle = (s: Pick<StreamSource, 'kind' | 'value'>) =>
    setDraft((list) => (keys.has(sourceKey(s)) ? list.filter((x) => sourceKey(x) !== sourceKey(s)) : [...list, { ...s, addedAt: Date.now() }]));

  const matches = useMemo(() => {
    const q = catFilter.trim().toLowerCase();
    if (!q) return [];
    return Object.keys(CATEGORY_MAP).filter((id) => id.toLowerCase().includes(q) || CATEGORY_MAP[id].toLowerCase().includes(q)).slice(0, 8);
  }, [catFilter]);

  const addTerm = () => {
    const value = term.trim();
    if (!value) return;
    if (!keys.has(sourceKey({ kind: termKind, value }))) toggle({ kind: termKind, value });
    setTerm('');
  };

  const chip = (id: string) => {
    const on = keys.has(sourceKey({ kind: 'category', value: id }));
    return (
      <button
        key={id}
        type="button"
        aria-pressed={on}
        onClick={() => toggle({ kind: 'category', value: id })}
        className={cn('flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm transition-colors', on ? 'bg-foreground text-background' : 'bg-muted hover:bg-foreground/10')}
      >
        <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: categoryColor(id) }} />
        {CATEGORY_MAP[id]}
        <span className="font-mono text-[11px] opacity-60">{id}</span>
      </button>
    );
  };

  return (
    <div className="flex min-h-0 flex-col">
      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-5">
        <section>
          <h3 className="text-sm font-medium">Categories</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">New submissions, including cross-lists.</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {[...new Set([...FEATURED_CATEGORIES, ...draft.filter((s) => s.kind === 'category').map((s) => s.value)])].map(chip)}
          </div>
          <input
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            placeholder="Find another category, e.g. hep-th or robotics"
            aria-label="Find a category"
            className="mt-3 w-full rounded-full bg-muted px-4 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/30"
          />
          {matches.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">{matches.map(chip)}</div>
          )}
        </section>

        <section>
          <h3 className="text-sm font-medium">Keywords and authors</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">Matched anywhere on arXiv, newest first.</p>
          <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); addTerm(); }}>
            <div role="radiogroup" aria-label="Term type" className="flex shrink-0 rounded-full bg-muted p-1 text-xs">
              {TERM_KINDS.map((k) => (
                <button key={k.id} type="button" role="radio" aria-checked={termKind === k.id} onClick={() => setTermKind(k.id)}
                  className={cn('rounded-full px-3 py-1 transition-colors', termKind === k.id ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}>
                  {k.label}
                </button>
              ))}
            </div>
            <input
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder={TERM_KINDS.find((k) => k.id === termKind)?.placeholder}
              aria-label={termKind === 'author' ? 'Author name' : 'Keyword'}
              className="min-w-0 flex-1 rounded-full bg-muted px-4 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/30"
            />
            <button type="submit" disabled={!term.trim()} className="rounded-full px-3 text-sm ring-1 ring-border disabled:opacity-40">Add</button>
          </form>
        </section>

        <section>
          <h3 className="text-sm font-medium">In your stream <span className="text-muted-foreground tabular">{draft.length}</span></h3>
          {draft.length === 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">Nothing yet. Pick at least one category, keyword or author.</p>
          ) : (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {draft.map((s) => (
                <li key={sourceKey(s)} className="flex items-center gap-1 rounded-full bg-surface py-1 pl-3 pr-1 text-sm ring-1 ring-border">
                  {s.kind === 'category' && <span aria-hidden className="mr-0.5 h-2 w-2 rounded-full" style={{ background: categoryColor(s.value) }} />}
                  <span className={s.kind === 'category' ? 'font-mono text-xs' : undefined}>{sourceLabel(s)}</span>
                  <button type="button" onClick={() => toggle(s)} aria-label={'Remove ' + sourceLabel(s)} className="rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
                    <X className="h-3 w-3" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-3">
        <p className="text-xs text-muted-foreground">Saved only in this browser.</p>
        <div className="flex items-center gap-2">
          {secondary}
          <button type="button" disabled={draft.length === 0} onClick={() => onSave(draft)}
            className="rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-40">
            {saveLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
