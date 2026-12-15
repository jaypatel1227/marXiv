import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { articleAnchor, articleUrl } from './arxiv-article';

const base = 'https://arxiv.org/html/2612.17191v1';

test('article links keep local anchors and resolve relative figure paths', () => {
  assert.equal(articleUrl('#S3', base, 'link'), '#' + articleAnchor('S3'));
  assert.equal(articleUrl('./2612.17191v1#S3.1', base, 'link'), '#' + articleAnchor('S3.1'));
  assert.equal(articleUrl('2612.17191v1/figure.svg', base, 'image'), base + '/figure.svg');
  assert.equal(articleUrl('/abs/2612.00001', base, 'link'), 'https://arxiv.org/abs/2612.00001');
  assert.equal(articleUrl('https://example.org/#S3', base, 'link'), 'https://example.org/#S3');
});

test('article URLs cannot run scripts or load third-party images', () => {
  for (const url of ['javascript:alert(1)', 'data:image/svg+xml,test', 'https://arxiv.org@other.example/a', 'https://x@arxiv.org/a', '//other.example/a']) {
    assert.equal(articleUrl(url, base, 'image'), undefined);
  }
  assert.equal(articleUrl('java\nscript:alert(1)', base, 'link'), undefined);
  assert.equal(articleUrl('#bad%fragment', base, 'link'), undefined);
});

test('article CSS only scrolls wide content, and only horizontally', async () => {
  const css = await readFile(new URL('../components/desk/paper-full-text.css', import.meta.url), 'utf8');
  const wide = css.match(/:where\(\.arxiv-wide,\s*\.arxiv-inline-math\[data-wide\]\)\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.match(wide, /overflow-x:\s*auto\s*;/);
  assert.match(wide, /overflow-y:\s*hidden\s*;/);
  const inline = css.match(/\.arxiv-inline-math\s*\{([^}]*)\}/)?.[1];
  assert.ok(inline);
  assert.doesNotMatch(inline, /\boverflow(?:-[xy])?\s*:/);
});
