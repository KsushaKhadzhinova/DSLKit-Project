import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { initLanguageDefault } from '../../site/js/components/language-default.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const html = '<a href="en/" hreflang="en">English</a><a href="../" hreflang="ru">Русский</a>';
const setup = ({ url = 'https://dslkit.app/', languages = ['en-US'], referrer = '', stored = null } = {}) => {
  const { window } = new JSDOM(html, referrer ? { url, referrer } : { url });
  Object.defineProperty(window.navigator, 'languages', { value: languages, configurable: true });
  const storage = createStorage(createMemoryBackend());
  if (stored) storage.set('lang', stored);
  const moved = [];
  const result = initLanguageDefault({ root: window.document, storage, navigate: (target) => moved.push(target) });
  return { window, storage, moved, result };
};

test('a first-time visitor with a non-Russian browser goes from a Russian page to its English pair, the query and hash stay', () => {
  assert.deepEqual(setup().moved, ['/en/']);
  assert.deepEqual(setup({ url: 'https://dslkit.app/pricing.html?plan=pro#faq', languages: ['de-DE'] }).moved, ['/en/pricing.html?plan=pro#faq']);
  assert.equal(setup({ url: 'https://dslkit.app/index.html' }).result, '/en/');
});

test('Russian-speaking browsers, a saved choice, a visit from the site itself, other pages and other hosts are not moved', () => {
  for (const options of [
    { languages: ['ru-RU'] },
    { languages: ['uk'] },
    { stored: 'ru' },
    { referrer: 'https://dslkit.app/en/' },
    { url: 'https://dslkit.app/en/' },
    { url: 'https://dslkit.app/app/editor.html' },
    { url: 'http://localhost:5173/' },
  ]) {
    const { moved, result } = setup(options);
    assert.deepEqual(moved, [], JSON.stringify(options));
    assert.equal(result, null);
  }
});

test('the language link remembers the choice, so the visitor is not moved back', () => {
  const { window, storage } = setup({ languages: ['ru'] });
  window.document.querySelector('[hreflang="en"]').click();
  assert.equal(storage.get('lang'), 'en');
});

test('the browser language is read from navigator.language when there is no list', () => {
  const { window } = new JSDOM(html, { url: 'https://dslkit.app/' });
  Object.defineProperty(window.navigator, 'languages', { value: undefined, configurable: true });
  const moved = [];
  initLanguageDefault({ root: window.document, storage: createStorage(createMemoryBackend()), navigate: (target) => moved.push(target) });
  assert.deepEqual(moved, ['/en/']);
  Object.defineProperty(window.navigator, 'language', { value: undefined, configurable: true });
  Object.defineProperty(window.navigator, 'languages', { value: undefined, configurable: true });
  assert.equal(initLanguageDefault({ root: window.document, storage: createStorage(createMemoryBackend()), navigate: () => moved.push('x') }), null);
});

test('without a navigate function the page is replaced through location.replace', () => {
  const replaced = [];
  const view = {
    location: { origin: 'https://dslkit.app', pathname: '/compare.html', search: '', hash: '', replace: (url) => replaced.push(url) },
    navigator: { languages: ['fr'] },
  };
  initLanguageDefault({ root: { defaultView: view, referrer: '', querySelectorAll: () => [] }, storage: createStorage(createMemoryBackend()) });
  assert.deepEqual(replaced, ['/en/compare.html']);
});

test('the storage of the window is used when none is given', () => {
  const { window } = new JSDOM(html, { url: 'http://localhost/' });
  assert.equal(initLanguageDefault({ root: window.document }), null);
});
