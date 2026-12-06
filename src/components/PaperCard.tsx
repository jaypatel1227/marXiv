import type { ArxivPaper } from "@/lib/arxiv";
import { CATEGORY_MAP } from "@/lib/categories";
import { formatAuthors, formatDate } from "@/lib/utils";
import MarkdownRenderer from "./MarkdownRenderer";

interface PaperCardProps {
  paper: ArxivPaper;
}

export default function PaperCard({ paper }: PaperCardProps) {
  const href = `/paper/${paper.shortId}`;

  return (
    <article className="py-6 border-b border-border last:border-b-0">
      <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground tabular">
        <a
          href={`/discover?cat=${encodeURIComponent(paper.category)}`}
          className="font-medium text-accent hover:underline underline-offset-2"
          title={CATEGORY_MAP[paper.category]}
        >
          {paper.category}
        </a>
        <span aria-hidden="true">·</span>
        <span>{paper.shortId}</span>
        <span aria-hidden="true">·</span>
        <time dateTime={paper.published}>{formatDate(paper.published)}</time>
      </div>

      <h2 className="mt-1.5 font-serif text-xl leading-snug font-semibold text-balance">
        <a href={href} className="hover:underline decoration-1 underline-offset-4">
          <MarkdownRenderer content={paper.title} components={{ p: 'span' }} />
        </a>
      </h2>

      <p className="mt-1 text-sm text-muted-foreground" title={paper.authors.join(", ")}>
        {formatAuthors(paper.authors)}
      </p>

      <div className="mt-3 font-reading text-[15px] leading-relaxed text-foreground/80 line-clamp-3">
        <MarkdownRenderer content={paper.summary} components={{ p: 'span' }} />
      </div>

      <div className="mt-3 flex gap-4 text-sm">
        <a href={href} className="font-medium hover:underline underline-offset-2">Abstract & notes</a>
        {paper.pdfLink && (
          <a href={paper.pdfLink} target="_blank" rel="noopener noreferrer" className="text-muted-foreground hover:text-foreground hover:underline underline-offset-2">
            PDF
          </a>
        )}
      </div>
    </article>
  );
}
