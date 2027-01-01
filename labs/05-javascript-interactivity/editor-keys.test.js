import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { EDITOR_KEYS, initEditorKeys, keysText } from '../../site/js/components/editor-keys.js';

const pages = { ru: readFileSync('site/app/editor.html', 'utf8'), en: readFileSync('site/en/app/editor.html', 'utf8') };
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test('every row has keys and both languages, and no key combination is listed twice', () => {
  const seen = new Set();
  for (const row of EDITOR_KEYS) {
    assert.equal(row.length, 4);
    assert.ok(row[1] && row[2] && row[3]);
    assert.equal(seen.has(row[1]), false, row[1]);
    seen.add(row[1]);
  }
  assert.match(keysText('en'), /Hotkeys\nGeneral:\nCtrl\+S – Save/);
  assert.match(keysText('ru'), /Горячие клавиши\nОбщие:/);
});

test('a page without the button gets no window', () => {
  const bare = new JSDOM('<!doctype html><html><body></body></html>').window;
  assert.equal(initEditorKeys({ root: bare.document }), null);
});

test('the button, ? and F1 open one window; ? in a field does not; Escape closes it', async () => {
  for (const lang of ['ru', 'en']) {
    const window = new JSDOM(pages[lang], { url: 'http://localhost/' }).window;
    const { document } = window;
    initEditorKeys({ root: document });
    const key = (target, init) => target.dispatchEvent(new window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
    const field = document.querySelector('textarea, input');
    key(field, { key: '?' });
    await tick();
    assert.equal(document.querySelector('.dialog'), null);
    key(document.body, { key: '?', ctrlKey: true });
    assert.equal(document.querySelector('.dialog'), null);
    key(document.body, { key: '?' });
    key(document.body, { key: 'F1' });
    await tick();
    assert.equal(document.querySelectorAll('.dialog').length, 1);
    assert.match(document.querySelector('.dialog__message').textContent, lang === 'ru' ? /Горячие клавиши/ : /Hotkeys/);
    key(document.body, { key: 'Escape' });
    await tick();
    assert.equal(document.querySelector('.dialog'), null);
    document.querySelector('[data-keys-list]').click();
    await tick();
    assert.equal(document.querySelectorAll('.dialog').length, 1);
  }
});
