import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { showCode } from '../../site/js/components/code-lines.js';
import { initEditorTools } from '../../site/js/components/editor-tools.js';
import { initEditor } from '../../site/js/components/editor.js';
import { createModelPanel } from '../../site/js/components/model-panel.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const NL = String.fromCharCode(10);
const src = (...lines) => lines.join(NL);
const DAG = src('diagram dag "T"', 'task a "A"', 'task b "B"', 'task c "C"', 'depend a -> b', 'depend b -> c');
const CYCLE = src('diagram dag "T"', 'task a "A"', 'task b "B"', 'depend a -> b', 'depend b -> a');
const pages = { ru: readFileSync('site/app/editor.html', 'utf8'), en: readFileSync('site/en/app/editor.html', 'utf8') };
const bare = () => new JSDOM('<!doctype html><html><body></body></html>').window.document;

test('the shell is small: nothing is loaded until the first refresh, then the metrics are drawn from the real chunk', async () => {
  const root = bare();
  const panel = createModelPanel({ root, lang: 'ru', getCode: () => DAG });
  assert.equal(panel.loaded(), false);
  assert.equal(panel.node.getAttribute('aria-labelledby'), 'model-panel-heading');
  assert.equal(panel.node.querySelector('h2').textContent, 'Модель диаграммы');
  const pending = panel.refresh();
  assert.equal(panel.node.querySelector('.model-panel__body').getAttribute('aria-busy'), 'true');
  assert.match(panel.node.textContent, /Загрузка/);
  assert.equal(await pending, true);
  assert.equal(panel.loaded(), true);
  const body = panel.node.querySelector('.model-panel__body');
  assert.equal(body.hasAttribute('aria-busy'), false);
  assert.equal(panel.node.querySelectorAll('.model-panel__metric').length, 9);
  assert.match(panel.node.querySelector('[role=status]').textContent, /Элементов: 3, связей: 2, глубина: 2/);
  assert.equal(panel.node.querySelector('.model-panel__note'), null);
});

test('a second refresh redraws for the new code without loading again', async () => {
  const root = bare();
  let code = DAG;
  let loads = 0;
  const real = await import('../../site/js/components/model-panel-view.js');
  const panel = createModelPanel({
    root,
    lang: 'en',
    getCode: () => code,
    loadView: async () => {
      loads += 1;
      return real;
    },
  });
  await panel.refresh();
  code = CYCLE;
  await panel.refresh();
  assert.equal(loads, 1);
  assert.match(panel.node.querySelector('[role=status]').textContent, /Elements: 2, links: 2, depth: 0/);
  assert.match(panel.node.textContent, /form a cycle/);
});

test('a chunk that does not load shows an alert with a Retry button, and Retry draws the panel', async () => {
  const root = bare();
  root.body.append(root.createElement('div'));
  let attempts = 0;
  const real = await import('../../site/js/components/model-panel-view.js');
  const panel = createModelPanel({
    root,
    lang: 'en',
    getCode: () => DAG,
    getVersions: () => [],
    loadView: async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('offline');
      return real;
    },
  });
  root.body.append(panel.node);
  assert.equal(await panel.refresh(), false);
  assert.equal(panel.loaded(), false);
  const alert = panel.node.querySelector('[role=alert]');
  assert.match(alert.textContent, /could not be loaded/);
  assert.equal(panel.node.querySelector('.model-panel__body').hasAttribute('aria-busy'), false);
  const retry = panel.node.querySelector('button');
  assert.equal(root.activeElement, retry);
  retry.click();
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(panel.loaded(), true);
  assert.equal(panel.node.querySelector('[role=alert]'), null);
});

test('errors in the code are announced next to the numbers', async () => {
  const root = bare();
  const panel = createModelPanel({ root, lang: 'ru', getCode: () => src('diagram dag "T"', 'task a "A"', 'depend a -> zz') });
  await panel.refresh();
  assert.match(panel.node.textContent, /В коде есть ошибки/);
});

for (const lang of ['ru', 'en']) {
  test(`the tab "Model" of the ${lang} editor opens the panel and shows the metrics of the code`, async () => {
    const { document } = new JSDOM(pages[lang], { url: 'http://localhost/' }).window;
    const storage = createStorage(createMemoryBackend());
    initEditor({ root: document, storage, setTimer: () => 0, clearTimer: () => {} });
    const tools = initEditorTools({ root: document, storage });
    const $ = (selector) => document.querySelector(selector);
    showCode(document, $('.code__lines'), DAG);
    const tab = $('[data-problems-tab="model"]');
    assert.ok(tab.getAttribute('aria-label'));
    assert.equal($('.model-panel').hidden, true);
    tab.click();
    assert.equal($('.model-panel').hidden, false);
    assert.equal(tab.getAttribute('aria-pressed'), 'true');
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(document.querySelectorAll('.model-panel__metric').length, 9);
    tools.selectTab('problems');
    assert.equal($('.model-panel').hidden, true);
  });
}

test('the simulation in the tab "Model" marks the nodes with tokens on the canvas', async () => {
  const { document } = new JSDOM(pages.en, { url: 'http://localhost/' }).window;
  initEditor({ root: document, storage: createStorage(createMemoryBackend()), setTimer: () => 0, clearTimer: () => {} });
  initEditorTools({ root: document, storage: createStorage(createMemoryBackend()) });
  showCode(document, document.querySelector('.code__lines'), src('diagram bpmn "x"', 'start s', 'task a "A"', 'end e', 'flow s -> a', 'flow a -> e'));
  const canvas = document.createElement('svg');
  ['s', 'a', 'e'].forEach((id) => {
    const node = document.createElement('g');
    node.className = 'notation__node';
    node.dataset.id = id;
    canvas.append(node);
  });
  document.body.append(canvas);
  document.querySelector('[data-problems-tab="model"]').click();
  for (let tries = 0; tries < 200 && !document.querySelector('.simulation__bar'); tries += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  const marked = (name) => [...document.querySelectorAll(`.notation__node--${name}`)].map((node) => node.dataset.id);
  assert.deepEqual(marked('token'), ['a']);
  document.querySelector('.simulation__bar button').click();
  assert.deepEqual(marked('token'), ['e']);
  assert.deepEqual(marked('fired'), ['a']);
});
