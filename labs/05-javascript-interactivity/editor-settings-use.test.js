import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initCodeComplete } from '../../site/js/components/code-complete.js';
import { initCodeInput } from '../../site/js/components/code-input.js';
import { initEditor } from '../../site/js/components/editor.js';
import { initTheme } from '../../site/js/components/theme.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const memory = () => createStorage(createMemoryBackend());
const editorPage = () => new JSDOM(readFileSync('site/app/editor.html', 'utf8'), { url: 'http://localhost/', pretendToBeVisual: true }).window;

test('the editor uses the settings of the settings page: size, line numbers, grid and autocomplete', () => {
  const storage = memory();
  storage.set('settings', { 'code-font-size': '16', 'line-numbers': false, 'canvas-grid': 'lines', autocomplete: 'off' });
  const { document } = editorPage();
  initEditor({ root: document, storage });
  const page = document.querySelector('.app-page--editor');
  assert.equal(page.style.getPropertyValue('--code-size'), '16px');
  assert.equal(page.dataset.lineNumbers, 'off');
  assert.equal(page.dataset.grid, 'lines');
  assert.equal(page.dataset.autocomplete, 'off');
});

test('without settings, or with strange ones, the editor keeps its defaults', () => {
  for (const settings of [{}, { 'code-font-size': '99', 'line-numbers': true, 'canvas-grid': 'x', autocomplete: 'first-char' }]) {
    const storage = memory();
    storage.set('settings', settings);
    const { document } = editorPage();
    initEditor({ root: document, storage });
    const page = document.querySelector('.app-page--editor');
    assert.equal(page.style.getPropertyValue('--code-size'), '');
    assert.equal(page.dataset.lineNumbers, undefined);
    assert.equal(page.dataset.grid, undefined);
    assert.equal(page.dataset.autocomplete, undefined);
  }
});

test('with autocomplete off typing opens no list', () => {
  const window = editorPage();
  const { document } = window;
  initCodeInput({ root: document, setTimer: () => 0, clearTimer: () => {} });
  const api = initCodeComplete({ root: document });
  document.querySelector('.app-page--editor').dataset.autocomplete = 'off';
  const input = document.querySelector('.code__input');
  input.value = 'diagram bpmn\nin';
  input.setSelectionRange(15, 15);
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.equal(api.isOpen(), false);
});

test('a refused write of the theme is told, the theme still changes for the page', () => {
  const window = new JSDOM(readFileSync('site/app/docs.html', 'utf8'), { url: 'http://localhost/' }).window;
  const { document } = window;
  const storage = { ...memory(), set: () => false };
  storage.get = memory().get;
  const kinds = [];
  document.addEventListener('dslkit:toast', (event) => kinds.push(event.detail.kind));
  initTheme({ root: document, storage });
  document.querySelector('[data-theme-switch]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(document.documentElement.dataset.theme, 'dark');
  assert.deepEqual(kinds, ['error', 'info']);
});

test('a toast stands above the bottom menu bar of a phone and the editor menu stays inside a short window', () => {
  const css = (name) => readFileSync(`site/css/${name}`, 'utf8');
  assert.match(
    css('phone.css'),
    /body\.app-page:not\(\.app-page--editor\) \.toasts \{\s*inset-block-end: calc\(var\(--target-size-small\) \+ var\(--space-4\)/,
  );
  assert.match(css('editor.css'), /max-height: calc\(100dvh - var\(--toolbar-height\) - var\(--space-4\) - var\(--space-3\)\)/);
  assert.match(css('orientation.css'), /max-height: calc\(100dvh - var\(--toolbar-height\) - var\(--space-4\) - var\(--space-3\)\)/);
});
