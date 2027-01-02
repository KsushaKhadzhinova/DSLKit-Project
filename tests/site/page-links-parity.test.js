import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';

// Every internal link, script, stylesheet and image of a static page resolves to a file, and the links of the English
// pages keep the reader in the English copy of the site. The structure of the pages is compared in i18n-parity.test.js.

const SITE = resolve('site');
const walk = (dir) => readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? walk(join(dir, name)) : [join(dir, name)]));
const pages = walk(SITE).filter((file) => file.endsWith('.html'));
const posix = (path) => relative(SITE, path).replaceAll('\\', '/');
// The template pages and the sitemap are written by the build (tools/templates-pages.js), so they are not in the source tree.
const BUILT = /^(?:\.\.\/)*templates\/|^\/templates\//;
const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i;

const targetOf = (file, value) => {
  const path = value.split(/[?#]/)[0];
  if (!path) return null;
  return path.startsWith('/') ? join(SITE, path) : resolve(dirname(file), path);
};
const exists = (target) => {
  if (existsSync(target) && statSync(target).isFile()) return true;
  return existsSync(join(target, 'index.html'));
};

test('every internal link and resource of every page leads to an existing file', () => {
  const broken = [];
  for (const file of pages) {
    const document = new JSDOM(readFileSync(file, 'utf8')).window.document;
    for (const element of document.querySelectorAll('a[href], link[href], script[src], img[src], source[src]')) {
      const value = element.getAttribute('href') ?? element.getAttribute('src');
      if (!value || EXTERNAL.test(value) || BUILT.test(value)) continue;
      const target = targetOf(file, value);
      if (target && !exists(target)) broken.push(`${posix(file)} -> ${value}`);
    }
  }
  assert.deepEqual(broken, []);
});

test('the links of an English page lead to English pages unless they name the other language on purpose', () => {
  const leaving = [];
  for (const file of pages.filter((name) => posix(name).startsWith('en/'))) {
    const document = new JSDOM(readFileSync(file, 'utf8')).window.document;
    for (const link of document.querySelectorAll('a[href]')) {
      const value = link.getAttribute('href');
      if (EXTERNAL.test(value) || link.hasAttribute('hreflang')) continue;
      const target = targetOf(file, value);
      if (target && target.endsWith('.html') && !posix(target).startsWith('en/') && !posix(target).startsWith('errors/'))
        leaving.push(`${posix(file)} -> ${value}`);
    }
  }
  assert.deepEqual(leaving, []);
});
