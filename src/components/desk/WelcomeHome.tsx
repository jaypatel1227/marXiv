import { useEffect, useMemo, useState } from 'react';
import type { ArxivPaper } from '@/lib/arxiv';
import { CATEGORY_MAP, FEATURED_CATEGORIES, categoryColor } from '@/lib/categories';
import { cn, dayLabel, formatAuthors } from '@/lib/utils';

const SAMPLE_QUERY = FEATURED_CATEGORIES.map((id) => 'cat:' + id).join(' OR ');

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
    fetch('/api/search.json?raw=1&max_results=18&q=' + encodeURIComponent(SAMPLE_QUERY), { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
      .then((data: { entries: ArxivPaper[] }) => setPapers(data.entries))
      .catch(() => { if (!ctl.signal.aborted) setFailed(true); });
    return () => ctl.abort();
  }, [attempt]);

  const days = useMemo(() => groupByDay(papers ?? []), [papers]);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[1180px] px-6 pt-16 pb-20">
        <section className="max-w-[720px]">
          <h1 className="text-[44px] leading-[1.05] font-medium tracking-[-0.03em]">Keep up with new research.</h1>
          <p className="text-[44px] leading-[1.05] font-medium tracking-[-0.03em] text-muted-foreground/60">Keep momentum on what you read.</p>
          <p className="mt-6 max-w-[600px] text-[15px] leading-relaxed text-muted-foreground">
            marXiv is a home for following arXiv: pick the areas, keywords and authors you care about, and their new papers arrive in one stream, newest first.
            Set aside the papers worth reading and pick up where you left off; your stream, notes and progress stay in this browser.
          </p>
          <div className="mt-7 flex items-center gap-2">
            <a href="/stream" className="rounded-full bg-foreground px-5 py-2.5 text-sm font-medium text-background">Build your stream</a>
            <a href="/discover" className="rounded-full px-5 py-2.5 text-sm ring-1 ring-border hover:bg-surface">Browse categories</a>
          </div>
        </section>

        <section className="mt-16">
          <div className="flex items-baseline justify-between gap-4 border-b border-border pb-3">
            <h2 className="text-sm font-medium">Latest on arXiv</h2>
            <p className="text-xs text-muted-foreground">New submissions in a few fields. Your stream replaces this with yours.</p>
          </div>

          {failed && (
            <p className="py-10 text-sm text-muted-foreground">
              arXiv didn't respond. <button type="button" onClick={() => setAttempt((n) => n + 1)} className="underline underline-offset-2 hover:text-foreground">Try again</button>
            </p>
          )}
          {!papers && !failed && (
            <div aria-hidden className="mt-5 grid grid-cols-3 gap-2">
              {Array.from({ length: 6 }, (_, i) => <div key={i} className="h-[118px] animate-pulse rounded-2xl bg-surface ring-1 ring-border" />)}
            </div>
          )}
          {days.map(([day, list]) => (
            <div key={day} className="mt-6">
              <h3 className="mb-2 text-xs text-muted-foreground">{day}</h3>
              <ul className="grid grid-cols-3 gap-2">
                {list.map((p) => (
                  <li key={p.shortId}>
                    <a href={'/discover?cat=' + encodeURIComponent(p.category) + '&p=' + encodeURIComponent(p.shortId)}
                      className="flex h-full flex-col rounded-2xl bg-surface p-4 ring-1 ring-border transition-shadow hover:shadow-[0_10px_30px_-18px_rgba(0,0,0,0.35)]">
                      <span className="flex items-center gap-2 text-[11px] text-muted-foreground">
                        <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: categoryColor(p.category) }} />
                        <span title={CATEGORY_MAP[p.category]}>{p.category}</span>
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
