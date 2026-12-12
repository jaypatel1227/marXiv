import { useEffect, useState } from 'react';
import MarkdownRenderer from '../MarkdownRenderer';
import type { PaperCitation } from '@/lib/agent/citations';
import { cn } from '@/lib/utils';
import { citationSegments } from './agent-ui';

type Node = { type: string; children?: Node[]; value?: string; url?: string; data?: { hName: string; hProperties: { className: string } } };
const sourceChip = 'max-w-full rounded-full border border-brand/25 bg-note px-2 py-0.5 text-left text-xs leading-tight font-medium text-brand hover:border-brand';

export default function CitedAnswer({ text, citations, onCitation }: {
  text: string; citations: readonly PaperCitation[]; onCitation: (citation: PaperCitation) => void;
}) {
  const [active, setActive] = useState('');
  useEffect(() => {
    if (!active) return;
    const timeout = window.setTimeout(() => setActive(''), 2400);
    return () => window.clearTimeout(timeout);
  }, [active]);
  const jump = (citation: PaperCitation) => { setActive(citation.refId); onCitation(citation); };
  const targets = new Map(citations.map((citation, index) => ['#marxiv-source-' + index, citation]));
  const urls = new Map([...targets].map(([url, citation]) => [citation.refId, url]));
  const citationLink = (citation: PaperCitation): Node =>
    ({ type: 'link', url: urls.get(citation.refId), children: [{ type: 'text', value: citation.sectionHeading }] });
  const transform = () => (tree: Node) => {
    const inline = new Set<string>();
    const walk = (node: Node) => {
      if (node.type === 'link' || node.type === 'definition') { node.url = ''; return; }
      if (node.type === 'linkReference' || !node.children) return;
      node.children = node.children.flatMap<Node>(child => {
        if (child.type !== 'text') { walk(child); return [child]; }
        return citationSegments(child.value ?? '', citations).map(segment => {
          if (typeof segment === 'string') return { type: 'text', value: segment };
          inline.add(segment.refId);
          return citationLink(segment);
        });
      });
    };
    walk(tree);
    const unplaced = citations.filter(citation => !inline.has(citation.refId));
    if (unplaced.length) tree.children?.push({
      type: 'paragraph',
      data: { hName: 'div', hProperties: { className: 'mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-2.5 text-xs text-muted-foreground' } },
      children: [{ type: 'text', value: 'Sources cited' }, ...unplaced.map(citationLink)],
    });
  };
  return (
    <div className="break-words text-sm leading-relaxed [&_blockquote]:border-l [&_blockquote]:pl-3 [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_p+p]:mt-3 [&_pre]:overflow-auto [&_ul]:list-disc [&_ul]:pl-5">
      <MarkdownRenderer content={text} remarkPlugins={[transform]} components={{
        img: () => null,
        a: ({ href, children }) => {
          const citation = href && targets.get(href);
          return citation ? (
            <button type="button" onClick={() => jump(citation)} title={[citation.sectionHeading, citation.paperTitle, citation.excerpt].filter(Boolean).join(' — ')}
              className={cn(sourceChip, 'inline align-baseline', active === citation.refId && 'ring-1 ring-brand')}>
              {children}
            </button>
          ) : <>{children}</>;
        },
      }} />
    </div>
  );
}
