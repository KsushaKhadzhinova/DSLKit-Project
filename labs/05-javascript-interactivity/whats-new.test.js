import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initWhatsNew } from '../../site/js/components/whats-new.js';
import { WHATS_NEW } from '../../site/js/config/whats-new.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const pages = { ru: readFileSync('site/app/editor.html', 'utf8'), en: readFileSync('site/en/app/editor.html', 'utf8') };
const memory = () => createStorage(createMemoryBackend());
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test('every note has an id, a date and the same number of lines in both languages', () => {
  assert.ok(WHATS_NEW.length > 0);
  for (const entry of WHATS_NEW) {
    assert.match(entry.id, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(entry.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(entry.ru.length, entry.en.length);
    assert.ok(entry.ru.length > 0);
  }
});

test('a page without the button or without notes gets no window', () => {
  const bare = new JSDOM('<!doctype html><html><body></body></html>').window;
  assert.equal(initWhatsNew({ root: bare.document, storage: memory() }), null);
  const window = new JSDOM(pages.ru).window;
  assert.equal(initWhatsNew({ root: window.document, storage: memory(), notes: [] }), null);
});

test('the button is marked until the notes are read, the window lists them in the language of the page', async () => {
  for (const lang of ['ru', 'en']) {
    const storage = memory();
    const window = new JSDOM(pages[lang], { url: 'http://localhost/' }).window;
    const { document } = window;
    const api = initWhatsNew({ root: document, storage });
    const button = document.querySelector('[data-whats-new]');
    assert.equal(button.dataset.unseen, 'true');
    assert.equal(api.unseen(), true);
    button.click();
    await tick();
    const dialog = document.querySelector('.dialog__message').textContent;
    assert.match(dialog, lang === 'ru' ? /Что нового/ : /What's new/);
    assert.match(dialog, lang === 'ru' ? /PDF/ : /PDF/);
    assert.match(dialog, new RegExp(WHATS_NEW[0].date));
    assert.equal(button.dataset.unseen, 'false');
    assert.equal(storage.get('whats-new-seen'), WHATS_NEW[0].id);
    document.querySelector('.dialog__actions button').click();
    await tick();
    assert.equal(document.querySelector('.dialog'), null);
    const again = new JSDOM(pages[lang], { url: 'http://localhost/' }).window;
    initWhatsNew({ root: again.document, storage });
    assert.equal(again.document.querySelector('[data-whats-new]').dataset.unseen, 'false');
  }
});

test('without storage the window still opens', async () => {
  const window = new JSDOM(pages.en, { url: 'http://localhost/' }).window;
  const api = initWhatsNew({ root: window.document });
  window.document.querySelector('[data-whats-new]').click();
  await tick();
  assert.ok(window.document.querySelector('.dialog'));
  assert.equal(api.unseen(), true);
});
