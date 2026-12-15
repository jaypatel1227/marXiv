import { expect, test } from 'bun:test';
import { fetchArxivHtml, normalizeArxivId } from '../../arxiv';
import { createPaperTools, extractPaperDocument, loadPaperContext } from '../index';
import { firstPaper, html, htmlResponse, secondPaper } from './fixtures';

test('arXiv ID validation preserves versions and rejects non-ID paths', async () => {
  expect(normalizeArxivId(' hep-th/9901001v2 ')).toBe('hep-th/9901001v2');
  expect(normalizeArxivId(firstPaper.shortId)).toBe(firstPaper.shortId);
  for (const id of ['../2401.04088', 'https://arxiv.org/abs/2401.04088', '2401.04088?x=1', '2401.04088v0']) {
    expect(normalizeArxivId(id)).toBeNull();
    expect(await fetchArxivHtml(id, { fetchImpl: () => { throw Error('must not fetch'); } })).toBeNull();
  }
});

test('HTML is fetched directly without credentials and non-HTML is ignored', async () => {
  const fetchImpl = async (input, init) => {
    expect(input).toBe('https://arxiv.org/html/' + firstPaper.shortId);
    expect(init.credentials).toBe('omit');
    expect(init.referrerPolicy).toBe('no-referrer');
    return htmlResponse();
  };
  expect(await fetchArxivHtml(firstPaper.shortId, { fetchImpl })).toBe(html);
  expect(await fetchArxivHtml(firstPaper.shortId, { fetchImpl: async () => Response.json({}) })).toBeNull();
});

test('HTML accepts a version redirect within arXiv but rejects an off-origin response', async () => {
  const fetchRedirect = url => async (_input, init) => {
    expect(init.redirect).toBe('follow');
    const response = htmlResponse();
    Object.defineProperty(response, 'url', { value: url });
    return response;
  };
  const suffix = '/html/' + firstPaper.shortId + 'v1';
  expect(await fetchArxivHtml(firstPaper.shortId, { fetchImpl: fetchRedirect('https://arxiv.org' + suffix) })).toBe(html);
  expect(await fetchArxivHtml(firstPaper.shortId, { fetchImpl: fetchRedirect('https://arxiv.org.example.com' + suffix) })).toBeNull();
});

test('section extraction excludes executable markup and budgets the resulting text', async () => {
  expect(extractPaperDocument(html)).toEqual([
    { index: 0, heading: 'Introduction & scope', text: 'Alpha beta.', charCount: 11 },
    { index: 1, heading: 'Results', text: 'Gamma δ.', charCount: 8 },
  ]);
  const context = await loadPaperContext(firstPaper, { maxCharacters: 16, fetchImpl: async () => htmlResponse() });
  expect(context.source).toBe('truncated-html');
  expect(context.truncated).toBe(true);
  expect(context.sections.map(section => section.text)).toEqual(['Alpha beta.', 'Gamma']);
  const exact = await loadPaperContext(firstPaper, { maxCharacters: 11, fetchImpl: async () => htmlResponse() });
  expect(exact.truncated).toBe(true);
  expect(exact.sections).toHaveLength(1);
});

test('abort never falls back to abstract, but an unavailable paper does', async () => {
  const context = await loadPaperContext(firstPaper, { fetchImpl: async () => new Response(null, { status: 404 }) });
  expect(context.source).toBe('abstract-only');
  expect(context.sections[0].text).toBe(firstPaper.summary);
  const abort = new DOMException('stopped', 'AbortError');
  await expect(loadPaperContext(firstPaper, { fetchImpl: async () => { throw abort; } })).rejects.toBe(abort);
  await expect(loadPaperContext(firstPaper, { signal: AbortSignal.abort(abort) })).rejects.toBe(abort);
});

test('paper tools only read attached papers, cache HTML, and compose extra tools', async () => {
  let requests = 0;
  const extraTool = { description: 'fixture' };
  const tools = createPaperTools({
    getAttachedPapers: () => [firstPaper, secondPaper],
    fetchImpl: async () => { requests++; return htmlResponse(); },
    extraTools: { extraTool },
  });
  const call = { toolCallId: 'call', messages: [] };
  expect(tools.extraTool).toBe(extraTool);
  expect((await tools.listAttachedPapers.execute({}, call)).map(paper => paper.shortId)).toEqual([
    firstPaper.shortId, secondPaper.shortId,
  ]);
  expect(await tools.getPaperAbstract.execute({ paperId: secondPaper.shortId }, call)).toEqual({
    ...secondPaper, citationId: 'cite:' + secondPaper.shortId + '#abstract',
  });
  expect(await tools.getPaperAbstract.execute({ paperId: '1234.12345' }, call)).toHaveProperty('error');
  const input = { paperId: firstPaper.shortId };
  const outline = await tools.readPaperOutline.execute(input, call);
  expect(outline).toMatchObject({ source: 'full-html', sections: [{ heading: 'Introduction & scope' }, { heading: 'Results' }] });
  expect(outline.sections[0]).not.toHaveProperty('text');
  expect((await tools.readPaperSection.execute({ ...input, index: 0 }, call)).text).toBe('Alpha beta.');
  expect((await tools.readPaperSection.execute({ ...input, heading: 'result' }, call)).text).toBe('Gamma δ.');
  expect(requests).toBe(1);
});

test('notes tool is absent by default and requires an explicit notes grant', async () => {
  let reads = 0;
  const readNotes = async () => { reads++; return { notes: [{ content: 'private note' }] }; };
  const options = { getAttachedPapers: () => [firstPaper], readers: { readNotes } };
  expect(createPaperTools(options)).not.toHaveProperty('getPaperNotes');
  const tools = createPaperTools({ ...options, grants: ['notes.read'] });
  const call = { toolCallId: 'call', messages: [] };
  expect(await tools.getPaperNotes.execute({ paperId: 'invalid' }, call)).toHaveProperty('error');
  expect(reads).toBe(0);
  expect(await tools.getPaperNotes.execute({ paperId: firstPaper.shortId }, call)).toEqual({ excerpts: ['private note'] });
  expect(reads).toBe(1);
  expect(await tools.getPaperNotes.execute({ paperId: secondPaper.shortId }, call)).toEqual({ excerpts: ['private note'] });
});
