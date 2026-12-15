import { expect, test } from 'bun:test';
import { streamText } from 'ai';
import {
  classifyAgentError, createPaperAgent, createPaperLanguageModel, hasOpenRouterApiKey, PaperAgentSession,
} from '../index';
import { fakeProvider, readStream } from './fixtures';

test('creation returns a standard AI SDK model and sends only direct OpenRouter requests with ZDR', async () => {
  const provider = fakeProvider();
  const model = await createPaperLanguageModel({ ...provider, zdr: true });
  const result = streamText({ model, prompt: 'Paper question', telemetry: { isEnabled: false } });
  expect(await result.text).toBe('Paper answer.');
  const [{ request, payload, init }] = provider.requests;
  expect(request.url).toBe('https://openrouter.ai/api/v1/chat/completions');
  expect(request.method).toBe('POST');
  expect(request.headers.get('authorization')).toBe('Bearer fixture-key');
  expect(init.credentials).toBe('omit');
  expect(init.redirect).toBe('error');
  expect(payload.provider).toEqual({ zdr: true });
});

test('one agent resolves a fresh key on every turn and stops when the key is removed', async () => {
  const provider = fakeProvider();
  let key = ' old-key ';
  const resolver = () => key;
  const agent = createPaperAgent({ ...provider, resolveApiKey: resolver, getAttachedPapers: () => [] });
  for (const value of [' old-key ', 'new-key']) {
    key = value;
    const turn = await agent.stream({ prompt: 'Hello' });
    await readStream(turn.fullStream);
  }
  key = undefined;
  expect(await hasOpenRouterApiKey(resolver)).toBe(false);
  await expect(agent.stream({ prompt: 'Hello' })).rejects.toMatchObject({ code: 'missing_api_key' });
  expect(provider.requests.map(({ request }) => request.headers.get('authorization')))
    .toEqual(['Bearer old-key', 'Bearer new-key']);
});

test.each([
  [401, 'unauthorized'], [402, 'insufficient_credits'], [404, 'model_unavailable'],
  [429, 'rate_limited'], [503, 'model_unavailable'], [500, 'provider_error'],
])('HTTP %i is safe and is not retried', async (status, code) => {
  const provider = fakeProvider(() => Response.json(
    { error: { code: status, message: 'do not show fixture-key or private prompt' } }, { status },
  ));
  const session = new PaperAgentSession(provider);
  const events = [];
  await expect(session.send('private prompt', { onEvent: event => events.push(event) }))
    .rejects.toMatchObject({ code, status });
  const { error } = events.find(event => event.type === 'turn_error');
  expect(error.message).not.toContain('fixture-key');
  expect(error.message).not.toContain('private prompt');
  expect(error.cause).toBeUndefined();
  expect(provider.requests).toHaveLength(1);
  expect(session.toSnapshot().messages).toEqual([]);
});

test('network, abort and structured model errors do not reveal raw material', () => {
  expect(classifyAgentError(new TypeError('Failed to fetch including secret')).code).toBe('network_error');
  expect(classifyAgentError(new DOMException('sensitive', 'AbortError')).code).toBe('aborted');
  const error = classifyAgentError({ data: { error: { code: 'model_not_found', message: 'secret' } } });
  expect(error.code).toBe('model_unavailable');
  expect(error.message).not.toContain('secret');
});
