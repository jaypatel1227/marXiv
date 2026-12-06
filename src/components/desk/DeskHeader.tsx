import { useStreamSources } from '@/hooks/use-stream-sources';
import { categoryColor } from '@/lib/categories';
import { isValidSource, sourceFromQuery, sourceKey, sourceLabel } from '@/lib/stream';
import { cn } from '@/lib/utils';
import CategoryPicker from './CategoryPicker';
import type { DeskSource } from './ReadingDesk';

interface DeskHeaderProps {
  source: DeskSource;
  readingCount: number;
  total?: number;
  loaded: number;
}

export default function DeskHeader({ source, readingCount, total, loaded }: DeskHeaderProps) {
  const { sources, has, toggle } = useStreamSources();

  const follow = source.kind === 'category' ? { kind: 'category' as const, value: source.id } : source.kind === 'search' ? sourceFromQuery(source.query) : undefined;
  const following = follow ? has(follow) : false;
  const totalText = total === undefined ? '' : total.toLocaleString('en-US') + ' papers on arXiv · ' + loaded + ' loaded';

  return (
    <div className="relative">
      {source.kind === 'stream' ? (
        <a id="category-picker" href="/stream"
          className="group -mx-2 flex items-center gap-2 rounded-xl px-2 py-0.5 text-left transition-colors hover:bg-surface">
          <span className="text-[22px] font-medium tracking-[-0.02em]">Your stream</span>
          <span className="flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-xs text-muted-foreground ring-1 ring-border group-hover:text-foreground">
            Edit
          </span>
        </a>
      ) : source.kind === 'category' ? (
        <CategoryPicker current={source.id} />
      ) : source.kind === 'paper' ? (
        <h1 className="text-[22px] font-medium">arXiv:{source.id}</h1>
      ) : (
        <h1 className="truncate text-[22px] font-medium tracking-[-0.02em]">“{source.query}”</h1>
      )}
      <p className="text-[22px] leading-tight font-medium tracking-[-0.02em] text-muted-foreground/70 tabular">
        {readingCount} in progress
      </p>
      <div className="mt-1.5 flex items-center gap-2 text-xs text-muted-foreground tabular">
        {source.kind === 'stream' ? (
          <span className="flex min-w-0 flex-wrap gap-1">
            {source.sources.filter(isValidSource).map((s) => (
              <span key={sourceKey(s)} className="flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 ring-1 ring-border">
                {s.kind === 'category' && <span aria-hidden className="h-1.5 w-1.5 rounded-full" style={{ background: categoryColor(s.value) }} />}
                <span className={s.kind === 'category' ? 'font-mono' : undefined}>{sourceLabel(s)}</span>
              </span>
            ))}
          </span>
        ) : (
          source.kind !== 'paper' && <>
            <span className="min-w-0 truncate">{source.kind === 'category' && <><span className="font-mono">{source.id}</span> · </>}{totalText}</span>
            {follow && sources && (
              <button type="button" aria-pressed={following} onClick={() => toggle(follow)}
                className={cn('ml-auto shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-colors', following ? 'bg-muted text-foreground' : 'bg-foreground text-background')}>
                {following ? 'In your stream' : 'Add to stream'}
              </button>
            )}
          </>
        )}
        {source.kind === 'stream' && <span>{totalText}</span>}
      </div>

    </div>
  );
}
