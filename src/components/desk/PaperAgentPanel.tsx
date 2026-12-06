import { useEffect, useRef, useState, type FormEvent } from 'react';
import { IndexedDBAgentSessionStore, PaperAgentSession, classifyAgentError, type AgentSessionSnapshot, type AgentTurnEvent, type PaperCitation } from '@/lib/agent';
import { AGENT_PRESETS } from '@/lib/agent/grants';
import type { ArxivPaper } from '@/lib/arxiv';
import { agentActivity, citationSegments } from './agent-ui';
import AgentControls, { agentField, agentPrimary, agentSecondary, useAgentControls, type AgentConnection } from './AgentControls';
import CitedAnswer from './CitedAnswer';

const paperGrants = AGENT_PRESETS['paper-chat'];
const store = new IndexedDBAgentSessionStore();

export default function PaperAgentPanel({ paper, streamPapers, connection, onCitation }: {
  paper: ArxivPaper; streamPapers: readonly ArxivPaper[]; connection: AgentConnection; onCitation: (citation: PaperCitation) => void;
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
  const [deleting, setDeleting] = useState(false);
  const active = useRef<{ session: PaperAgentSession; modelId: string } | null>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const scroll = useRef<HTMLDivElement>(null);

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
    setSnapshot(chat);
    setDraft('');
    setError('');
    setDeleting(false);
  };

  const remove = async () => {
    if (!snapshot) return;
    setLoading(true);
    try {
      await store.delete(snapshot.id);
      const remaining = sessions.filter(chat => chat.id !== snapshot.id);
      setSessions(remaining);
      select(remaining[0]);
    } catch {
      setStorageError('This chat couldn’t be deleted.');
    } finally {
      setLoading(false);
      setDeleting(false);
    }
  };

  const canSend = !loading && !busy && connection.hasKey && !connection.isLoading && Boolean(settings.modelId);
  const send = async (prompt: string, summarize = false) => {
    if (!canSend || !prompt.trim()) return;
    if (!active.current || active.current.modelId !== settings.modelId) {
      const options = { modelId: settings.modelId, grants: settings.grants };
      active.current = {
        session: snapshot ? PaperAgentSession.fromSnapshot(snapshot, options) : new PaperAgentSession({ ...options, papers: [paper] }),
        modelId: settings.modelId,
      };
    }
    const { session } = active.current;
    session.setGrants(settings.grants);
    session.setStreamPapers(streamPapers);
    setDraft('');
    setQuestion(prompt);
    setPartial('');
    setActivity('Waiting for a response…');
    setError('');
    setBusy(true);
    let follow = true;
    const moveToEnd = () => requestAnimationFrame(() => { if (follow && scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight; });
    moveToEnd();
    try {
      const options = { onEvent: (event: AgentTurnEvent) => {
        if (scroll.current) follow = scroll.current.scrollHeight - scroll.current.scrollTop - scroll.current.clientHeight < 140;
        if (event.type === 'tool_call') { setActivity(agentActivity(event.toolName)); setPartial(''); }
        if (event.type === 'tool_result') setActivity('Waiting for a response…');
        if (event.type === 'text_delta') { setPartial(value => value + event.text); setActivity('Writing response…'); }
        moveToEnd();
      } };
      if (summarize) await session.summarize(options);
      else await session.ask(prompt, options);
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
      moveToEnd();
    }
  };
  const submit = (event: FormEvent) => { event.preventDefault(); void send(draft); };

  return (
    <>
      <div ref={scroll} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <AgentControls settings={settings} connection={connection} busy={busy} required={paperGrants} />
        <div className="space-y-3 border-b border-border px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <label className="min-w-0 flex-1 text-xs font-medium">
              <span className="sr-only">Saved chats</span>
              <select aria-label="Saved chats" className={agentField} value={snapshot?.id ?? ''} disabled={busy || loading}
                onChange={event => select(sessions.find(chat => chat.id === event.target.value))}>
                <option value="">{loading ? 'Loading chats…' : 'Unsaved chat'}</option>
                {sessions.map(chat => <option key={chat.id} value={chat.id}>{(chat.messages[0]?.content || 'Untitled chat').slice(0, 64)}</option>)}
              </select>
            </label>
            <button type="button" className={agentSecondary + ' shrink-0'} disabled={busy || loading} onClick={() => { select(); composer.current?.focus(); }}>New chat</button>
          </div>
          {snapshot && (deleting ? <p className="flex flex-wrap items-center gap-2 text-xs">
            Delete this chat from this device?
            <button type="button" className={agentSecondary} disabled={loading || busy} onClick={() => void remove()}>Delete</button>
            <button type="button" className="underline underline-offset-2" onClick={() => setDeleting(false)}>Cancel</button>
          </p> : <button type="button" disabled={busy || loading} onClick={() => setDeleting(true)} className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground">Delete chat</button>)}
          {storageError && <p role="status" className="text-xs text-muted-foreground">{storageError}</p>}
        </div>
        <div className="space-y-4 px-4 py-4">
          {!snapshot?.messages.length && !busy && (
            <>
              <p className="text-sm leading-relaxed text-muted-foreground">Ask about the argument, the evidence, or a passage you’re reading.</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={agentSecondary} disabled={!canSend} onClick={() => void send('Summarize the attached paper.', true)}>Summarize</button>
                <button type="button" className={agentSecondary} disabled={!canSend} onClick={() => void send('What are the key contributions of this paper?')}>Key contributions</button>
                <button type="button" className={agentSecondary} disabled={!canSend} onClick={() => { setDraft('Clarify this concept: '); requestAnimationFrame(() => { const input = composer.current; input?.focus(); input?.setSelectionRange(input.value.length, input.value.length); }); }}>Clarify a concept</button>
              </div>
            </>
          )}
          {snapshot?.messages.map((message, index) => message.role === 'user'
            ? <p key={index} className="ml-5 whitespace-pre-wrap break-words rounded-xl bg-muted px-3 py-2 text-sm">{message.content}</p>
            : <CitedAnswer key={index} text={message.content} citations={message.citations ?? []} onCitation={onCitation} />)}
          {question && <p className="ml-5 whitespace-pre-wrap break-words rounded-xl bg-muted px-3 py-2 text-sm">{question}</p>}
          {partial && <p className="whitespace-pre-wrap break-words font-reading text-[15px] leading-relaxed">{citationSegments(partial, []).join('')}</p>}
        </div>
      </div>
      <form onSubmit={submit} className="shrink-0 space-y-2 border-t border-border bg-surface p-4">
        {busy && <p role="status" className="text-xs text-muted-foreground">{activity}</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <label htmlFor="paper-chat-question" className="sr-only">Ask about this paper</label>
        <textarea id="paper-chat-question" ref={composer} value={draft} onChange={event => setDraft(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }}
          maxLength={12000} rows={2} placeholder="Ask about this paper…" className={agentField + ' block resize-y'} />
        <div className="flex justify-end">
          {busy ? <button type="button" className={agentSecondary} onClick={() => active.current?.session.abort()}>Stop</button>
            : <button type="submit" className={agentPrimary} disabled={!canSend || !draft.trim()}>Send</button>}
        </div>
      </form>
    </>
  );
}
