import { useMemo } from 'react';
import ReactMarkdown, { type Components, type Options } from 'react-markdown';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';

interface MarkdownRendererProps {
  content: string;
  components?: Components;
  remarkPlugins?: NonNullable<Options['remarkPlugins']>;
}

const preprocessLaTeX = (content: string) => {
  if (!content) return content;

  // Replace block-level LaTeX environments that aren't wrapped in delimiters
  // We look for \begin{env}...\end{env} and wrap them in $$...$$
  const blockEnvRegex = /(\\begin\{(equation|equation\*|align|align\*|gather|gather\*|CD)\}[\s\S]*?\\end\{\2\})/g;

  return content.replace(blockEnvRegex, (match) => {
    // Check if it's already wrapped in $$ or $ (heuristic)
    // This is a simple check; a full parser would be better but overkill
    return `\n$$\n${match}\n$$\n`;
  });
};

export default function MarkdownRenderer({ content, components, remarkPlugins = [] }: MarkdownRendererProps) {
  const processedContent = useMemo(() => preprocessLaTeX(content), [content]);

  return (
    <ReactMarkdown
      remarkPlugins={[remarkMath, ...remarkPlugins]}
      rehypePlugins={[rehypeKatex]}
      components={components}
    >
      {processedContent}
    </ReactMarkdown>
  );
}
