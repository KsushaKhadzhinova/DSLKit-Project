import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { PAGES, renderAll, renderPage, writePages } from './site-pages.js';

test('every generated page equals the file in the site folder (ru and en)', () => {
  const pages = renderAll();
  assert.equal(Object.keys(pages).length, Object.keys(PAGES).length * 2);
  for (const [path, html] of Object.entries(pages)) assert.equal(readFileSync(join('site', path), 'utf8'), html, `${path}: run npm run pages`);
});

test('the two languages point at each other and keep their own addresses', () => {
  const ru = renderPage('thanks', 'ru');
  const en = renderPage('thanks', 'en');
  assert.match(ru, /<html lang="ru">/);
  assert.match(en, /<html lang="en">/);
  assert.match(ru, /href="en\/thanks\.html" hreflang="en" lang="en"/);
  assert.match(en, /href="\.\.\/thanks\.html" hreflang="ru" lang="ru"/);
  assert.match(ru, /rel="canonical" href="https:\/\/dslkit\.app\/thanks\.html"/);
  assert.match(en, /rel="canonical" href="https:\/\/dslkit\.app\/en\/thanks\.html"/);
  assert.match(en, /src="\.\.\/js\/script\.js"/);
});

test('both languages of a page have the same markup structure', () => {
  const tags = (html) => html.match(/<\/?[a-z0-9]+/g).join('');
  for (const slug of Object.keys(PAGES))
    assert.equal(tags(PAGES[slug].ru.main).replace(/<a|<\/a/g, ''), tags(PAGES[slug].en.main).replace(/<a|<\/a/g, ''), slug);
});

test('writePages writes both files of every page', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pages-'));
  writePages(dir);
  for (const slug of Object.keys(PAGES)) for (const path of [`${slug}.html`, `en/${slug}.html`]) assert.ok(existsSync(join(dir, path)), path);
});
