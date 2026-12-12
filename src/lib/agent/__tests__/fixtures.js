export const firstPaper = {
  shortId: '2401.04088', title: 'First paper', authors: ['Author A'], summary: 'Abstract of first paper.',
};
export const secondPaper = {
  shortId: '2402.04088v2', title: 'Second paper', authors: ['Author B'], summary: 'Abstract of second paper.',
};
export const html = '<article class="ltx_document"><h2>Introduction &amp; scope</h2>' +
  '<p>Alpha <em>beta</em>.</p><script>ignored()</script><h2>Results</h2><p>Gamma &#948;.</p></article>';
export const htmlResponse = (body = html) => new Response(body, { headers: { 'content-type': 'text/html; charset=UTF-8' } });

export const textChunks = text => [{ role: 'assistant', content: text }, {}];
export function sse(deltas, finish = 'stop') {
  const chunks = deltas.map((delta, index) => ({
    id: 'fixture', object: 'chat.completion.chunk', created: 1, model: 'fixture/model',
    choices: [{ index: 0, delta, finish_reason: index === deltas.length - 1 ? finish : null }],
  }));
  chunks.push({
    id: 'fixture', object: 'chat.completion.chunk', created: 1, model: 'fixture/model',
    choices: [], usage: { prompt_tokens: 7, completion_tokens: 3, total_tokens: 10 },
  });
  return new Response(chunks.map(chunk => 'data: ' + JSON.stringify(chunk) + '\n\n').join('') + 'data: [DONE]\n\n',
    { headers: { 'content-type': 'text/event-stream' } });
}

export function fakeProvider(respond = () => sse(textChunks('Paper answer.'))) {
  const requests = [];
  const fetchImpl = async (input, init) => {
    const request = new Request(input, init);
    const payload = await request.json();
    requests.push({ request, payload, init });
    return respond(payload, request, init);
  };
  return { requests, fetchImpl, modelId: 'fixture/model', resolveApiKey: () => 'fixture-key' };
}

export async function readStream(stream) {
  const parts = [];
  for await (const part of stream) parts.push(part);
  return parts;
}
