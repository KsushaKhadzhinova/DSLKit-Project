import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { initLanguageDefault } from '../../site/js/components/language-default.js';
import { FALLBACK_LANGUAGE, LANGUAGES, matchLanguage } from '../../site/js/utils/lang.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const SITE = new URL('../../site/', import.meta.url);
const source = readFileSync(new URL('js/lang-early.js', SITE), 'utf8');

// Runs the head script on a fake window and returns the address it moved to (or null).
const run = ({ url = 'https://dslkit.app/', languages = ['en-US'], language, referrer = '', saved, userAgent = 'Mozilla/5.0 Chrome' } = {}) => {
  const target = new URL(url);
  const moved = [];
  const location = { origin: target.origin, pathname: target.pathname, search: target.search, hash: target.hash, replace: (to) => moved.push(to) };
  const stored = saved === undefined ? null : typeof saved === 'string' && saved.startsWith('{') ? saved : JSON.stringify(saved);
  const window = {
    location,
    navigator: { languages, language, userAgent },
    localStorage: { getItem: (key) => (key === 'dslkit.lang' ? stored : null) },
  };
  new Function('window', 'document', source)(window, { referrer });
  return moved[0] ?? null;
};

test('the browser languages are matched in the order of the visitor, the rest gives English', () => {
  for (const [list, expected] of [
    [['ru-RU'], 'ru'],
    [['ru'], 'ru'],
    [['en-GB'], 'en'],
    [['en-US', 'en'], 'en'],
    [['pt-BR'], 'en'],
    [['uk', 'be'], 'en'],
    [['de-DE', 'ru-RU'], 'ru'],
    [['en-US', 'ru'], 'en'],
    [['RU-ru'], 'ru'],
    [[], 'en'],
    [undefined, 'en'],
    [[null, ''], 'en'],
  ]) {
    assert.equal(matchLanguage(list), expected, JSON.stringify(list));
  }
  assert.equal(FALLBACK_LANGUAGE, 'en');
});

test('a first-time visitor with a non-Russian browser goes from a Russian page to its English pair, the query and hash stay', () => {
  assert.equal(run(), '/en/');
  assert.equal(run({ url: 'https://dslkit.app/index.html' }), '/en/');
  assert.equal(run({ url: 'https://dslkit.app/pricing.html?plan=pro#faq', languages: ['de-DE'] }), '/en/pricing.html?plan=pro#faq');
  assert.equal(run({ url: 'https://dslkit.app/app/editor.html#code=abc', languages: ['pt-BR'] }), '/en/app/editor.html#code=abc');
  assert.equal(run({ languages: [], language: 'fr' }), '/en/');
  assert.equal(run({ languages: undefined, language: undefined }), '/en/');
});

test('Russian-speaking browsers stay on the Russian page, even when English is also listed later', () => {
  assert.equal(run({ languages: ['ru-RU'] }), null);
  assert.equal(run({ languages: ['ru', 'en-US'] }), null);
  assert.equal(run({ languages: ['de', 'ru'] }), null);
  assert.equal(run({ languages: ['uk'] }), '/en/');
});

test('a saved choice is stronger than the browser, both ways', () => {
  assert.equal(run({ languages: ['ru-RU'], saved: 'en' }), '/en/');
  assert.equal(run({ languages: ['en-US'], saved: 'ru' }), null);
  assert.equal(run({ languages: ['en-US'], saved: 'xx' }), '/en/');
  assert.equal(run({ languages: ['ru'], saved: '{broken' }), null);
});

test('crawlers, the English pages, other pages, other hosts and visits from the site itself are never moved', () => {
  for (const options of [
    { userAgent: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' },
    { userAgent: 'Mozilla/5.0 Chrome-Lighthouse' },
    { url: 'https://dslkit.app/en/' },
    { url: 'https://dslkit.app/en/app/editor.html' },
    { url: 'https://dslkit.app/errors/404.html' },
    { url: 'https://dslkit.app/docs/guide.html' },
    { url: 'http://localhost:5173/' },
    { referrer: 'https://dslkit.app/en/' },
    { referrer: 'https://dslkit.app/', saved: 'en' },
  ]) {
    assert.equal(run(options), null, JSON.stringify(options));
  }
  assert.equal(run({ referrer: 'https://www.google.com/' }), '/en/');
});

test('a script without a user agent or storage still works and a failure is swallowed', () => {
  assert.equal(run({ userAgent: undefined }), '/en/');
  assert.doesNotThrow(() => new Function('window', 'document', source)({}, {}));
});

test('the head script keeps the languages of utils/lang.js and sits in the head of every Russian page that has an English pair', () => {
  const [, list] = /const LANGUAGES = \[([^\]]*)\]/.exec(source);
  assert.deepEqual(
    list.split(',').map((item) => item.trim().replaceAll("'", '')),
    LANGUAGES,
  );
  assert.match(source, new RegExp(`const FALLBACK = '${FALLBACK_LANGUAGE}'`));
  const pairs = [
    ...['index', 'pricing', 'compare', 'privacy'].map((name) => ({ ru: `${name}.html`, en: `en/${name}.html`, src: 'js/lang-early.js' })),
    ...readdirSync(new URL('app/', SITE)).map((name) => ({ ru: `app/${name}`, en: `en/app/${name}`, src: '../js/lang-early.js' })),
  ];
  for (const pair of pairs) {
    const html = readFileSync(new URL(pair.ru, SITE), 'utf8');
    assert.ok(html.includes(`<script src="${pair.src}"></script>`), pair.ru);
    assert.ok(html.indexOf('lang-early.js') < html.indexOf('</head>'), pair.ru);
    assert.ok(readFileSync(new URL(pair.en, SITE), 'utf8').length > 0);
    // every page the script moves has an English pair and no page of the English tree has the script
    assert.ok(!readFileSync(new URL(pair.en, SITE), 'utf8').includes('lang-early.js'), pair.en);
  }
  assert.equal(readdirSync(join(new URL('en/app/', SITE).pathname.replace(/^\/([A-Za-z]:)/, '$1'))).length, readdirSync(new URL('app/', SITE)).length);
});

test('the language link remembers the choice, so the visitor is not moved back', () => {
  const { window } = new JSDOM('<a href="en/" hreflang="en">English</a><a href="../" hreflang="ru">Русский</a>', { url: 'https://dslkit.app/' });
  const storage = createStorage(createMemoryBackend());
  assert.equal(initLanguageDefault({ root: window.document, storage }), null);
  window.document.querySelector('[hreflang="en"]').click();
  assert.equal(storage.get('lang'), 'en');
  window.document.querySelector('[hreflang="ru"]').click();
  assert.equal(storage.get('lang'), 'ru');
});

test('the storage of the window is used when none is given', () => {
  const { window } = new JSDOM('<p></p>', { url: 'http://localhost/' });
  assert.equal(initLanguageDefault({ root: window.document }), null);
});
