import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const pages = [
  ['site/app/editor.html', 'Нужен JavaScript'],
  ['site/en/app/editor.html', 'JavaScript is required'],
];

for (const [path, title] of pages) {
  test(`${path} tells the reader that JavaScript is needed`, () => {
    const html = readFileSync(path, 'utf8');
    const match = html.match(/<noscript>([\s\S]*?)<\/noscript>/);
    assert.ok(match, 'noscript block');
    assert.ok(match[1].includes('class="editor-noscript"'));
    assert.ok(match[1].includes(title));
    assert.ok(!/<script|style=|on\w+=/i.test(match[1]), 'no inline script or style');
  });
}

test('the noscript block is styled in CSS', () => {
  assert.match(readFileSync('site/css/editor.css', 'utf8'), /\.editor-noscript\s*\{/);
});
