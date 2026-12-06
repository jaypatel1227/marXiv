import MarkdownRenderer from '../MarkdownRenderer';
import type { PaperCitation } from '@/lib/agent/citations';
import { citationSegments } from './agent-ui';

type Node = { type: string; children?: Node[]; value?: string; url?: string };

export default function CitedAnswer({ text, citations, onCitation }: {
  text: string; citations: readonly PaperCitation[]; onCitation: (citation: PaperCitation) => void;
}) {
  const targets = new Map(citations.map((citation, index) => ['#marxiv-source-' + index, citation]));
  const urls = new Map([...targets].map(([url, citation]) => [citation.refId, url]));
  const transform = () => (tree: Node) => {
    const walk = (node: Node) => {
      if (node.type === 'link' || node.type === 'definition') { node.url = ''; return; }
      if (node.type === 'linkReference' || !node.children) return;
      node.children = node.children.flatMap<Node>(child => {
        if (child.type !== 'text') { walk(child); return [child]; }
        return citationSegments(child.value ?? '', citations).map(segment => typeof segment === 'string'
          ? { type: 'text', value: segment }
          : { type: 'link', url: urls.get(segment.refId), children: [{ type: 'text', value: segment.sectionHeading }] });
      });
    };
    walk(tree);
  };
  return (
    <>
      <div className="break-words font-reading text-[15px] leading-relaxed [&_blockquote]:border-l [&_blockquote]:pl-3 [&_h1]:font-medium [&_h2]:font-medium [&_h3]:font-medium [&_ol]:list-decimal [&_ol]:pl-5 [&_p+p]:mt-2 [&_pre]:overflow-auto [&_ul]:list-disc [&_ul]:pl-5">
        <MarkdownRenderer content={text} remarkPlugins={[transform]} components={{
          img: () => null,
          a: ({ href, children }) => {
            const citation = href && targets.get(href);
            return citation ? (
              <button type="button" onClick={() => onCitation(citation)} title={citation.paperTitle + ' · ' + citation.anchorId}
                className="mx-0.5 inline max-w-full rounded-full border border-brand/30 bg-note px-2 py-0.5 text-left align-baseline font-sans text-[11px] leading-tight font-medium text-brand hover:underline">
                {children}
              </button>
            ) : <>{children}</>;
          },
        }} />
      </div>
      {citations.length > 0 && (
        <details className="mt-3 border-t border-border pt-2">
          <summary className="cursor-pointer text-xs font-medium text-muted-foreground">Sources cited · {citations.length}</summary>
          <ul className="mt-2 space-y-2">
            {citations.map(citation => <li key={citation.refId} className="text-xs">
              <button type="button" onClick={() => onCitation(citation)} className="text-left font-medium text-brand underline underline-offset-2">{citation.sectionHeading}</button>
              <p className="mt-0.5 text-muted-foreground">{citation.paperTitle}</p>
              <p className="mt-1 leading-relaxed">{citation.excerpt}</p>
            </li>)}
          </ul>
        </details>
      )}
    </>
  );
}
