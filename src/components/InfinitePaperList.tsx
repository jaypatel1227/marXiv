import { useState, useEffect, useRef } from 'react';
import type { ArxivPaper } from "@/lib/arxiv";
import PaperCard from "./PaperCard";

interface InfinitePaperListProps {
  initialPapers: ArxivPaper[];
  query: string;
  totalResults: number;
}

export default function InfinitePaperList({ initialPapers, query, totalResults }: InfinitePaperListProps) {
  const [papers, setPapers] = useState<ArxivPaper[]>(initialPapers);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [hasMore, setHasMore] = useState(initialPapers.length < totalResults);
  const [offset, setOffset] = useState(initialPapers.length);

  const observerTarget = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPapers(initialPapers);
    setHasMore(initialPapers.length < totalResults);
    setOffset(initialPapers.length);
  }, [initialPapers, query, totalResults]);

  useEffect(() => {
    const target = observerTarget.current;
    if (!target) return;
    const observer = new IntersectionObserver(
      entries => {
        if (entries[0].isIntersecting && hasMore && !loading && !failed) {
          loadMorePapers();
        }
      },
      { rootMargin: '400px' }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMore, loading, failed, offset, query]);

  const loadMorePapers = async () => {
    setLoading(true);
    setFailed(false);
    try {
      const res = await fetch(`/api/search.json?q=${encodeURIComponent(query)}&start=${offset}&max_results=10`);
      if (!res.ok) throw new Error("Failed to fetch");
      const data = await res.json();

      if (data.entries && data.entries.length > 0) {
        setPapers(prev => [...prev, ...data.entries]);
        setOffset(prev => prev + data.entries.length);
        if (offset + data.entries.length >= data.totalResults) {
          setHasMore(false);
        }
      } else {
        setHasMore(false);
      }
    } catch (error) {
      console.error(error);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  if (papers.length === 0) {
    return <p className="py-16 text-center text-muted-foreground">No papers found.</p>;
  }

  return (
    <div>
      <div>
        {papers.map((paper) => (
          <PaperCard key={paper.id} paper={paper} />
        ))}
      </div>

      <div ref={observerTarget} className="py-8 text-center text-sm text-muted-foreground" aria-live="polite">
        {loading && 'Loading more papers…'}
        {failed && (
          <button onClick={loadMorePapers} className="underline underline-offset-2 hover:text-foreground">
            Couldn't load more. Try again
          </button>
        )}
        {!hasMore && !loading && 'End of results'}
      </div>
    </div>
  );
}
