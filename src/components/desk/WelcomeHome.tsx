import { useEffect, useMemo, useState } from 'react';
import type { ArxivPaper } from '@/lib/arxiv';
import { CATEGORY_MAP, FEATURED_CATEGORIES, categoryColor, categoryGroup, type CategoryGroup } from '@/lib/categories';
import { cn, dayLabel, formatAuthors } from '@/lib/utils';

const SAMPLE_CATEGORIES = [...FEATURED_CATEGORIES, 'math.PR', 'cond-mat.str-el', 'physics.optics', 'eess.SP', 'econ.EM', 'q-fin.ST'];
const SAMPLE_QUERY = SAMPLE_CATEGORIES.map((id) => 'cat:' + id).join(' OR ');
const SAMPLE_SIZE = 24;

const FIELD_NAME: Record<CategoryGroup, string> = {
  cs: 'Computer science', math: 'Mathematics', physics: 'Physics', qbio: 'Biology',
  qfin: 'Finance', stat: 'Statistics', eess: 'Engineering', econ: 'Economics',
};

// Counts come from the one sample fetch; no extra arXiv requests per field.
function fieldMix(papers: ArxivPaper[]): [CategoryGroup, number][] {
  const counts = new Map<CategoryGroup, number>();
  for (const p of papers) counts.set(categoryGroup(p.category), (counts.get(categoryGroup(p.category)) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
}

function groupByDay(papers: ArxivPaper[]): [string, ArxivPaper[]][] {
  const groups = new Map<string, ArxivPaper[]>();
  for (const p of papers) {
    const label = dayLabel(p.published);
    groups.set(label, [...(groups.get(label) ?? []), p]);
  }
  return [...groups];
}

export default function WelcomeHome() {
  const [papers, setPapers] = useState<ArxivPaper[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const ctl = new AbortController();
    setFailed(false);
    fetch('/api/search.json?raw=1&max_results=' + SAMPLE_SIZE + '&q=' + encodeURIComponent(SAMPLE_QUERY), { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
      .then((data: { entries: ArxivPaper[] }) => setPapers(data.entries))
      .catch(() => { if (!ctl.signal.aborted) setFailed(true); });
    return () => ctl.abort();
  }, [attempt]);

  const days = useMemo(() => groupByDay(papers ?? []), [papers]);
  const mix = useMemo(() => fieldMix(papers ?? []), [papers]);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[1180px] px-5 pt-10 pb-16 sm:px-6 sm:pt-16 sm:pb-20">
        <section className="max-w-[720px]">
          <h1 className="text-[34px] leading-[1.05] sm:text-[44px] font-medium tracking-[-0.03em]">Keep up with new research.</h1>
          <p className="text-[34px] leading-[1.05] sm:text-[44px] font-medium tracking-[-0.03em] text-muted-foreground/60">Keep momentum on what you read.</p>
          <p className="mt-6 max-w-[600px] text-[15px] leading-relaxed text-muted-foreground">
            marXiv is a home for following arXiv: pick the areas, keywords and authors you care about, and their new papers arrive in one stream, newest first.
            Set aside the papers worth reading and pick up where you left off; your stream, notes and progress stay in this browser.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-2">
            <a href="/stream" className="rounded-full bg-brand px-5 py-2.5 text-sm font-medium text-brand-foreground">Build your stream</a>
            <a href="/discover" className="rounded-full px-5 py-2.5 text-sm ring-1 ring-border hover:bg-surface">Browse categories</a>
          </div>
        </section>

        <section className="mt-12 sm:mt-16">
          <div className="flex flex-col gap-1 border-b border-border pb-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
            <h2 className="text-sm font-medium">Latest on arXiv</h2>
            <p className="text-xs text-muted-foreground">New submissions in a few fields. Your stream replaces this with yours.</p>
          </div>

          {mix.length > 0 && (
            <div className="mt-5">
              <div aria-hidden className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
                {mix.map(([g, n]) => <span key={g} style={{ flexGrow: n, background: 'var(--cat-' + g + ')' }} />)}
              </div>
              <ul aria-label={'Field mix of the latest ' + (papers?.length ?? 0) + ' papers'} className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
                {mix.map(([g, n]) => (
                  <li key={g} className="flex items-center gap-1.5">
                    <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: 'var(--cat-' + g + ')' }} />
                    {FIELD_NAME[g]} <span className="text-muted-foreground tabular">{n}</span>
                  </li>
                ))}
                <li className="text-muted-foreground">of the latest {papers?.length}</li>
              </ul>
            </div>
          )}
          {failed && (
            <p className="py-10 text-sm text-muted-foreground">
              arXiv didn't respond. <button type="button" onClick={() => setAttempt((n) => n + 1)} className="underline underline-offset-2 hover:text-foreground">Try again</button>
            </p>
          )}
          {!papers && !failed && (
            <div aria-hidden className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }, (_, i) => <div key={i} className="h-[118px] animate-pulse rounded-2xl bg-surface ring-1 ring-border" />)}
            </div>
          )}
          {days.map(([day, list]) => (
            <div key={day} className="mt-6">
              <h3 className="mb-2 text-xs text-muted-foreground">{day}</h3>
              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {list.map((p) => (
                  <li key={p.shortId}>
                    <a href={'/discover?cat=' + encodeURIComponent(p.category) + '&p=' + encodeURIComponent(p.shortId)}
                      className="flex h-full flex-col rounded-2xl p-4 ring-1 ring-border transition-shadow hover:shadow-[0_10px_30px_-18px_rgba(0,0,0,0.35)]"
                      style={{ background: 'color-mix(in srgb, ' + categoryColor(p.category) + ' 7%, var(--surface))', borderTop: '3px solid ' + categoryColor(p.category) }}>
                      <span className="flex items-center gap-2 text-[11px] text-muted-foreground">
                        <span title={CATEGORY_MAP[p.category]} className="font-medium" style={{ color: categoryColor(p.category) }}>{p.category}</span>
                        <span className="font-mono">{p.shortId}</span>
                      </span>
                      <span className="mt-2 line-clamp-2 text-[15px] leading-snug font-medium">{p.title}</span>
                      <span className={cn('mt-auto truncate pt-2 text-xs text-muted-foreground')}>{formatAuthors(p.authors, 2)}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
