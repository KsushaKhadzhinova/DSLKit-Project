import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { format, resolveConfig } from 'prettier';
import { PAGES } from './pages/pages.js';
import { renderPage } from './pages/shell.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CONTENT = join(ROOT, 'tools', 'pages', 'content');

// The file of a page in the site folder: the Russian page at the root, the English one in en/.
export const pagePath = (page, lang) => (lang === 'ru' ? page.name : `en/${page.name}`);

// Every generated page as [path inside site/, formatted HTML].
export async function renderAll() {
  const options = { ...(await resolveConfig(join(ROOT, 'site', 'index.html'))), parser: 'html' };
  const pages = [];
  for (const page of PAGES)
    for (const lang of ['ru', 'en']) {
      const main = readFileSync(join(CONTENT, `${page.content}.${lang}.html`), 'utf8');
      pages.push([pagePath(page, lang), await format(renderPage(page, lang, main), options)]);
    }
  return pages;
}

// Writes the pages into the given site folder and returns their paths.
export async function writePages(siteDir = join(ROOT, 'site')) {
  const pages = await renderAll();
  for (const [path, html] of pages) {
    mkdirSync(dirname(join(siteDir, path)), { recursive: true });
    writeFileSync(join(siteDir, path), html);
  }
  return pages.map(([path]) => path);
}
