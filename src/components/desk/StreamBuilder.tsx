import { useMemo, useState } from 'react';
import { CATEGORY_MAP, FEATURED_CATEGORIES, categoryColor } from '@/lib/categories';
import type { StreamSource } from '@/lib/storage';
import { sourceKey } from '@/lib/stream';
import { cn } from '@/lib/utils';

export const inputClass = 'rounded-full bg-muted px-4 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/30';

export function categoryMatches(query: string, limit = 8): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return Object.keys(CATEGORY_MAP).filter((id) => id.toLowerCase().includes(q) || CATEGORY_MAP[id].toLowerCase().includes(q)).slice(0, limit);
}

export function CategoryChip({ id, on, onClick }: { id: string; on: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={cn('flex max-w-full items-center gap-1.5 rounded-full px-3 py-1.5 text-left text-sm transition-colors', on ? 'bg-foreground text-background' : 'bg-muted hover:bg-foreground/10')}>
      <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: categoryColor(id) }} />
      {CATEGORY_MAP[id]}
      <span className="font-mono text-[11px] opacity-60">{id}</span>
    </button>
  );
}

// The simple layer of the stream editor: categories plus keyword/author chips.
export default function SimpleEditor({ value, onChange }: { value: StreamSource[]; onChange: (next: StreamSource[]) => void }) {
  const [catFilter, setCatFilter] = useState('');
  const [term, setTerm] = useState('');
  const [termKind, setTermKind] = useState<'keyword' | 'author'>('keyword');
  const keys = new Set(value.map(sourceKey));
  const toggle = (s: Pick<StreamSource, 'kind' | 'value'>) =>
    onChange(keys.has(sourceKey(s)) ? value.filter((x) => sourceKey(x) !== sourceKey(s)) : [...value, { ...s, addedAt: Date.now() }]);
  const matches = useMemo(() => categoryMatches(catFilter), [catFilter]);
  const chips = [...new Set([...FEATURED_CATEGORIES, ...value.filter((s) => s.kind === 'category' && !s.exclude).map((s) => s.value)])];

  const addTerm = () => {
    const v = term.trim();
    if (v && !keys.has(sourceKey({ kind: termKind, value: v }))) toggle({ kind: termKind, value: v });
    setTerm('');
  };

  return (
    <div className="space-y-6">
      <section>
        <h3 className="text-sm font-medium">Categories</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">New submissions, including cross-lists.</p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {chips.map((id) => <CategoryChip key={id} id={id} on={keys.has(sourceKey({ kind: 'category', value: id }))} onClick={() => toggle({ kind: 'category', value: id })} />)}
        </div>
        <input value={catFilter} onChange={(e) => setCatFilter(e.target.value)} placeholder="Find another category, e.g. hep-th or robotics" aria-label="Find a category" className={cn(inputClass, 'mt-3 w-full')} />
        {matches.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {matches.map((id) => <CategoryChip key={id} id={id} on={keys.has(sourceKey({ kind: 'category', value: id }))} onClick={() => toggle({ kind: 'category', value: id })} />)}
          </div>
        )}
      </section>
      <section>
        <h3 className="text-sm font-medium">Keywords and authors</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">Matched anywhere on arXiv.</p>
        <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); addTerm(); }}>
          <div role="radiogroup" aria-label="Term type" className="flex shrink-0 rounded-full bg-muted p-1 text-xs">
            {(['keyword', 'author'] as const).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={termKind === k} onClick={() => setTermKind(k)}
                className={cn('rounded-full px-3 py-1 capitalize transition-colors', termKind === k ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}>
                {k}
              </button>
            ))}
          </div>
          <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder={termKind === 'author' ? 'e.g. Yann LeCun' : 'e.g. diffusion, dark matter'}
            aria-label={termKind === 'author' ? 'Author name' : 'Keyword'} className={cn(inputClass, 'min-w-0 flex-1')} />
          <button type="submit" disabled={!term.trim()} className="rounded-full px-3 text-sm ring-1 ring-border disabled:opacity-40">Add</button>
        </form>
      </section>
    </div>
  );
}
