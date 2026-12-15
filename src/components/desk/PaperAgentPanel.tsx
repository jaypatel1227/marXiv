import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { IndexedDBAgentSessionStore, PaperAgentSession, classifyAgentError, type AgentSessionSnapshot, type AgentTurnEvent, type PaperCitation } from '@/lib/agent';
import { AGENT_PRESETS } from '@/lib/agent/grants';
import type { ArxivPaper } from '@/lib/arxiv';
import { agentActivity, chatAge, citationSegments, isNearTranscriptEnd } from './agent-ui';
import AgentControls, { agentField, agentPrimary, agentSecondary, headerAction, useAgentControls } from './AgentControls';
import AgentPopover from './AgentPopover';
import CitedAnswer from './CitedAnswer';

const paperGrants = AGENT_PRESETS['paper-chat'];
const store = new IndexedDBAgentSessionStore();
const starters = [
  'Summarize key findings',
  'Walk through the methodology',
  'Explain limitations & assumptions',
];

export default function PaperAgentPanel({ paper, paperContext, readerMatchesChat, streamPapers, connected, setup, header, onCitation }: {
  paper: ArxivPaper;
  paperContext: string;
  readerMatchesChat: boolean;
  streamPapers: readonly ArxivPaper[];
  connected: boolean;
  setup: ReactNode;
  header: (actions: ReactNode) => ReactNode;
  onCitation: (citation: PaperCitation) => void;
}) {
  const settings = useAgentControls(paperGrants);
  const [sessions, setSessions] = useState<AgentSessionSnapshot[]>([]);
  const [snapshot, setSnapshot] = useState<AgentSessionSnapshot>();
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [question, setQuestion] = useState('');
  const [partial, setPartial] = useState('');
  const [activity, setActivity] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [storageError, setStorageError] = useState('');
  const [deleting, setDeleting] = useState<string>();
  const active = useRef<{ session: PaperAgentSession; modelId: string } | null>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const follow = useRef(false);

  useLayoutEffect(() => {
    const transcript = scroll.current;
    if (follow.current && transcript?.clientHeight) transcript.scrollTop = transcript.scrollHeight;
  }, [snapshot, question, partial, busy, activity]);

  useEffect(() => {
    let current = true;
    store.list(paper.shortId).then(saved => {
      if (current) { setSessions(saved); setSnapshot(saved[0]); }
    }).catch(() => {
      if (current) setStorageError('Saved chats couldn’t be loaded on this device.');
    }).finally(() => {
      if (current) setLoading(false);
    });
    return () => { current = false; active.current?.session.abort(); };
  }, [paper.shortId]);

  const select = (chat?: AgentSessionSnapshot) => {
    active.current = null;
    follow.current = false;
    if (scroll.current) scroll.current.scrollTop = 0;
    setSnapshot(chat);
    setDraft('');
    setError('');
    setDeleting(undefined);
  };

  const remove = async (id: string) => {
    setLoading(true);
    try {
      await store.delete(id);
      const remaining = sessions.filter(chat => chat.id !== id);
      setSessions(remaining);
      if (snapshot?.id === id) select(remaining[0]);
    } catch {
      setStorageError('This chat couldn’t be deleted.');
    } finally {
      setLoading(false);
      setDeleting(undefined);
    }
  };

  const canSend = !loading && !busy && connected && Boolean(settings.modelId);
  const send = async (prompt: string) => {
    if (!canSend || !prompt.trim()) return;
    if (!active.current || active.current.modelId !== settings.modelId) {
      const options = { modelId: settings.modelId, grants: settings.grants };
      active.current = {
        session: snapshot ? PaperAgentSession.fromSnapshot(snapshot, options) : new PaperAgentSession({ ...options, papers: [paper] }),
        modelId: settings.modelId,
      };
    }
    const { session } = active.current;
    follow.current = true;
    session.setGrants(settings.grants);
    session.setStreamPapers(streamPapers);
    setDraft('');
    setQuestion(prompt);
    setPartial('');
    setActivity('Waiting for a response…');
    setError('');
    setBusy(true);
    try {
      const options = { onEvent: (event: AgentTurnEvent) => {
        if (event.type === 'tool_call') { setActivity(agentActivity(event.toolName, event.input)); setPartial(''); }
        if (event.type === 'tool_result') setActivity('Waiting for a response…');
        if (event.type === 'text_delta') { setPartial(value => value + event.text); setActivity('Writing response…'); }
      } };
      await session.ask(prompt, options);
      const updated = session.toSnapshot();
      setSnapshot(updated);
      setSessions(previous => [updated, ...previous.filter(chat => chat.id !== updated.id)]);
      try {
        await store.save(updated);
        setStorageError('');
      } catch {
        setStorageError('This chat is visible here but couldn’t be saved on this device.');
      }
    } catch (cause) {
      const failure = classifyAgentError(cause);
      setDraft(prompt);
      if (failure.code !== 'aborted') setError(failure.message);
    } finally {
      setQuestion('');
      setPartial('');
      setBusy(false);
    }
  };
  const submit = (event: FormEvent) => { event.preventDefault(); void send(draft); };

  return (
    <>
      {header(<>
        {(connected || snapshot) && <button type="button" aria-label="New chat" className={headerAction} disabled={busy || loading}
          onClick={() => { select(); composer.current?.focus(); }}>+ New</button>}
        {sessions.length > 0 && <AgentPopover name="Chat history" label={`History (${sessions.length})`} className={headerAction}>
          {close => <>
            <h3 className="mb-2 text-sm font-semibold">Chat history</h3>
            <ul className="divide-y divide-border">
              {sessions.map(chat => <li key={chat.id} className="flex items-center gap-2 py-2">
                {deleting === chat.id ? <>
                  <span className="mr-auto text-xs">Delete this chat?</span>
                  <button type="button" className={headerAction} disabled={loading} onClick={() => void remove(chat.id)}>Delete</button>
                  <button type="button" className={headerAction} onClick={() => setDeleting(undefined)}>Cancel</button>
                </> : <>
                  <button type="button" aria-current={snapshot?.id === chat.id ? 'true' : undefined}
                    className="min-w-0 flex-1 text-left text-sm leading-tight hover:text-brand aria-current:text-brand" disabled={busy || loading}
                    onClick={() => { select(chat); close(); }}>
                    <span className="line-clamp-2">{chat.messages[0]?.content || 'Untitled chat'}</span>
                    <span className="mt-1 block text-xs text-muted-foreground">{chatAge(chat.updatedAt)}</span>
                  </button>
                  <button type="button" className={headerAction} disabled={busy || loading} onClick={() => setDeleting(chat.id)}>Delete</button>
                </>}
              </li>)}
            </ul>
          </>}
        </AgentPopover>}
      </>)}
      <div ref={scroll} onScroll={event => {
        const transcript = event.currentTarget;
        if (transcript.clientHeight) follow.current = isNearTranscriptEnd(transcript);
      }} className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-5 xl:px-5">
        {storageError && <p role="status" className="text-xs text-muted-foreground">{storageError}</p>}
        {setup}
        {connected && !snapshot?.messages.length && !busy && !loading && (
          <div className="space-y-4">
            <div>
              <p className="text-xs text-muted-foreground">Ready on <span className="font-mono">{paper.shortId}</span> · {paperContext}</p>
              <h3 className="mt-1 text-[17px] leading-snug font-semibold tracking-tight">{paper.title}</h3>
            </div>
            <div aria-label="Suggested questions" className="grid justify-items-start gap-2">
              {starters.map(starter => <button key={starter} type="button" className={agentSecondary} disabled={!canSend} onClick={() => void send(starter)}>{starter}</button>)}
            </div>
          </div>
        )}
        {snapshot?.messages.map((message, index) => message.role === 'user'
          ? <p key={index} className="ml-5 whitespace-pre-wrap break-words rounded-xl bg-muted px-3 py-2 text-sm">{message.content}</p>
          : <CitedAnswer key={index} text={message.content} citations={message.citations ?? []} onCitation={onCitation} />)}
        {question && <p className="ml-5 whitespace-pre-wrap break-words rounded-xl bg-muted px-3 py-2 text-sm">{question}</p>}
        {partial && <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{citationSegments(partial, []).join('')}</p>}
      </div>
      {connected && <form onSubmit={submit} className="relative shrink-0 space-y-2 border-t border-border bg-surface p-4 xl:px-5">
        {busy && <p role="status" className="text-xs text-muted-foreground">{activity}</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <label htmlFor="paper-chat-question" className="sr-only">Ask about this paper</label>
        {!readerMatchesChat && <p className="truncate text-xs text-muted-foreground" title={paper.title}>Chatting about {paper.title}</p>}
        <textarea id="paper-chat-question" ref={composer} value={draft} onChange={event => setDraft(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }}
          maxLength={12000} rows={1} placeholder="Ask about this paper…" className={agentField + ' block max-h-[6rem] resize-none leading-5 [field-sizing:content]'} />
        <div className="flex items-center justify-between gap-2">
          <AgentControls settings={settings} busy={busy} required={paperGrants} />
          {busy ? <button type="button" className={agentSecondary} onClick={() => active.current?.session.abort()}>Stop</button>
            : <button type="submit" className={agentPrimary} disabled={!canSend || !draft.trim()}>Send</button>}
        </div>
      </form>}
    </>
  );
}
