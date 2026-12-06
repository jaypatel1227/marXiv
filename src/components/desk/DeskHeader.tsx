import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useStreamSources } from '@/hooks/use-stream-sources';
import { categoryColor } from '@/lib/categories';
import { sourceFromQuery, sourceKey, sourceLabel } from '@/lib/stream';
import { cn } from '@/lib/utils';
import CategoryPicker from './CategoryPicker';
import StreamBuilder from './StreamBuilder';
import type { DeskSource } from './ReadingDesk';

interface DeskHeaderProps {
  source: DeskSource;
  unseenCount: number;
  readingCount: number;
  total: number;
  loaded: number;
}

export default function DeskHeader({ source, unseenCount, readingCount, total, loaded }: DeskHeaderProps) {
  const { sources, has, toggle, save } = useStreamSources();
  const [editing, setEditing] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!editing) return;
    const onDown = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setEditing(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setEditing(false); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey, true); };
  }, [editing]);

  const follow = source.kind === 'category' ? { kind: 'category' as const, value: source.id } : source.kind === 'search' ? sourceFromQuery(source.query) : undefined;
  const following = follow ? has(follow) : false;
  const totalText = Number.isFinite(total) ? total.toLocaleString('en-US') + ' papers on arXiv · ' + loaded + ' loaded' : 'Loading…';

  return (
    <div ref={root} className="relative">
      {source.kind === 'stream' ? (
        <button id="category-picker" type="button" aria-expanded={editing} onClick={() => setEditing((v) => !v)}
          className="group -mx-2 flex items-center gap-2 rounded-xl px-2 py-0.5 text-left transition-colors hover:bg-surface">
          <span className="text-[22px] font-medium tracking-[-0.02em]">Your stream</span>
          <span className="flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-xs text-muted-foreground ring-1 ring-border group-hover:text-foreground">
            Edit <ChevronDown className="h-3 w-3" aria-hidden />
          </span>
        </button>
      ) : source.kind === 'category' ? (
        <CategoryPicker current={source.id} />
      ) : (
        <h1 className="truncate text-[22px] font-medium tracking-[-0.02em]">“{source.query}”</h1>
      )}
      <p className="text-[22px] leading-tight font-medium tracking-[-0.02em] text-muted-foreground/70 tabular">
        {unseenCount} new · {readingCount} in progress
      </p>
      <div className="mt-1.5 flex items-center gap-2 text-xs text-muted-foreground tabular">
        {source.kind === 'stream' ? (
          <span className="flex min-w-0 flex-wrap gap-1">
            {source.sources.map((s) => (
              <span key={sourceKey(s)} className="flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 ring-1 ring-border">
                {s.kind === 'category' && <span aria-hidden className="h-1.5 w-1.5 rounded-full" style={{ background: categoryColor(s.value) }} />}
                <span className={s.kind === 'category' ? 'font-mono' : undefined}>{sourceLabel(s)}</span>
              </span>
            ))}
          </span>
        ) : (
          <>
            <span className="min-w-0 truncate">{source.kind === 'category' && <><span className="font-mono">{source.id}</span> · </>}{totalText}</span>
            {follow && sources && (
              <button type="button" aria-pressed={following} onClick={() => toggle(follow)}
                className={cn('ml-auto shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-colors', following ? 'bg-muted text-foreground' : 'bg-foreground text-background')}>
                {following ? 'In your stream' : 'Add to stream'}
              </button>
            )}
          </>
        )}
      </div>

      {editing && source.kind === 'stream' && (
        <div role="dialog" aria-label="Edit your stream" className="absolute left-0 top-full z-40 mt-2 flex max-h-[min(640px,75vh)] w-[480px] flex-col overflow-hidden rounded-2xl bg-surface shadow-[0_24px_60px_-20px_rgba(0,0,0,0.45)] ring-1 ring-border">
          <StreamBuilder initial={source.sources} saveLabel="Update stream" onSave={(next) => { setEditing(false); save(next); }}
            secondary={<a href="/discover" className="rounded-full px-3 py-2 text-sm text-muted-foreground hover:text-foreground">Browse categories</a>} />
        </div>
      )}
    </div>
  );
}
