import type { ArxivPaper, PaperFigure } from '@/lib/arxiv';
import type { ShelfEntry, ShelfStatus } from '@/lib/storage';
import { categoryColor } from '@/lib/categories';
import { shelfProgress } from '@/hooks/use-shelf';
import { cn, formatAuthors, formatDate } from '@/lib/utils';
import MarkdownRenderer from '../MarkdownRenderer';
import ProgressBar from './ProgressBar';

const titleComponents = { p: 'span' as const };

export const STATUS_LABEL: Record<ShelfStatus, string> = { queued: 'Set aside', reading: 'Reading', done: 'Finished' };

export function progressLine(entry: ShelfEntry): string {
  if (entry.status === 'done') return 'Finished';
  if (!entry.sectionCount) return entry.status === 'reading' ? 'Started' : 'Not started';
  const base = `${entry.sectionsRead.length} of ${entry.sectionCount} sections`;
  return entry.lastSection ? `${base} · last read ${entry.lastSection}` : base;
}

function CardShell({ id, selected, onSelect, children }: { id: string; selected: boolean; onSelect: () => void; children: React.ReactNode }) {
  return (
    <button
      data-id={id}
      role="option"
      aria-selected={selected}
      onClick={onSelect}
      className={cn(
        'group relative block w-full rounded-2xl px-4 py-3 text-left transition-colors',
        selected ? 'anchor bg-anchor text-anchor-foreground shadow-[0_10px_30px_-18px_rgba(0,0,0,0.6)]' : 'bg-surface hover:ring-1 hover:ring-border'
      )}
    >
      {children}
    </button>
  );
}

export function StreamCard({ paper, selected, read, noteCount, lastNote, entry, figure, tag, onSelect }: {
  figure?: PaperFigure;
  tag?: string;
  paper: ArxivPaper;
  selected: boolean;
  read: boolean;
  noteCount: number;
  lastNote?: string;
  entry?: ShelfEntry;
  onSelect: () => void;
}) {
  const color = categoryColor(paper.category);
  return (
    <CardShell id={paper.shortId} selected={selected} onSelect={onSelect}>
      <div className={cn('flex items-center gap-2 text-[11px] tabular', selected ? 'text-anchor-muted' : 'text-muted-foreground')}>
        <span className="rounded-full px-1.5 font-medium leading-4" style={{ background: 'color-mix(in srgb, ' + color + ' 16%, transparent)', color: selected ? undefined : color }}>{paper.category}</span>
        <span className="font-mono">{paper.shortId.replace(/v\d+$/, '')}</span>
        <span>{formatDate(paper.published)}</span>
        {tag && <span className="truncate">{tag}</span>}
        <span className="ml-auto flex items-center gap-2">
          {entry && <span className={cn('rounded-full px-2 text-[10px] leading-4', selected ? 'bg-anchor-foreground/15' : 'bg-muted text-foreground/80')}>{STATUS_LABEL[entry.status]}</span>}
          {!read && <span className={cn('h-1.5 w-1.5 rounded-full', selected ? 'bg-anchor-foreground' : 'bg-foreground')} title="New" />}
        </span>
      </div>
      {selected && figure && (
        <div className="mt-2.5 flex h-24 items-center justify-center overflow-hidden rounded-xl bg-white p-1.5">
          <img src={figure.src} alt={figure.label} className="max-h-full max-w-full object-contain" />
        </div>
      )}
      <p className={cn('mt-1.5 line-clamp-2 text-[15px] leading-snug tracking-[-0.01em]', selected ? 'font-medium' : read && !entry ? 'text-muted-foreground' : 'font-medium text-foreground')}>
        <MarkdownRenderer content={paper.title} components={titleComponents} />
      </p>
      <p className={cn('mt-0.5 truncate text-xs', selected ? 'text-anchor-muted' : 'text-muted-foreground')}>{formatAuthors(paper.authors, 2)}</p>
      {entry && entry.status !== 'queued' && <ProgressBar value={shelfProgress(entry)} segments={entry.sectionCount} color={selected ? 'var(--anchor-foreground)' : color} tone={selected ? 'anchor' : 'default'} className="mt-2.5" />}
      {lastNote && (
        <p className={cn('mt-2.5 line-clamp-2 rounded-lg px-2.5 py-1.5 text-xs', selected ? 'bg-anchor-foreground/10' : 'bg-note text-foreground/80')}>
          {lastNote}{noteCount > 1 && <span className="opacity-60"> · {noteCount} notes</span>}
        </p>
      )}
    </CardShell>
  );
}

export function ShelfCard({ entry, selected, lastNote, onSelect }: { entry: ShelfEntry; selected: boolean; lastNote?: string; onSelect: () => void }) {
  const color = categoryColor(entry.category);
  return (
    <CardShell id={entry.shortId} selected={selected} onSelect={onSelect}>
      <div className={cn('flex items-center gap-2 text-[11px] tabular', selected ? 'text-anchor-muted' : 'text-muted-foreground')}>
        <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: color }} />
        <span className="font-medium">{entry.category}</span>
        <span className="font-mono">{entry.shortId.replace(/v\d+$/, '')}</span>
      </div>
      <p className="mt-1.5 line-clamp-2 text-[15px] leading-snug font-medium tracking-[-0.01em]">
        <MarkdownRenderer content={entry.title} components={titleComponents} />
      </p>
      <p className={cn('mt-0.5 truncate text-xs', selected ? 'text-anchor-muted' : 'text-muted-foreground')}>{formatAuthors(entry.authors, 2)}</p>
      <ProgressBar value={shelfProgress(entry)} segments={entry.sectionCount} color={selected ? 'var(--anchor-foreground)' : color} tone={selected ? 'anchor' : 'default'} className="mt-2.5" />
      <p className={cn('mt-1.5 truncate text-[11px]', selected ? 'text-anchor-muted' : 'text-muted-foreground')}>{progressLine(entry)}</p>
      {lastNote && <p className={cn('mt-2.5 line-clamp-2 rounded-lg px-2.5 py-1.5 text-xs', selected ? 'bg-anchor-foreground/10' : 'bg-note text-foreground/80')}>{lastNote}</p>}
    </CardShell>
  );
}
