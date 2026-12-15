import { expect, test } from 'bun:test';
import { DirectChatTransport } from 'ai';
import {
  AGENT_GRANTS, AGENT_PRESETS, CitationRegistry, PaperAgentSession, createPaperChatTransport, createPaperTools,
  createStreamTriageAgent, createStreamTriageTransport, describeGrants, extractVerifiedCitations, parseStreamRecommendations,
  triageStream,
} from '../index';
import { fakeProvider, firstPaper, htmlResponse, readStream, secondPaper, sse, textChunks } from './fixtures';

const loaded = [firstPaper, secondPaper].map(paper => ({
  ...paper, id: 'https://arxiv.org/abs/' + paper.shortId, category: 'cs.AI', categories: ['cs.AI', 'cs.LG'],
  published: '2024-02-01', updated: '2024-02-01', links: [],
}));
const readers = {
  readStreamSources: async () => [
    { kind: 'category', value: 'cs.AI', addedAt: 1 },
    { kind: 'title', value: 'excluded', exclude: true, addedAt: 2 },
  ],
  readStreamMatch: async () => 'all',
  readShelf: async () => ({
    [firstPaper.shortId]: {
      ...firstPaper, status: 'reading', category: 'cs.AI', sectionsRead: ['S1'], sectionCount: 3,
      lastSection: '1 Intro', addedAt: 1, updatedAt: 2,
    },
  }),
  readReadPapers: async () => [firstPaper.shortId + 'v1'],
  readNotes: async paperId => ({ paperId, paperTitle: secondPaper.title, notes: [{ content: 'a'.repeat(200) }] }),
  readAnnotatedPapers: async (offset, limit) => {
    expect([offset, limit]).toEqual([1, 1]);
    return { notes: [await readers.readNotes(secondPaper.shortId)], total: 3 };
  },
  readPastSessions: async () => [{
    id: 'past', updatedAt: 3, paperIds: [firstPaper.shortId], papers: [firstPaper],
    messages: [{ role: 'user', content: 'Secret transcript' }], credentials: 'Secret key',
  }],
};
const call = { toolCallId: 'calls', messages: [] };
const paging = { offset: 0, limit: 10 };

test('grants are auditable, opt-ins stay off in presets, and tool names cannot bypass grants', async () => {
  const all = Object.keys(AGENT_GRANTS);
  expect(describeGrants(all)).toEqual(Object.values(AGENT_GRANTS));
  for (const preset of Object.values(AGENT_PRESETS)) {
    expect(preset).not.toContain('notes.read');
    expect(preset).not.toContain('sessions.read');
  }
  const blocked = () => { throw new Error('ungranted reader'); };
  expect(createPaperTools({ grants: [], readers, extraTools: { getPaperNotes: {}, getReadingShelf: {} } })).toEqual({});
  for (const id of all) {
    expect(Object.keys(createPaperTools({ grants: [id] }))).toEqual(AGENT_GRANTS[id].toolNames);
  }
  const tools = createPaperTools({ grants: ['stream.feed'], streamPapers: loaded, readers: { readReadPapers: blocked, readShelf: blocked } });
  expect(await tools.listStreamPapers.execute({ ...paging, unreadOnly: true }, call)).toHaveProperty('error');
  expect(Object.keys(createPaperTools({ grants: all })).join(' ')).not.toMatch(/credential|backup|endpoint/i);
  const shelfOnly = createPaperTools({ grants: ['shelf.read'], getAttachedPapers: blocked, streamPapers: loaded, readers });
  expect(await shelfOnly.getReadPapers.execute(paging, call)).toEqual({ items: [firstPaper.shortId], total: 1, nextOffset: null });
});

test('read-only tools project and page the granted data from their injected readers', async () => {
  const tools = createPaperTools({
    grants: Object.keys(AGENT_GRANTS), streamPapers: loaded, getAttachedPapers: () => [firstPaper], readers,
  });
  expect(await tools.getStreamRules.execute({}, call)).toMatchObject({ match: 'all', query: 'cat:cs.AI ANDNOT ti:"excluded"' });
  expect(await tools.listStreamPapers.execute({ offset: 0, limit: 1, category: 'cs.LG' }, call))
    .toMatchObject({ total: 2, nextOffset: 1, items: [{ shortId: firstPaper.shortId }] });
  expect(await tools.listStreamPapers.execute({ ...paging, query: 'PAPER', unreadOnly: true }, call))
    .toMatchObject({ total: 1, items: [{ shortId: secondPaper.shortId }] });
  expect(await tools.getStreamPaperDetails.execute({ paperId: secondPaper.shortId }, call))
    .toMatchObject({ summary: secondPaper.summary, categories: ['cs.AI', 'cs.LG'] });
  expect(await tools.getStreamPaperDetails.execute({ paperId: '2401.99999' }, call)).toHaveProperty('error');
  expect(await tools.getReadingShelf.execute({ ...paging, status: 'queued' }, call)).toMatchObject({ total: 0 });
  expect(await tools.getReadingShelf.execute({ ...paging, status: 'reading' }, call)).toMatchObject({
    total: 1, items: [{ shortId: firstPaper.shortId, sectionsRead: ['S1'], sectionCount: 3, lastSection: '1 Intro', addedAt: 1, updatedAt: 2 }],
  });
  expect(await tools.getReadPapers.execute(paging, call)).toMatchObject({
    items: [firstPaper.shortId], attached: [firstPaper.shortId], stream: [firstPaper.shortId],
  });
  expect(await tools.listAnnotatedPapers.execute({ offset: 1, limit: 1 }, call)).toEqual({
    items: [{ paperId: secondPaper.shortId, paperTitle: secondPaper.title, noteCount: 1, previews: ['a'.repeat(160)] }],
    nextOffset: 2, total: 3,
  });
  expect(await tools.getPaperNotes.execute({ paperId: secondPaper.shortId }, call)).toEqual({ excerpts: ['a'.repeat(200)] });
  expect(await tools.listPastAgentSessions.execute(paging, call)).toEqual({
    items: [{ id: 'past', updatedAt: 3, paperIds: [firstPaper.shortId], paperTitles: [firstPaper.title], messageCount: 1 }],
    total: 1, nextOffset: null,
  });
});

function toolRequests(calls) {
  return sse([{ role: 'assistant', tool_calls: calls.map(([name, input], index) => ({
    index, id: 'call_' + index, type: 'function', function: { name, arguments: JSON.stringify(input) },
  })) }, {}], 'tool_calls');
}

const arxivHtml = '<article class="ltx_document"><section class="ltx_section" id="S2"><h2>2 Methods</h2>' +
  '<p>Evidence from the paper.</p><section class="ltx_subsection" id="S2.SS1"><h3>Details</h3><p>Supporting text.</p></section>' +
  '</section><section id="S3" class="ltx_section"><h2>3 Results</h2><p>Results.</p></section></article>';
const sectionRef = 'cite:' + firstPaper.shortId + '#S2';
const fabricated = 'cite:' + firstPaper.shortId + '#invented';
const answer = 'The claim is supported [' + sectionRef + '] [' + fabricated + '].';
const userInput = text => ({
  trigger: 'submit-message', chatId: 'chat', messageId: undefined,
  messages: [{ id: 'msg', role: 'user', parts: [{ type: 'text', text }] }],
});

test('section citations use arXiv anchors and only verify excerpts read in this turn', async () => {
  const registry = new CitationRegistry();
  const tools = createPaperTools({
    getAttachedPapers: () => [firstPaper], citationRegistry: registry, fetchImpl: async () => htmlResponse(arxivHtml),
  });
  const outline = await tools.readPaperOutline.execute({ paperId: firstPaper.shortId }, call);
  expect(outline.sections.map(section => section.anchorId)).toEqual(['S2', 'S3']);
  expect(extractVerifiedCitations(answer, registry)).toEqual([]);
  expect(await tools.readPaperSection.execute({ paperId: firstPaper.shortId, index: 0 }, call)).toMatchObject({
    citationId: sectionRef, text: 'Evidence from the paper. Details Supporting text.',
  });
  expect(extractVerifiedCitations(answer + ' [' + sectionRef + ']', registry)).toEqual([{
    refId: sectionRef, paperId: firstPaper.shortId, paperTitle: firstPaper.title, anchorId: 'S2',
    sectionHeading: '2 Methods', excerpt: 'Evidence from the paper. Details Supporting text.', source: 'html-section',
  }]);
  const fallback = createPaperTools({
    getAttachedPapers: () => [firstPaper], citationRegistry: registry, fetchImpl: async () => new Response(null, { status: 404 }),
  });
  const ref = 'cite:' + firstPaper.shortId + '#abstract';
  expect(await fallback.readPaperSection.execute({ paperId: firstPaper.shortId, index: 0 }, call))
    .toMatchObject({ citationId: ref, source: 'abstract-only' });
  expect(extractVerifiedCitations('[' + ref + ']', registry)).toMatchObject([{ anchorId: 'abstract', source: 'abstract' }]);
});

test('session and paper transport surface verified citations without reusing old handles', async () => {
  let turns = 0;
  const respond = payload => {
    if (!payload.tools?.length) return sse(textChunks('No tools available.'));
    if (payload.messages.some(message => message.role === 'tool')) return sse(textChunks(answer));
    if (turns++ % 2) return sse(textChunks(answer));
    return toolRequests([['readPaperSection', { paperId: firstPaper.shortId, index: 0 }]]);
  };
  const provider = fakeProvider(respond);
  const fetchImpl = (input, init) => String(input).startsWith('https://arxiv.org/')
    ? Promise.resolve(htmlResponse(arxivHtml)) : provider.fetchImpl(input, init);
  const options = { ...provider, fetchImpl };
  const session = new PaperAgentSession({ ...options, papers: [firstPaper] });
  const events = [];
  const result = await session.ask('Explain the methods', { onEvent: event => events.push(event) });
  expect(result.citations.map(citation => citation.refId)).toEqual([sectionRef]);
  expect(events.at(-1).citations).toEqual(result.citations);
  const snapshot = session.toSnapshot();
  expect(PaperAgentSession.fromSnapshot(snapshot, options).toSnapshot().messages[1].citations).toEqual(result.citations);
  expect((await session.ask('Again?')).citations).toEqual([]);
  const transport = createPaperChatTransport({ ...options, getAttachedPapers: () => [firstPaper] });
  for (const refs of [[sectionRef], []]) {
    const chunks = await readStream(await transport.sendMessages(userInput('Explain the methods')));
    expect(chunks.find(chunk => chunk.type === 'finish').messageMetadata.citations.map(citation => citation.refId)).toEqual(refs);
  }
  session.setGrants([]);
  await session.ask('No paper tools');
  const request = provider.requests.at(-1).payload;
  expect(request.tools ?? []).toEqual([]);
  expect(request.messages.filter(message => message.role !== 'system')).toEqual([{ role: 'user', content: 'No paper tools' }]);
});

test('stream workflow reads granted data and only recommends unread IDs from the loaded snapshot', async () => {
  const item = { paperId: secondPaper.shortId, title: 'Invented title', relevance: 'high', reason: 'Matches AI', matchedSignals: ['cs.AI stream rule'] };
  const response = JSON.stringify({ recommendations: [
    { ...item, paperId: '2401.99999' }, { ...item, paperId: firstPaper.shortId }, item, item,
  ] });
  const provider = fakeProvider((payload, request) => {
    expect(request.url).toBe('https://openrouter.ai/api/v1/chat/completions');
    const results = payload.messages.filter(message => message.role === 'tool');
    if (!results.length) return toolRequests([
      ['getStreamRules', {}], ['getReadingShelf', { status: 'reading' }], ['getReadPapers', {}],
      ['listStreamPapers', { unreadOnly: true }],
    ]);
    expect(results).toHaveLength(4);
    expect(results[0].content).toContain('cat:cs.AI');
    expect(results[1].content).toContain('1 Intro');
    expect(results[2].content).toContain(firstPaper.shortId);
    expect(results[3].content).not.toContain(firstPaper.shortId);
    expect(results[3].content).toContain(secondPaper.shortId);
    return sse(textChunks(response));
  });
  const options = { ...provider, streamPapers: loaded, readers };
  expect(Object.keys(createStreamTriageAgent(options).tools)).toEqual([
    'getStreamRules', 'listStreamPapers', 'getStreamPaperDetails', 'getReadingShelf', 'getReadPapers',
  ]);
  const session = new PaperAgentSession(options);
  await expect(session.triageStream()).rejects.toMatchObject({ code: 'grant_required' });
  session.setGrants(AGENT_PRESETS['stream-triage']);
  session.setStreamPapers(loaded);
  const expected = [{ ...item, title: secondPaper.title }];
  expect((await session.triageStream({ focus: 'AI', limit: 1 })).recommendations).toEqual(expected);
  expect((await triageStream(options)).recommendations).toEqual(expected);
  const transport = createStreamTriageTransport(options);
  expect(transport).toBeInstanceOf(DirectChatTransport);
  const chunks = await readStream(await transport.sendMessages(userInput('What should I read next?')));
  expect(chunks.find(chunk => chunk.type === 'finish').messageMetadata.recommendations).toEqual(expected);
  expect(parseStreamRecommendations('not JSON', loaded)).toEqual([]);
});
