import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ArxivPaper } from '@/lib/arxiv';
import type { PaperCitation } from '@/lib/agent/citations';
import { summarizeSharedAccess } from '@/lib/agent/grants';
import type { ShelfStatus } from '@/lib/storage';
import CitedAnswer from './CitedAnswer';
import { agentActivity, chatAge, citationSegments, isNearTranscriptEnd, queueRecommendation } from './agent-ui';

test('streaming follows the end of chat but respects a reader who scrolled back', () => {
  const viewport = { clientHeight: 400, scrollHeight: 1200 };
  assert.equal(isNearTranscriptEnd({ ...viewport, scrollTop: 790 }), true);
  assert.equal(isNearTranscriptEnd({ ...viewport, scrollTop: 550 }), false);
});

const source: PaperCitation = {
  refId: 'cite:2401.04088#S2', paperId: '2401.04088', paperTitle: 'Research paper',
  anchorId: 'S2', sectionHeading: '2 Methods', source: 'html-section', excerpt: 'Evidence',
};

test('the citation renderer only turns verified markers into source buttons', () => {
  const text = '**Evidence** [' + source.refId + '] [cite:2401.04088#Fake] [external](https://example.org) ![remote](https://example.org/image.jpg) [impostor](#marxiv-source-0)';
  assert.deepEqual(citationSegments('Evidence [' + source.refId + '] [cite:2401.04088#Fake].', [source]), ['Evidence ', source, '.']);
  const html = renderToStaticMarkup(createElement(CitedAnswer, { text, citations: [source], onCitation: () => {} }));
  assert.match(html, /<strong>Evidence<\/strong>/);
  assert.equal(html.split('title="2 Methods — Research paper — Evidence"').length - 1, 1);
  assert.ok(!html.includes('Sources cited'));
  assert.ok(!html.includes('cite:2401.04088#Fake'));
  assert.ok(!html.includes('https://example.org'));
});

test('the fallback row only shows verified citations not rendered inline', () => {
  const abstract: PaperCitation = { ...source, refId: 'cite:2401.04088#abstract', sectionHeading: 'Abstract', anchorId: 'abstract', source: 'abstract' };
  const text = `[${source.refId}] and \`[${abstract.refId}]\`.`;
  const html = renderToStaticMarkup(createElement(CitedAnswer, { text, citations: [source, abstract], onCitation: () => {} }));
  assert.match(html, /Sources cited<button [^>]*>Abstract<\/button>/);
  assert.equal(html.split('>2 Methods</button>').length - 1, 1);
});

test('sharing summaries name the selected context instead of counting grants', () => {
  assert.equal(summarizeSharedAccess([]), 'No extra context');
  assert.equal(summarizeSharedAccess(['papers.attached']), 'This paper');
  assert.equal(summarizeSharedAccess(['notes.read', 'papers.attached']), 'This paper + notes');
  assert.equal(summarizeSharedAccess(['papers.attached', 'shelf.read']), 'This paper + shelf');
  assert.equal(summarizeSharedAccess(['stream.config']), 'Stream rules');
  assert.equal(summarizeSharedAccess(['stream.config', 'stream.feed', 'shelf.read']), 'Stream + shelf');
  assert.equal(summarizeSharedAccess(['stream.config', 'stream.feed', 'shelf.read', 'notes.read']), 'Stream + shelf + notes');
  assert.equal(summarizeSharedAccess(['stream.feed', 'papers.attached', 'shelf.read', 'notes.read', 'sessions.read']), 'This paper + stream + 3 more');
});

test('citation markers sit flush with punctuation and leave word spacing intact', () => {
  assert.deepEqual(citationSegments(`Evidence [${source.refId}] .`, [source]), ['Evidence ', source, '.']);
  assert.deepEqual(citationSegments(`Evidence [${source.refId}] explains why.`, [source]), ['Evidence ', source, ' explains why.']);
});

test('chat history ages and section activity are readable', () => {
  const now = 600_000;
  assert.equal(chatAge(now, now), 'Just now');
  assert.equal(chatAge(300_000, now), '5 minutes ago');
  assert.equal(agentActivity('readPaperSection', { heading: ' 2 Methods ' }), 'Reading 2 Methods…');
  assert.equal(agentActivity('readPaperSection', { index: 2 }), 'Reading a paper section…');
});

test('saving a recommendation only queues papers that are not already on the shelf', async () => {
  const paper: ArxivPaper = {
    id: 'https://arxiv.org/abs/2401.04088', shortId: '2401.04088', title: 'Research paper', summary: '',
    authors: [], published: '', updated: '', category: 'cs.AI', categories: ['cs.AI'], links: [],
  };
  const calls: Array<[ArxivPaper, ShelfStatus]> = [];
  const save = async (paper: ArxivPaper, status: ShelfStatus) => { calls.push([paper, status]); };
  for (const state of ['queued', 'reading', 'done'] as const) await queueRecommendation(paper, state, save);
  assert.deepEqual(calls, []);
  await queueRecommendation(paper, undefined, save);
  assert.deepEqual(calls, [[paper, 'queued']]);
});
