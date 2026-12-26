import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { pagePath, renderAll, writePages } from './build-pages.js';
import { PAGES } from './pages/pages.js';
import { renderPage, TEXT } from './pages/shell.js';

const SITE = fileURLToPath(new URL('../site/', import.meta.url));

test('the site files of compare and privacy are the output of the template (run npm run pages:frame after a change)', async () => {
  for (const [path, html] of await renderAll()) assert.equal(readFileSync(join(SITE, path), 'utf8'), html, path);
});

test('the pages exist in both languages and point to each other', async () => {
  const pages = await renderAll();
  assert.deepEqual(
    pages.map(([path]) => path),
    ['compare.html', 'en/compare.html', 'privacy.html', 'en/privacy.html'],
  );
  assert.equal(pagePath(PAGES[0], 'ru'), 'compare.html');
  for (const [path, html] of pages) {
    const ru = !path.startsWith('en/');
    const name = path.replace('en/', '');
    assert.ok(html.includes(`<html lang="${ru ? 'ru' : 'en'}">`), path);
    assert.ok(html.includes(`<link rel="canonical" href="https://dslkit.app/${path}" />`), path);
    assert.ok(html.includes(ru ? `href="en/${name}" hreflang="en"` : `href="../${name}" hreflang="ru"`), path);
    assert.ok(html.includes('rel="apple-touch-icon"') && html.includes('mailto:hello@dslkit.app'), path);
  }
});

test('both languages have the same frame text keys', () => {
  assert.deepEqual(Object.keys(TEXT.ru).sort(), Object.keys(TEXT.en).sort());
  assert.deepEqual(Object.keys(TEXT.ru.footer), Object.keys(TEXT.en.footer));
  assert.deepEqual(Object.keys(TEXT.ru.nav), Object.keys(TEXT.en.nav));
});

test('the frame escapes quotes in titles and descriptions', () => {
  const page = { name: 'x.html', ru: { title: 'A "b"', description: 'C & "d"' }, en: { title: 'A', description: 'B' } };
  const html = renderPage(page, 'ru', '');
  assert.ok(html.includes('content="C &amp; &quot;d&quot;"'));
});

test('writePages writes all pages into a folder', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pages-'));
  const written = await writePages(dir);
  assert.equal(written.length, 4);
  assert.equal(readFileSync(join(dir, 'en/privacy.html'), 'utf8'), readFileSync(join(SITE, 'en/privacy.html'), 'utf8'));
});
