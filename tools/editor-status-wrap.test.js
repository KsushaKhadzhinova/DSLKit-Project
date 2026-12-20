import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css = readFileSync('site/css/editor.css', 'utf8');
const rule = (selector) => {
  const start = css.indexOf(`\n${selector} {`);
  assert.notEqual(start, -1, selector);
  return css.slice(start, css.indexOf('}', start));
};

test('the status bar wraps its items instead of cutting the cursor item at 768 px', () => {
  const bar = rule('.editor-status');
  assert.match(bar, /flex-wrap:\s*wrap/);
  assert.doesNotMatch(bar, /white-space:\s*nowrap/);
  assert.match(rule('.editor-status > *'), /white-space:\s*nowrap/);
  assert.match(css, /grid-template-rows:[^;]*minmax\(var\(--status-height\), auto\);/);
});

test('both languages keep the cursor item in the status bar', () => {
  for (const page of ['site/app/editor.html', 'site/en/app/editor.html'])
    assert.match(readFileSync(page, 'utf8'), /<footer class="editor-status">[\s\S]*editor-status__cursor[\s\S]*<\/footer>/, page);
});
