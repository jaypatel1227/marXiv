import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useStorage } from '@/hooks/use-storage';
import type { PaperCitation } from '@/lib/agent/citations';
import type { ArxivPaper } from '@/lib/arxiv';
import { cn } from '@/lib/utils';
import { agentField, agentPrimary, headerAction } from './AgentControls';
import type { AgentView } from './agent-ui';
import PaperAgentPanel from './PaperAgentPanel';
import StreamTriagePanel, { type StreamTriagePanelProps } from './StreamTriagePanel';

const empty: ArxivPaper[] = [];

export default function AgentWorkspace({ view, chatPaper, paperContext, readerMatchesChat, streamPapers, showStream, onClose, onCitation, ...actions }: {
  view: AgentView;
  chatPaper?: ArxivPaper;
  paperContext: string;
  readerMatchesChat: boolean;
  streamPapers?: readonly ArxivPaper[];
  showStream: boolean;
  onClose: () => void;
  onCitation: (citation: PaperCitation) => void;
} & Pick<StreamTriagePanelProps, 'onOpen' | 'onAsk' | 'onSave' | 'isSaved'>) {
  const surface = useRef<HTMLElement>(null);
  const { isLoading, apiCredentials, setApiCredentials } = useStorage();
  const connected = !isLoading && apiCredentials.some(credential => credential.provider === 'openrouter' && Boolean(credential.key.trim()));
  useEffect(() => {
    if (view) surface.current?.querySelector<HTMLElement>('h2:not([data-inactive])')?.focus({ preventScroll: true });
  }, [view, chatPaper?.shortId]);

  useEffect(() => {
    const viewport = window.visualViewport;
    const element = surface.current;
    if (!view || !viewport || !element) return;
    const update = () => {
      const unzoomed = viewport.scale === 1;
      element.style.setProperty('--agent-viewport-top', `${unzoomed ? viewport.offsetTop : 0}px`);
      element.style.setProperty('--agent-viewport-height', unzoomed ? `${viewport.height}px` : '100dvh');
    };
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    };
  }, [view]);

  const header = (kind: 'chat' | 'stream', actions?: ReactNode) => (
    <header className="relative z-20 shrink-0 border-b border-border px-4">
      <div className="flex min-h-12 items-center justify-between gap-1">
        <h2 id={kind + '-workspace-title'} data-inactive={view === kind ? undefined : true} tabIndex={-1} className="text-sm font-semibold tracking-tight">
          {kind === 'chat' ? 'Paper chat' : 'Stream review'}
        </h2>
        <div className="flex items-center">
          {actions}
          <button type="button" onClick={onClose} className={headerAction}>
            <span className="hidden lg:inline">Close</span>
            <span className="lg:hidden">{kind === 'chat' ? 'Back to paper' : 'Back to stream'}</span>
          </button>
        </div>
      </div>
      {kind === 'chat' && chatPaper && <div className="flex items-baseline gap-2 pb-3 text-xs">
        <p className="min-w-0 flex-1 truncate font-medium" title={chatPaper.title}>{chatPaper.title}</p>
        <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{chatPaper.shortId}</span>
      </div>}
    </header>
  );
  const setup = (kind: 'chat' | 'stream') => connected ? null : isLoading
    ? <p className="text-sm text-muted-foreground" role="status">Checking for an OpenRouter key…</p>
    : <ConnectOpenRouter key={kind} kind={kind} onSave={key => setApiCredentials([
      ...apiCredentials.filter(credential => credential.provider !== 'openrouter'), { provider: 'openrouter', key },
    ])} />;

  return (
    <section ref={surface} aria-labelledby={view ? view + '-workspace-title' : undefined} hidden={!view} data-agent-surface
      onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); onClose(); }
        if (event.key !== 'Tab' || window.matchMedia('(min-width: 1024px)').matches) return;
        const items = [...event.currentTarget.querySelectorAll<HTMLElement>('button, a[href], summary, input, select, textarea, [tabindex="0"]')]
          .filter(item => item.getClientRects().length && !item.matches(':disabled'));
        const first = items[0];
        const last = items.at(-1);
        if (event.shiftKey && (document.activeElement === first || document.activeElement?.matches('h2[tabindex="-1"]'))) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }}
      className={cn('min-h-0 min-w-0 flex-1 flex-col bg-surface font-sans max-lg:fixed max-lg:inset-x-0 max-lg:top-[var(--agent-viewport-top,0px)] max-lg:z-40 max-lg:h-[var(--agent-viewport-height,100dvh)] max-lg:overflow-hidden max-lg:overscroll-none max-lg:[padding:env(safe-area-inset-top)_env(safe-area-inset-right)_env(safe-area-inset-bottom)_env(safe-area-inset-left)]', view && 'flex')}>
      {chatPaper && <div className={cn('min-h-0 flex-1 flex-col', view === 'chat' ? 'flex' : 'hidden')}>
        <PaperAgentPanel key={chatPaper.shortId} paper={chatPaper} paperContext={paperContext} readerMatchesChat={readerMatchesChat} streamPapers={streamPapers ?? empty}
          connected={connected} setup={setup('chat')} header={actions => header('chat', actions)} onCitation={onCitation} />
      </div>}
      {showStream && streamPapers && <div className={cn('min-h-0 flex-1 flex-col', view === 'stream' ? 'flex' : 'hidden')}>
        <StreamTriagePanel papers={streamPapers} connected={connected} setup={setup('stream')} header={header('stream')} {...actions} />
      </div>}
    </section>
  );
}

function ConnectOpenRouter({ kind, onSave }: { kind: 'chat' | 'stream'; onSave: (key: string) => void }) {
  const [draft, setDraft] = useState('');
  return (
    <form className="space-y-3 rounded-xl border border-border bg-note p-4" onSubmit={event => {
      event.preventDefault();
      if (draft.trim()) { onSave(draft.trim()); setDraft(''); }
    }}>
      <h3 className="text-sm font-semibold">{kind === 'chat' ? 'Connect OpenRouter to chat' : 'Connect OpenRouter to review your stream'}</h3>
      <p className="text-xs leading-relaxed text-muted-foreground">Your key is saved on this device, and requests go directly to OpenRouter.</p>
      <label className="block space-y-1 text-xs font-medium">
        <span>OpenRouter API key</span>
        <input type="password" autoComplete="off" spellCheck={false} value={draft} onChange={event => setDraft(event.target.value)}
          placeholder="sk-or-v1-…" className={agentField} required />
      </label>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <a href="/settings#api-keys" className="text-xs font-medium text-brand hover:underline">Manage keys in Settings</a>
        <button type="submit" className={agentPrimary} disabled={!draft.trim()}>Save key</button>
      </div>
    </form>
  );
}
