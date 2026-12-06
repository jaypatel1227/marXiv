import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ArxivPaper } from '@/lib/arxiv';
import type { PaperCitation } from '@/lib/agent/citations';
import type { ShelfStatus } from '@/lib/storage';
import CitedAnswer from './CitedAnswer';
import { citationSegments, queueRecommendation } from './agent-ui';

const source: PaperCitation = {
  refId: 'cite:2401.04088#S2', paperId: '2401.04088', paperTitle: 'Research paper',
  anchorId: 'S2', sectionHeading: '2 Methods', source: 'html-section', excerpt: 'Evidence',
};

test('the citation renderer only turns verified markers into source buttons', () => {
  const text = '**Evidence** [' + source.refId + '] [cite:2401.04088#Fake] [external](https://example.org) ![remote](https://example.org/image.jpg) [impostor](#marxiv-source-0)';
  assert.deepEqual(citationSegments('Evidence [' + source.refId + '] [cite:2401.04088#Fake].', [source]), ['Evidence ', source, '.']);
  const html = renderToStaticMarkup(createElement(CitedAnswer, { text, citations: [source], onCitation: () => {} }));
  assert.match(html, /<strong>Evidence<\/strong>/);
  assert.equal(html.split('title="Research paper · S2"').length - 1, 1);
  assert.ok(html.includes('Sources cited'));
  assert.ok(!html.includes('cite:2401.04088#Fake'));
  assert.ok(!html.includes('https://example.org'));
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
