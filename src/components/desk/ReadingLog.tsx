import { Check } from 'lucide-react';
import type { ArxivPaper, PaperHtml, PaperSection } from '@/lib/arxiv';
import type { ShelfEntry, ShelfStatus } from '@/lib/storage';
import { shelfProgress } from '@/hooks/use-shelf';
import { cn } from '@/lib/utils';
import { categoryColor } from '@/lib/categories';
import ProgressBar from './ProgressBar';
import { STATUS_LABEL, progressLine } from './PaperCards';

interface ReadingLogProps {
  paper: ArxivPaper;
  html: PaperHtml | null;
  htmlLoading: boolean;
  entry?: ShelfEntry;
  onStatus: (status: ShelfStatus | undefined) => void;
  onToggleSection: (section: PaperSection) => void;
  onOpenSection: (section: PaperSection) => void;
}

const STATUSES: [ShelfStatus, string][] = [['queued', 'q'], ['reading', 'r'], ['done', 'd']];

export default function ReadingLog({ paper, html, htmlLoading, entry, onStatus, onToggleSection, onOpenSection }: ReadingLogProps) {
  const read = new Set(entry?.sectionsRead);
  return (
    <div className="px-4 pt-4">
      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-medium">Reading progress</h2>
        {entry && <span className="text-[28px] leading-none font-light tracking-[-0.03em] tabular">{Math.round(shelfProgress(entry) * 100)}<span className="text-sm text-muted-foreground">%</span></span>}
      </div>

      <div role="radiogroup" aria-label="Shelf status" className="mt-3 grid grid-cols-3 gap-1 rounded-full bg-muted p-1 text-xs">
        {STATUSES.map(([status, key]) => (
          <button
            key={status}
            role="radio"
            aria-checked={entry?.status === status}
            onClick={() => onStatus(entry?.status === status ? undefined : status)}
            className={cn('rounded-full px-2 py-1 transition-colors', entry?.status === status ? 'bg-foreground font-medium text-background' : 'text-muted-foreground hover:text-foreground')}
          >
            {STATUS_LABEL[status]} <span className="font-mono text-[10px] opacity-50">{key}</span>
          </button>
        ))}
      </div>

      {entry && (
        <>
          <ProgressBar value={shelfProgress(entry)} segments={html?.sections.length ?? entry.sectionCount} color={categoryColor(paper.category)} className="mt-3" />
          <p className="mt-1.5 text-[11px] text-muted-foreground">{progressLine(entry)}</p>
        </>
      )}

      <div className="mt-3">
        {htmlLoading && <p className="py-2 text-xs text-muted-foreground">Loading sections from arXiv…</p>}
        {!htmlLoading && !html && <p className="py-2 text-xs text-muted-foreground">arXiv has no HTML version of this paper, so sections can’t be tracked.</p>}
        {html && (
          <ol className="space-y-px">
            {html.sections.map((section) => {
              const done = read.has(section.id);
              return (
                <li key={section.id} className="group flex items-center gap-2 rounded px-1 py-0.5 hover:bg-muted/60">
                  <button
                    onClick={() => onToggleSection(section)}
                    aria-pressed={done}
                    aria-label={`Mark ${section.title} ${done ? 'unread' : 'read'}`}
                    className={cn('flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors', done ? 'border-foreground bg-foreground text-background' : 'border-input hover:border-foreground/50')}
                  >
                    {done && <Check className="h-3 w-3" strokeWidth={3} aria-hidden />}
                  </button>
                  <button onClick={() => onOpenSection(section)} className={cn('min-w-0 flex-1 truncate text-left text-[13px]', done ? 'text-muted-foreground line-through decoration-muted-foreground/40' : 'text-foreground')}>
                    <span className="mr-1.5 font-mono text-[11px] text-muted-foreground">{section.number}</span>{section.title}
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}
