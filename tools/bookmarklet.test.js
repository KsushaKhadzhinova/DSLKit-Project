import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';
import { bookmarkletCode, bookmarkletUrl, editorLink, packSource, siteOrigin } from './bookmarklet.js';
import { codeFromHash } from '../site/js/components/editor-actions.js';

const SRC = 'diagram uml sequence "Заказ"\nparticipant A\nA -> B : привет';

const run = (code, { selection = '', blocks = [] } = {}) => {
  const calls = { alerts: [], opened: [] };
  const sandbox = {
    document: { querySelectorAll: () => blocks },
    window: { getSelection: () => selection, open: (...args) => calls.opened.push(args) },
    alert: (message) => calls.alerts.push(message),
    btoa: (text) => Buffer.from(text, 'latin1').toString('base64'),
    unescape,
    encodeURIComponent,
    String,
  };
  vm.runInNewContext(code, sandbox);
  return calls;
};

test('siteOrigin accepts https and local http only', () => {
  assert.equal(siteOrigin(), 'https://dslkit.app');
  assert.equal(siteOrigin('https://dslkit.app/x?y=1'), 'https://dslkit.app');
  assert.equal(siteOrigin('http://localhost:8080/a'), 'http://localhost:8080');
  assert.equal(siteOrigin('http://127.0.0.1:3000'), 'http://127.0.0.1:3000');
  assert.equal(siteOrigin('http://example.com'), null);
  assert.equal(siteOrigin('javascript:alert(1)'), null);
  assert.equal(siteOrigin('not a url'), null);
});

test('packSource matches the editor and refuses a long text', () => {
  assert.equal(codeFromHash(`#s=${packSource(SRC)}`), SRC);
  assert.equal(packSource('x'.repeat(5000)), null);
});

test('editorLink points to the editor of the language and carries the code', () => {
  const ru = editorLink(SRC, { lang: 'ru' });
  assert.match(ru, /^https:\/\/dslkit\.app\/app\/editor\.html#s=/);
  assert.equal(codeFromHash(new URL(ru).hash), SRC);
  assert.match(editorLink(SRC), /^https:\/\/dslkit\.app\/en\/app\/editor\.html#s=/);
  assert.equal(editorLink(SRC, { origin: 'http://evil.example' }), null);
  assert.equal(editorLink('x'.repeat(5000)), null);
});

test('the bookmarklet opens the editor with the selected code', () => {
  const calls = run(bookmarkletCode({ lang: 'ru' }), { selection: ` ${SRC} ` });
  assert.equal(calls.alerts.length, 0);
  const [[url, target, features]] = calls.opened;
  assert.equal(target, '_blank');
  assert.equal(features, 'noopener');
  assert.equal(codeFromHash(new URL(url).hash), SRC);
  assert.ok(url.startsWith('https://dslkit.app/app/editor.html#s='));
});

test('without a selection it takes the first block that starts with a header', () => {
  const blocks = [{ textContent: 'npm test' }, { value: `${SRC}\n` }, { textContent: 'diagram idef0' }];
  const calls = run(bookmarkletCode(), { selection: 'some other text', blocks });
  assert.equal(codeFromHash(new URL(calls.opened[0][0]).hash), SRC);
  assert.ok(calls.opened[0][0].startsWith('https://dslkit.app/en/app/'));
  const empty = run(bookmarkletCode(), { blocks: [{}] });
  assert.equal(empty.opened.length, 0);
});

test('it explains itself when there is no code or the code is too long', () => {
  const none = run(bookmarkletCode({ lang: 'ru' }));
  assert.match(none.alerts[0], /выделите/);
  assert.equal(none.opened.length, 0);
  const long = run(bookmarkletCode(), { selection: `diagram x\n${'a'.repeat(6000)}` });
  assert.match(long.alerts[0], /too long/);
  assert.equal(long.opened.length, 0);
});

test('the address is a javascript link that holds no network call or script loading', () => {
  const url = bookmarkletUrl({ origin: 'http://localhost:8080' });
  assert.equal(url.slice(0, 11), 'javascript:');
  const code = decodeURIComponent(url.slice('javascript:'.length));
  assert.equal(code, bookmarkletCode({ origin: 'http://localhost:8080' }));
  assert.doesNotMatch(code, /eval|fetch|XMLHttpRequest|createElement|innerHTML|import\(/);
  assert.equal(bookmarkletUrl({ origin: 'ftp://x' }), null);
  assert.equal(bookmarkletCode({ origin: 'ftp://x' }), null);
});
