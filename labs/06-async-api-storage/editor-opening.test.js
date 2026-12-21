import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';
import { initDiagramRunner } from '../../site/js/components/diagram-runner.js';
import { initEditor } from '../../site/js/components/editor.js';
import { initEditorProjects } from '../../site/js/components/editor-projects.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const html = readFileSync('site/en/app/editor.html', 'utf8');

test('the list of notations names the notation of the address, not the sample in the markup', () => {
  const window = new JSDOM(html, { url: 'http://localhost/en/app/editor.html?template=bpmn' }).window;
  const storage = createStorage(createMemoryBackend());
  initEditor({ root: window.document, storage });
  initEditorProjects({ root: window.document, storage });
  assert.equal(window.document.querySelector('[data-notation-select]').value, 'bpmn');
});

test('a page without the list of notations opens as before', () => {
  const window = new JSDOM(html, { url: 'http://localhost/en/app/editor.html?template=bpmn' }).window;
  window.document.querySelector('[data-notation-select]').remove();
  const storage = createStorage(createMemoryBackend());
  assert.notEqual(initEditorProjects({ root: window.document, storage }), null);
});

test('the sample of the markup stays hidden until the first drawing is done', async () => {
  const window = new JSDOM(html, { url: 'http://localhost/en/app/editor.html' }).window;
  const root = window.document.documentElement;
  root.classList.add('editor-booting');
  const storage = createStorage(createMemoryBackend());
  initEditor({ root: window.document, storage });
  initEditorProjects({ root: window.document, storage });
  const runner = initDiagramRunner({
    root: window.document,
    storage,
    autoRun: true,
    api: { renderDiagram: async () => ({}), checkHealth: async () => ({ ok: false }) },
  });
  await runner.run();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(root.classList.contains('editor-booting'), false);
  root.classList.add('editor-booting');
  initDiagramRunner({ root: window.document, storage, autoRun: false });
  assert.equal(root.classList.contains('editor-booting'), false);
});

test('early.js hides the sample on the editor page only, and shows it again after a few seconds if nothing else did', () => {
  const run = (pathname) => {
    const classes = new Set();
    let timer = null;
    vm.runInNewContext(readFileSync('site/js/early.js', 'utf8'), {
      document: { documentElement: { dataset: {}, classList: { add: (name) => classes.add(name), remove: (name) => classes.delete(name) } } },
      window: { matchMedia: () => ({ matches: false }) },
      localStorage: { getItem: () => null },
      location: { pathname, replace() {} },
      setTimeout: (callback) => (timer = callback),
    });
    return { classes, timer };
  };
  const editor = run('/app/editor.html');
  assert.equal(editor.classes.has('editor-booting'), true);
  editor.timer();
  assert.equal(editor.classes.has('editor-booting'), false);
  assert.equal(run('/app/settings.html').classes.has('editor-booting'), false);
});

test('in the editor the notice of a new version stands above the status bar and the problems panel', () => {
  const css = readFileSync('site/css/editor.css', 'utf8');
  assert.match(css, /\.update-notice \{\s*inset-block-end: calc\(var\(--status-height\) \+ var\(--problems-height\) \+ var\(--space-3\)\);/);
});
