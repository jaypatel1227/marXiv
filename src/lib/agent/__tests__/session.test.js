import { expect, test } from 'bun:test';
import { DirectChatTransport, ToolLoopAgent } from 'ai';
import {
  createPaperAgent, createPaperChatTransport, createPaperLanguageModel, MemoryAgentSessionStore, PaperAgentSession,
} from '../index';
import { fakeProvider, firstPaper, readStream, secondPaper, sse, textChunks } from './fixtures';

test('the factory returns a ToolLoopAgent and client DirectChatTransport accepts a supplied model', async () => {
  const provider = fakeProvider();
  const model = await createPaperLanguageModel(provider);
  const options = { getAttachedPapers: () => [firstPaper], model, fetchImpl: provider.fetchImpl };
  expect(createPaperAgent(options)).toBeInstanceOf(ToolLoopAgent);
  const transport = createPaperChatTransport(options);
  expect(transport).toBeInstanceOf(DirectChatTransport);
  const parts = await readStream(await transport.sendMessages({
    trigger: 'submit-message', chatId: 'chat', messageId: undefined,
    messages: [{ id: 'msg', role: 'user', parts: [{ type: 'text', text: 'Read this paper' }] }],
  }));
  expect(parts).toContainEqual(expect.objectContaining({ type: 'text-delta', delta: 'Paper answer.' }));
  expect(provider.requests).toHaveLength(1);
});

test('ask, summarize and clarify commit typed intents and final usage', async () => {
  const provider = fakeProvider();
  const session = new PaperAgentSession({ ...provider, papers: [firstPaper] });
  expect(await session.ask('What is new?')).toMatchObject({ text: 'Paper answer.', usage: { totalTokens: 10 } });
  await session.summarize();
  await session.clarify('equation 3', 'Why this assumption?');
  const { messages } = session.toSnapshot();
  expect(messages.filter(message => message.role === 'user').map(({ intent }) => intent.type))
    .toEqual(['ask', 'summarize', 'clarify']);
  expect(messages[4].content).toContain('equation 3');
  expect(messages[4].content).toContain('Why this assumption?');
  expect(messages[5].usage.totalTokens).toBe(10);
});

function withPaperTool(payload) {
  const tool = payload.messages.find(message => message.role === 'tool');
  if (tool) return sse(textChunks('Both papers compared.'));
  return sse([{
    role: 'assistant',
    tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'listAttachedPapers', arguments: '{}' } }],
  }, {}], 'tool_calls');
}

test('the SDK runs a multi-paper tool turn and exposes sanitized snapshot history', async () => {
  const provider = fakeProvider(withPaperTool);
  const session = new PaperAgentSession({ ...provider, papers: [firstPaper] });
  session.attachPaper(secondPaper);
  const events = [];
  expect(await session.ask('Compare the papers', { onEvent: event => events.push(event) }))
    .toMatchObject({ text: 'Both papers compared.', usage: { totalTokens: 20 } });
  const modelToolOutput = provider.requests[1].payload.messages.find(message => message.role === 'tool').content;
  expect(modelToolOutput).toContain(firstPaper.shortId);
  expect(modelToolOutput).toContain(secondPaper.shortId);
  expect(events.map(event => event.type)).toEqual(['tool_call', 'tool_result', 'text_delta', 'turn_complete']);
  expect(events[1].output).toHaveLength(2);
  expect(session.toSnapshot().messages).toHaveLength(2);
  expect(JSON.stringify(session.toSnapshot())).not.toContain('fixture-key');
  expect(JSON.stringify(session.toSnapshot())).not.toContain('call_1');
  session.detachPaper(secondPaper.shortId);
  expect(session.getAttachedPapers()).toEqual([firstPaper]);
});

test('maxSteps stops additional billable model steps and does not commit a partial turn', async () => {
  const provider = fakeProvider(withPaperTool);
  const session = new PaperAgentSession({ ...provider, maxSteps: 1 });
  await expect(session.send('Compare the papers')).rejects.toMatchObject({ code: 'provider_error' });
  expect(provider.requests).toHaveLength(1);
  expect(session.toSnapshot().messages).toEqual([]);
});

test('single in-flight guard and abort leave the session ready for another turn', async () => {
  let startRequest;
  const started = new Promise(resolve => { startRequest = resolve; });
  const provider = fakeProvider((payload, _request, init) => {
    if (payload.messages.at(-1).content !== 'Cancel me') return sse(textChunks('Another answer.'));
    return new Promise((_, reject) => {
      const signal = init.signal;
      signal.throwIfAborted();
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      startRequest();
    });
  });
  const session = new PaperAgentSession(provider);
  const events = [];
  const pending = session.send('Cancel me', { onEvent: event => events.push(event) });
  expect(await Promise.race([started.then(() => 'started'), pending])).toBe('started');
  await expect(session.send('Concurrent')).rejects.toMatchObject({ code: 'turn_in_progress' });
  session.abort();
  await expect(pending).rejects.toMatchObject({ code: 'aborted' });
  expect(events.map(event => event.type)).toEqual(['turn_aborted']);
  expect(session.toSnapshot().messages).toHaveLength(0);
  expect(await session.send('Try again')).toMatchObject({ text: 'Another answer.' });
});

test('history window sends only recent completed pairs within both budgets', async () => {
  const provider = fakeProvider();
  const session = new PaperAgentSession({ ...provider, maxHistoryTurns: 1, maxHistoryCharacters: 32 });
  for (const prompt of ['first', 'second', 'third']) await session.send(prompt);
  expect(provider.requests[2].payload.messages.filter(message => message.role !== 'system')
    .map(message => message.content)).toEqual(['second', 'Paper answer.', 'third']);
  await session.send('fourth but much longer');
  expect(provider.requests[3].payload.messages.filter(message => message.role !== 'system')
    .map(message => message.content)).toEqual(['fourth but much longer']);
  expect(session.toSnapshot().messages).toHaveLength(8);
});

test('abort releases the session while a local key read is still pending', async () => {
  const provider = fakeProvider();
  let completeKeyRead;
  const firstRead = new Promise(resolve => { completeKeyRead = resolve; });
  let reads = 0;
  const session = new PaperAgentSession({
    ...provider, resolveApiKey: () => ++reads === 1 ? firstRead : 'fixture-key',
  });
  const pending = session.send('Cancel during setup');
  session.abort();
  await expect(pending).rejects.toMatchObject({ code: 'aborted' });
  completeKeyRead('fixture-key');
  await session.send('After cancellation');
  expect(provider.requests.map(({ payload }) => payload.messages.at(-1).content)).toEqual(['After cancellation']);
  expect(session.toSnapshot().messages).toHaveLength(2);
});

test('memory store snapshots are isolated and resumable', async () => {
  const provider = fakeProvider();
  const session = new PaperAgentSession({ ...provider, papers: [firstPaper, secondPaper] });
  const store = new MemoryAgentSessionStore();
  await session.ask('Question');
  await store.save(session.toSnapshot());
  const snapshot = await store.get(session.id);
  const resumed = PaperAgentSession.fromSnapshot(snapshot, provider);
  expect(resumed.toSnapshot()).toEqual(snapshot);
  snapshot.messages.length = 0;
  expect(await store.list(secondPaper.shortId)).toHaveLength(1);
  expect((await store.get(session.id)).messages).toHaveLength(2);
  await resumed.send('Follow-up');
  expect(resumed.toSnapshot().messages).toHaveLength(4);
  await store.delete(session.id);
  expect(await store.get(session.id)).toBeUndefined();
});
