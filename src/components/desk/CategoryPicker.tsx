import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { CATEGORY_GROUPS, CATEGORY_MAP, categoryColor } from '@/lib/categories';
import { cn } from '@/lib/utils';

export default function CategoryPicker({ current }: { current: string }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const onDown = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey, true); };
  }, [open]);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return Object.entries(CATEGORY_GROUPS)
      .map(([group, ids]) => [group, ids.filter((id) => !q || id.toLowerCase().includes(q) || CATEGORY_MAP[id]?.toLowerCase().includes(q) || group.toLowerCase().includes(q))] as const)
      .filter(([, ids]) => ids.length > 0);
  }, [query]);

  const go = (id: string) => { setOpen(false); window.location.href = `/discover?cat=${encodeURIComponent(id)}`; };
  const first = groups[0]?.[1][0];

  return (
    <div ref={root} className="relative">
      <button
        id="category-picker"
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => { setOpen((v) => !v); setQuery(''); }}
        className="group -mx-2 flex max-w-full items-center gap-2 rounded-xl px-2 py-0.5 text-left transition-colors hover:bg-surface"
      >
        <span className="truncate text-[22px] font-medium tracking-[-0.02em]">{CATEGORY_MAP[current] ?? current}</span>
        <span className="flex shrink-0 items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-xs text-muted-foreground ring-1 ring-border group-hover:text-foreground">
          Change <ChevronDown className="h-3 w-3" aria-hidden />
        </span>
      </button>

      {open && (
        <div role="dialog" aria-label="Choose an arXiv category" className="absolute left-0 top-full z-40 mt-2 flex max-h-[min(560px,70vh)] w-[380px] flex-col overflow-hidden rounded-2xl bg-surface shadow-[0_24px_60px_-20px_rgba(0,0,0,0.45)] ring-1 ring-border">
          <form className="relative border-b border-border p-2" onSubmit={(e) => { e.preventDefault(); if (first) go(first); }}>
            <Search className="pointer-events-none absolute left-5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input
              ref={input}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter categories, e.g. hep-th or vision"
              aria-label="Filter categories"
              className="w-full rounded-full bg-muted py-2 pl-9 pr-3 text-sm placeholder:text-muted-foreground focus:outline-none"
            />
          </form>
          <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
            {groups.length === 0 && <p className="px-3 py-6 text-center text-sm text-muted-foreground">No category matches “{query}”.</p>}
            {groups.map(([group, ids]) => (
              <section key={group} className="py-1">
                <h3 className="px-2.5 pt-1.5 pb-1 text-xs font-medium text-muted-foreground">{group}</h3>
                {ids.map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => go(id)}
                    aria-current={id === current ? 'true' : undefined}
                    className={cn('flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors', id === current ? 'bg-foreground text-background' : 'hover:bg-muted')}
                  >
                    <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: categoryColor(id) }} />
                    <span className="min-w-0 flex-1 truncate">{CATEGORY_MAP[id]}</span>
                    <span className={cn('shrink-0 font-mono text-[11px]', id === current ? 'opacity-70' : 'text-muted-foreground')}>{id}</span>
                  </button>
                ))}
              </section>
            ))}
          </div>
          <p className="border-t border-border px-3 py-2 text-[11px] text-muted-foreground">Streams include papers cross-listed into the category. Press Enter to open the first match.</p>
        </div>
      )}
    </div>
  );
}
