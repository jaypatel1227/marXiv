import { useState, type Ref } from 'react';
import { Check, Copy, ExternalLink, FileText, BookOpen, Circle, CircleCheck } from 'lucide-react';
import type { ArxivPaper } from '@/lib/arxiv';
import { CATEGORY_MAP, categoryColor } from '@/lib/categories';
import { cn, formatAuthors, formatDate } from '@/lib/utils';
import MarkdownRenderer from '../MarkdownRenderer';
import DeskNotes from './DeskNotes';
import { Kbd } from './ShortcutsDialog';

export type PaneMode = 'abstract' | 'pdf';

export function pdfUrl(paper: ArxivPaper): string {
  return `https://arxiv.org/pdf/${paper.shortId}`;
}

export function bibtex(paper: ArxivPaper): string {
  const base = paper.shortId.replace(/v\d+$/, '');
  const year = paper.published.slice(0, 4);
  const firstAuthor = (paper.authors[0] ?? 'anon').split(' ').pop()?.toLowerCase().replace(/[^a-z]/g, '') ?? 'anon';
  return [
    `@article{${firstAuthor}${year}_${base.replace(/[^0-9]/g, '')},`,
    `  title   = {${paper.title}},`,
    `  author  = {${paper.authors.join(' and ')}},`,
    `  journal = {arXiv preprint arXiv:${base}},`,
    `  year    = {${year}},`,
    `  url     = {https://arxiv.org/abs/${base}}`,
    '}',
  ].join('\n');
}

interface PaperPaneProps {
  paper?: ArxivPaper;
  mode: PaneMode;
  onModeChange: (mode: PaneMode) => void;
  isRead: boolean;
  onToggleRead: () => void;
  copied: boolean;
  onCopyBibtex: () => void;
  notesInputRef: Ref<HTMLTextAreaElement>;
}

const titleComponents = { p: 'span' as const };

export default function PaperPane({ paper, mode, onModeChange, isRead, onToggleRead, copied, onCopyBibtex, notesInputRef }: PaperPaneProps) {
  if (!paper) {
    return <section className="flex flex-1 items-center justify-center text-sm text-muted-foreground">Loading paper…</section>;
  }

  const base = paper.shortId.replace(/v\d+$/, '');
  const version = paper.shortId.match(/v(\d+)$/)?.[1];
  const revised = paper.updated && paper.updated.slice(0, 10) !== paper.published.slice(0, 10);
  const color = categoryColor(paper.category);

  return (
    <section aria-label="Selected paper" className="flex min-w-0 flex-1 flex-col">
      <header className="shrink-0 border-b border-border bg-surface px-6 pt-4 pb-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular">
          <a
            href={`/?cat=${encodeURIComponent(paper.category)}`}
            className="rounded px-1.5 py-0.5 font-medium"
            style={{ color, background: `color-mix(in srgb, ${color} 12%, transparent)` }}
          >
            {CATEGORY_MAP[paper.category] ?? paper.category}
          </a>
          <span className="font-mono">{base}{version && <span className="text-muted-foreground/70">v{version}</span>}</span>
          <span>Submitted {formatDate(paper.published)}</span>
          {revised && <span>Revised {formatDate(paper.updated)}</span>}
        </div>

        <h1 className="mt-2 max-w-[62ch] font-serif text-[1.6rem] leading-tight font-semibold tracking-tight text-balance line-clamp-3">
          <MarkdownRenderer content={paper.title} components={titleComponents} />
        </h1>
        <p className="mt-1.5 text-sm text-foreground/80" title={paper.authors.join(', ')}>{formatAuthors(paper.authors, 8)}</p>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div role="tablist" aria-label="View" className="inline-flex rounded-md border border-input p-0.5 text-sm">
            {([['abstract', 'Abstract', 'a', BookOpen], ['pdf', 'PDF', 'p', FileText]] as const).map(([id, label, key, Icon]) => (
              <button
                key={id}
                role="tab"
                aria-selected={mode === id}
                onClick={() => onModeChange(id)}
                className={cn(
                  'flex items-center gap-1.5 rounded px-2.5 py-1 transition-colors',
                  mode === id ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden />
                {label}
                <span className={cn('font-mono text-[10px]', mode === id ? 'opacity-60' : 'opacity-50')}>{key}</span>
              </button>
            ))}
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-1 text-sm">
            <ActionLink href={pdfUrl(paper)} label="Open PDF" hint="o" />
            <ActionLink href={`https://arxiv.org/abs/${base}`} label="arXiv" />
            <button onClick={onCopyBibtex} className="flex items-center gap-1.5 rounded-md px-2.5 py-1 text-muted-foreground hover:bg-muted hover:text-foreground">
              {copied ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
              {copied ? 'Copied' : 'BibTeX'}
            </button>
            <button onClick={onToggleRead} className="flex items-center gap-1.5 rounded-md px-2.5 py-1 text-muted-foreground hover:bg-muted hover:text-foreground">
              {isRead ? <CircleCheck className="h-3.5 w-3.5" aria-hidden /> : <Circle className="h-3.5 w-3.5" aria-hidden />}
              {isRead ? 'Read' : 'Unread'}
            </button>
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <div className={cn('min-w-0 flex-1', mode === 'pdf' ? 'overflow-hidden bg-muted' : 'overflow-y-auto')}>
          {mode === 'pdf' ? (
            <iframe key={paper.shortId} src={`${pdfUrl(paper)}#view=FitH`} title={`PDF of ${paper.title}`} className="h-full w-full border-0" />
          ) : (
            <article className="mx-auto max-w-[70ch] px-8 py-8">
              <h2 className="text-xs font-semibold text-muted-foreground">Abstract</h2>
              <div className="mt-3 font-reading text-[17px] leading-[1.75] text-foreground/90 [&_p+p]:mt-4">
                <MarkdownRenderer content={paper.summary} />
              </div>

              <dl className="mt-10 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 border-t border-border pt-5 text-sm">
                <dt className="text-muted-foreground">Authors</dt>
                <dd>{paper.authors.join(', ')}</dd>
                <dt className="text-muted-foreground">Category</dt>
                <dd><span className="font-mono text-xs">{paper.category}</span> {CATEGORY_MAP[paper.category]}</dd>
                <dt className="text-muted-foreground">Read it</dt>
                <dd>Press <Kbd>p</Kbd> to open the PDF here, or <Kbd>o</Kbd> for a new tab.</dd>
              </dl>

              <div className="mt-10 rounded-lg border border-border bg-surface xl:hidden">
                <DeskNotes key={paper.shortId} paperId={paper.shortId} paperTitle={paper.title} />
              </div>
            </article>
          )}
        </div>

        <aside aria-label="Notes" className="hidden w-[340px] shrink-0 border-l border-border bg-surface xl:block">
          <DeskNotes key={paper.shortId} paperId={paper.shortId} paperTitle={paper.title} inputRef={notesInputRef} />
        </aside>
      </div>
    </section>
  );
}

function ActionLink({ href, label, hint }: { href: string; label: string; hint?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 rounded-md px-2.5 py-1 text-muted-foreground hover:bg-muted hover:text-foreground">
      <ExternalLink className="h-3.5 w-3.5" aria-hidden />
      {label}
      {hint && <span className="font-mono text-[10px] opacity-50">{hint}</span>}
    </a>
  );
}
