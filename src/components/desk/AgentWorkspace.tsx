import { useEffect, useRef } from 'react';
import { useStorage } from '@/hooks/use-storage';
import type { PaperCitation } from '@/lib/agent/citations';
import type { ArxivPaper } from '@/lib/arxiv';
import { cn } from '@/lib/utils';
import { agentSecondary } from './AgentControls';
import type { AgentView } from './agent-ui';
import PaperAgentPanel from './PaperAgentPanel';
import StreamTriagePanel, { type StreamTriagePanelProps } from './StreamTriagePanel';

const empty: ArxivPaper[] = [];

export default function AgentWorkspace({ view, chatPaper, streamPapers, showStream, onClose, onCitation, ...actions }: {
  view: AgentView;
  chatPaper?: ArxivPaper;
  streamPapers?: readonly ArxivPaper[];
  showStream: boolean;
  onClose: () => void;
  onCitation: (citation: PaperCitation) => void;
} & Pick<StreamTriagePanelProps, 'onOpen' | 'onAsk' | 'onSave' | 'isSaved'>) {
  const heading = useRef<HTMLHeadingElement>(null);
  const { isLoading, apiCredentials } = useStorage();
  const connection = { isLoading, hasKey: apiCredentials.some(credential => credential.provider === 'openrouter' && Boolean(credential.key.trim())) };
  useEffect(() => {
    if (view) heading.current?.focus();
  }, [view, chatPaper?.shortId]);

  return (
    <section aria-labelledby="agent-workspace-title" hidden={!view} data-agent-surface
      onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); onClose(); }
        if (event.key !== 'Tab' || window.matchMedia('(min-width: 1024px)').matches) return;
        const items = [...event.currentTarget.querySelectorAll<HTMLElement>('button, a[href], summary, input, select, textarea')]
          .filter(item => item.getClientRects().length && !item.matches(':disabled'));
        const first = items[0];
        const last = items.at(-1);
        if (event.shiftKey && (document.activeElement === first || document.activeElement === heading.current)) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }}
      className={cn('min-h-0 min-w-0 flex-1 flex-col bg-surface font-sans max-lg:fixed max-lg:inset-0 max-lg:z-40', view && 'flex')}>
      <header className="flex shrink-0 items-start justify-between gap-2 border-b border-border px-4 py-3">
        <div className="min-w-0">
          <h2 id="agent-workspace-title" ref={heading} tabIndex={-1} className="text-lg leading-tight font-medium tracking-[-0.02em]">
            {view === 'chat' ? 'Paper chat' : 'Stream review'}
          </h2>
          {view === 'chat' && chatPaper && (
            <p className="mt-1 truncate text-xs text-muted-foreground" title={chatPaper.title}>{chatPaper.title}</p>
          )}
        </div>
        <button type="button" onClick={onClose} className={agentSecondary + ' shrink-0'}>
          <span className="hidden lg:inline">Close</span>
          <span className="lg:hidden">{view === 'chat' ? 'Back to paper' : 'Back to stream'}</span>
        </button>
      </header>
      {chatPaper && <div className={cn('min-h-0 flex-1 flex-col', view === 'chat' ? 'flex' : 'hidden')}>
        <PaperAgentPanel key={chatPaper.shortId} paper={chatPaper} streamPapers={streamPapers ?? empty} connection={connection} onCitation={onCitation} />
      </div>}
      {showStream && streamPapers && <div className={cn('min-h-0 flex-1 flex-col', view === 'stream' ? 'flex' : 'hidden')}>
        <StreamTriagePanel papers={streamPapers} connection={connection} {...actions} />
      </div>}
    </section>
  );
}
