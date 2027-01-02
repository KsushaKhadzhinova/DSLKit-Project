// The editor pages preload their body font so the text does not wait for the
// style.css -> fonts.css @import chain before the font request starts.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

const root = new URL('../site/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const cases = [
  ['app/editor.html', '../fonts/inter-cyrillic-400.woff2'],
  ['en/app/editor.html', '../../fonts/inter-latin-400.woff2'],
];

for (const [page, href] of cases) {
  test(`${page} preloads the body font before the stylesheet`, () => {
    const html = readFileSync(join(root, page), 'utf8');
    const tag = `<link rel="preload" href="${href}" as="font" type="font/woff2" crossorigin />`;
    assert.ok(html.includes(tag));
    assert.ok(html.indexOf(tag) < html.indexOf('rel="stylesheet"'));
    assert.ok(existsSync(join(root, dirname(page), href)));
  });
}
