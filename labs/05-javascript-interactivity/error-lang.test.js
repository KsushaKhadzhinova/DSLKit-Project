import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';

import { initErrorLanguage } from '../../site/js/error-lang.js';

const html = readFileSync(new URL('../../site/errors/404.html', import.meta.url), 'utf8');

const open = (url, language) => {
  const { window } = new JSDOM(html, { url });
  Object.defineProperty(window.navigator, 'language', { value: language });
  Object.defineProperty(window.navigator, 'languages', { value: [language] });
  return window.document;
};

test('an error page shows one language: by the address, then by the browser', () => {
  for (const [url, language, expected] of [
    ['http://localhost/missing', 'ru-RU', 'ru'],
    ['http://localhost/missing', 'de-DE', 'en'],
    ['http://localhost/en/missing', 'ru-RU', 'en'],
  ]) {
    const document = open(url, language);
    assert.equal(initErrorLanguage({ root: document }), expected);
    assert.equal(document.documentElement.lang, expected);
    const shown = [...document.querySelectorAll('section.error')].filter((section) => !section.hidden);
    assert.deepEqual(
      shown.map((section) => section.lang),
      [expected],
    );
  }
});

test('a page without error sections is left alone', () => {
  assert.equal(initErrorLanguage({ root: new JSDOM('<p></p>').window.document }), null);
  assert.equal(initErrorLanguage(), null);
});
