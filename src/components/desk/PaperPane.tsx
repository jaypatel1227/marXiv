import { type ReactNode, type Ref } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import type { ArxivPaper, PaperHtml, PaperSection } from '@/lib/arxiv';
import type { ShelfEntry, ShelfStatus } from '@/lib/storage';
import { CATEGORY_MAP, categoryColor } from '@/lib/categories';
import { cn, formatAuthors, formatDate } from '@/lib/utils';
import MarkdownRenderer from '../MarkdownRenderer';
import DeskNotes from './DeskNotes';
import ReadingLog from './ReadingLog';

export type PaneMode = 'overview' | 'paper' | 'pdf';

export function pdfUrl(paper: ArxivPaper): string {
  return `https://arxiv.org/pdf/${paper.shortId}`;
}

export function bibtex(paper: ArxivPaper): string {
  const base = paper.shortId.replace(/v\d+$/, '');
  const year = paper.published.slice(0, 4);
  const firstAuthor = (paper.authors[0] ?? 'anon').split(' ').pop()?.toLowerCase().replace(/[^a-z]/g, '') || 'anon';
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
  anchor?: string;
  onOpenAnchor: (anchor: string) => void;
  html: PaperHtml | null;
  htmlLoading: boolean;
  entry?: ShelfEntry;
  onStatus: (status: ShelfStatus | undefined) => void;
  onToggleSection: (section: PaperSection) => void;
  copied: boolean;
  onCopyBibtex: () => void;
  notesInputRef: Ref<HTMLTextAreaElement>;
  agentOpen: boolean;
  chatOpen: boolean;
  resumeChat: boolean;
  onResumeReview?: () => void;
  agentWorkspace: ReactNode;
  onAsk: (trigger: HTMLButtonElement) => void;
}

const titleComponents = { p: 'span' as const };

const MODES: [PaneMode, string, string][] = [['overview', 'Overview', 'a'], ['paper', 'Full text', 'h'], ['pdf', 'PDF', 'p']];

export default function PaperPane(props: PaperPaneProps) {
  const { paper, mode, onModeChange, anchor, onOpenAnchor, html, htmlLoading, entry, onStatus, onToggleSection, copied, onCopyBibtex, notesInputRef, agentOpen, chatOpen, resumeChat, onResumeReview, agentWorkspace, onAsk } = props;
  if (!paper) {
    return <section className="flex min-h-0 flex-1 justify-end"><div className="flex w-full flex-col lg:w-[340px] xl:w-[380px] 2xl:w-[400px]">{agentWorkspace}</div></section>;
  }

  const base = paper.shortId.replace(/v\d+$/, '');
  const version = paper.shortId.match(/v(\d+)$/)?.[1];
  const revised = paper.updated && paper.updated.slice(0, 10) !== paper.published.slice(0, 10);
  const color = categoryColor(paper.category);
  const paperView = mode === 'paper' && html ? html : null;

  return (
    <section aria-label="Selected paper" className="m-3 flex min-w-0 flex-1 flex-col overflow-hidden rounded-3xl bg-surface ring-1 ring-border lg:ml-0">
      <header className={cn('shrink-0 border-b border-border px-4 pt-4 pb-3 sm:px-6', agentOpen && 'max-lg:invisible')}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular">
          <a href={`/discover?cat=${encodeURIComponent(paper.category)}`} className="flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-0.5 font-medium text-foreground">
            <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: color }} />
            {CATEGORY_MAP[paper.category] ?? paper.category}
          </a>
          <span className="font-mono">{base}{version && <span className="opacity-60">v{version}</span>}</span>
          <span>Submitted {formatDate(paper.published)}</span>
          {revised && <span>Revised {formatDate(paper.updated)}</span>}
          {html && <span>{html.sections.length} sections · {html.figures.length} figures</span>}
        </div>

        <h1 id="desk-selected-paper" tabIndex={-1} className="mt-2.5 max-w-[56ch] text-[24px] leading-[1.12] sm:text-[30px] font-normal tracking-[-0.025em] text-balance line-clamp-3">
          <MarkdownRenderer content={paper.title} components={titleComponents} />
        </h1>
        <p className="mt-1.5 text-sm text-foreground/80" title={paper.authors.join(', ')}>{formatAuthors(paper.authors, 8)}</p>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div role="tablist" aria-label="View" className="inline-flex rounded-full bg-muted p-1 text-sm">
            {MODES.map(([id, label, key]) => {
              const disabled = id === 'paper' && !html;
              return (
                <button
                  key={id}
                  role="tab"
                  aria-selected={mode === id}
                  disabled={disabled}
                  title={disabled ? (htmlLoading ? 'Checking arXiv for an HTML version…' : 'arXiv has no HTML version of this paper') : undefined}
                  onClick={() => onModeChange(id)}
                  className={cn('rounded-full px-3 py-1 transition-colors disabled:opacity-40', mode === id ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}
                >
                  {label} <span className="font-mono text-[10px] opacity-50">{key}</span>
                </button>
              );
            })}
          </div>

          <button type="button" aria-expanded={chatOpen} onClick={event => onAsk(event.currentTarget)}
            className={cn('rounded-full border px-3 py-1 text-sm font-medium transition-colors', chatOpen
              ? 'border-brand bg-brand text-brand-foreground'
              : 'border-brand/25 bg-brand/5 text-brand hover:bg-brand/10', resumeChat && 'max-lg:hidden')}>
            {resumeChat ? 'Back to chat' : 'Ask about paper'}
          </button>
          {onResumeReview && <button type="button" onClick={onResumeReview}
            className="rounded-full border border-border px-3 py-1 text-sm font-medium text-muted-foreground hover:text-foreground lg:hidden">
            Back to review
          </button>}

          <div className="ml-auto flex flex-wrap items-center gap-1 text-sm">
            <ActionLink href={pdfUrl(paper)} label="Open PDF" hint="o" />
            <ActionLink href={`https://arxiv.org/abs/${base}`} label="arXiv" />
            <button onClick={onCopyBibtex} className="flex items-center gap-1.5 rounded-full px-3 py-1 text-muted-foreground ring-1 ring-border hover:text-foreground">
              {copied ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
              {copied ? 'Copied' : 'BibTeX'} <span className="font-mono text-[10px] opacity-50">b</span>
            </button>
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        <div className={cn('min-w-0 shrink-0 lg:flex-1 lg:shrink', agentOpen && 'max-lg:invisible', mode === 'overview' ? 'overflow-y-auto bg-background/40' : 'overflow-hidden bg-muted max-lg:h-[75svh]')}>
          {mode === 'pdf' && (
            <iframe key={paper.shortId} src={`${pdfUrl(paper)}#view=FitH`} title={`PDF of ${paper.title}`} className="h-full w-full border-0" />
          )}
          {paperView && (
            <iframe key={paper.shortId} src={anchor ? `${paperView.url}#${anchor}` : paperView.url} title={`Full text of ${paper.title}`} className="h-full w-full border-0 bg-white" />
          )}
          {(mode === 'overview' || (mode === 'paper' && !html)) && (
            <article className="mx-auto max-w-[72ch] px-8 py-8">
              <h2 className="text-sm font-medium text-muted-foreground">Abstract</h2>
              <div className="mt-3 font-reading text-[17px] leading-[1.75] text-foreground/90 [&_p+p]:mt-4">
                <MarkdownRenderer content={paper.summary} />
              </div>

              {html && html.figures.length > 0 && (
                <section className="mt-10">
                  <div className="flex items-baseline justify-between">
                    <h2 className="text-sm font-medium text-muted-foreground">Figures</h2>
                    <span className="text-xs text-muted-foreground">from the arXiv HTML</span>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    {html.figures.slice(0, 6).map((figure) => (
                      <button key={figure.id} onClick={() => onOpenAnchor(figure.id)} className="group overflow-hidden rounded-2xl bg-surface text-left ring-1 ring-border transition hover:ring-foreground/30">
                        <div className="flex h-40 items-center justify-center bg-white p-2">
                          <img src={figure.src} alt={figure.caption || figure.label} loading="lazy" className="max-h-full max-w-full object-contain grayscale transition duration-300 group-hover:grayscale-0 group-focus-visible:grayscale-0" />
                        </div>
                        <p className="line-clamp-2 border-t border-border px-3 py-2 text-xs text-muted-foreground">
                          <span className="font-semibold text-foreground">{figure.label}.</span> {figure.caption}
                        </p>
                      </button>
                    ))}
                  </div>
                  {html.figures.length > 6 && (
                    <button onClick={() => onModeChange('paper')} className="mt-3 text-xs font-medium underline-offset-2 hover:underline">
                      {html.figures.length - 6} more in the full text
                    </button>
                  )}
                </section>
              )}

              <dl className="mt-10 text-sm">
                {([
                  ['arXiv ID', <span className="font-mono">{base}{version && `v${version}`}</span>],
                  ['Submitted', formatDate(paper.published)],
                  ['Updated', revised ? `${formatDate(paper.updated)} · v${version}` : 'No revisions'],
                  ['Category', <><span className="font-mono text-xs">{paper.category}</span> {CATEGORY_MAP[paper.category]}</>],
                  ['Length', html ? `${html.sections.length} sections · ${html.figures.length} figures · ${html.tableCount} tables` : htmlLoading ? 'Checking arXiv HTML…' : 'No HTML version'],
                  ['Authors', paper.authors.join(', ')],
                ] as const).map(([label, value]) => (
                  <div key={label} className="grid grid-cols-[120px_1fr] gap-4 border-t border-border py-3 last:border-b">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </article>
          )}
        </div>

        <aside aria-label="Paper workspace" className="flex w-full shrink-0 flex-col border-t border-border lg:w-[340px] lg:border-t-0 lg:border-l xl:w-[380px] 2xl:w-[400px]">
          <div className={cn('min-h-0 lg:overflow-y-auto', agentOpen && 'hidden')}>
          <ReadingLog
            paper={paper}
            html={html}
            htmlLoading={htmlLoading}
            entry={entry}
            onStatus={onStatus}
            onToggleSection={onToggleSection}
            onOpenSection={(section) => onOpenAnchor(section.id)}
          />
          <div className="mx-4 mt-4 border-t border-border" />
          <DeskNotes key={paper.shortId} paperId={paper.shortId} paperTitle={paper.title} inputRef={notesInputRef} />
          </div>
          {agentWorkspace}
        </aside>
      </div>
    </section>
  );
}

function ActionLink({ href, label, hint }: { href: string; label: string; hint?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 rounded-full px-3 py-1 text-muted-foreground ring-1 ring-border hover:text-foreground">
      <ExternalLink className="h-3.5 w-3.5" aria-hidden />
      {label}
      {hint && <span className="font-mono text-[10px] opacity-50">{hint}</span>}
    </a>
  );
}
