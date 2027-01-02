import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initCodeInput } from '../../site/js/components/code-input.js';
import { initEditor } from '../../site/js/components/editor.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const html = readFileSync('site/en/app/editor.html', 'utf8');
const open = (storage = createStorage(createMemoryBackend())) => {
  const window = new JSDOM(html, { url: 'http://localhost/en/app/editor.html' }).window;
  const editor = initEditor({ root: window.document, storage });
  return { window, doc: window.document, editor, storage };
};

test('the chosen view is remembered and both switches show it', () => {
  const { doc, storage } = open();
  assert.equal(doc.querySelector('.editor-main').dataset.view, 'canvas');
  doc.querySelector('.editor-segmented [data-view="code"]').click();
  assert.equal(doc.querySelector('.editor-main').dataset.view, 'code');
  assert.equal(doc.querySelector('.editor-segmented [data-view="code"]').getAttribute('aria-pressed'), 'true');
  assert.equal(doc.querySelector('.editor-segmented [data-view="canvas"]').getAttribute('aria-pressed'), 'false');
  assert.equal(doc.querySelector('.editor-bottom-nav [data-view="code"]').getAttribute('aria-pressed'), 'true');
  const reopened = new JSDOM(html, { url: 'http://localhost/en/app/editor.html' }).window;
  initEditor({ root: reopened.document, storage });
  assert.equal(reopened.document.querySelector('.editor-main').dataset.view, 'code');
});

test('a template keeps the view that is open', () => {
  const { doc, editor } = open();
  editor.showView('code');
  editor.loadTemplate('bpmn');
  assert.equal(editor.view(), 'code');
  editor.showView('canvas');
  editor.loadTemplate('erd');
  assert.equal(editor.view(), 'canvas');
});

test('the scroll of the code and of the drawing survives a change of the view', () => {
  const { doc, editor } = open();
  const drawing = doc.querySelector('.canvas__remote');
  const code = doc.querySelector('.code textarea');
  // jsdom does not scroll, so the scroll offsets are plain fields here.
  const main = doc.querySelector('.editor-main');
  for (const [node, shown] of [
    [drawing, 'canvas'],
    [code, 'code'],
  ]) {
    // A pane that is hidden has no size.
    Object.defineProperty(node, 'clientHeight', { configurable: true, get: () => (main.dataset.view === shown ? 100 : 0) });
    Object.defineProperty(node, 'scrollTop', { configurable: true, writable: true, value: 0 });
    Object.defineProperty(node, 'scrollLeft', { configurable: true, writable: true, value: 0 });
  }
  editor.showView('canvas');
  drawing.scrollTop = 40;
  drawing.scrollLeft = 7;
  editor.showView('code');
  drawing.scrollTop = 0;
  drawing.scrollLeft = 0;
  code.scrollTop = 25;
  editor.showView('canvas');
  assert.equal(drawing.scrollTop, 40);
  assert.equal(drawing.scrollLeft, 7);
  editor.showView('code');
  assert.equal(code.scrollTop, 25);
});

test('a link of the problems panel and a blocked run show the code without changing the saved view', () => {
  const { window, doc, editor } = open();
  const page = doc.querySelector('.app-page--editor');
  initCodeInput({ root: doc });
  editor.showView('canvas');
  const link = doc.createElement('a');
  link.className = 'problems__location';
  link.setAttribute('href', '#line-1');
  page.append(link);
  link.click();
  assert.equal(editor.view(), 'code');
  assert.equal(doc.querySelector('.editor-bottom-nav [data-view="code"]').getAttribute('aria-pressed'), 'true');
  editor.showView('canvas');
  const run = doc.querySelector('.button--run');
  run.setAttribute('aria-disabled', 'true');
  run.click();
  assert.equal(editor.view(), 'code');
  page.dispatchEvent(new window.CustomEvent('dslkit:show-code'));
  assert.equal(editor.view(), 'code');
});
