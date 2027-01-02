import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { initDiagramRunner } from '../../site/js/components/diagram-runner.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const html = readFileSync('site/app/editor.html', 'utf8');

test('a big source takes the heavy path; only the newest of two runs is drawn', async () => {
  const window = new JSDOM(html, { url: 'http://localhost/' }).window;
  const storage = createStorage(createMemoryBackend());
  storage.set('settings', { 'diagram-engine': 'local' });
  const runner = initDiagramRunner({
    root: window.document,
    storage,
    api: { renderDiagram: async () => '', checkHealth: async () => ({}) },
    logger: { error() {} },
    autoRun: false,
    isOnline: () => true,
  });
  const lines = [...window.document.querySelectorAll('.code__line code')];
  const text = ['diagram dfd "Big"', 'entity A', 'process p "P"', 'flow A -> p "f"', `// ${'x'.repeat(16000)}`];
  lines.forEach((line, index) => (line.textContent = text[index] ?? ''));
  const [first, second] = await Promise.all([runner.run(), runner.run()]);
  assert.equal(first, false);
  assert.equal(second, true);
});

const makeRunner = (lang) => {
  const window = new JSDOM(html, { url: 'http://localhost/' }).window;
  const storage = createStorage(createMemoryBackend());
  storage.set('settings', { 'diagram-engine': 'local' });
  const runner = initDiagramRunner({
    root: window.document,
    storage,
    api: { renderDiagram: async () => '', checkHealth: async () => ({}) },
    logger: { error() {} },
    autoRun: false,
    isOnline: () => true,
  });
  return { window, runner, lines: [...window.document.querySelectorAll('.code__line code')] };
};

test('a source over 1 MB is not parsed or drawn and the status says why', async () => {
  const { window, runner, lines } = makeRunner();
  lines[0].textContent = 'diagram dfd "Huge"';
  lines[1].textContent = `// ${'x'.repeat(1024 * 1024)}`;
  assert.equal(await runner.run(), false);
  assert.match(window.document.querySelector('.canvas__status').textContent, /больше 1 МБ/);
});

test('a source of 200 000 characters or more is parsed through the worker path', async () => {
  const { runner, lines } = makeRunner();
  const text = ['diagram dfd "Big"', 'entity A', 'process p "P"', 'flow A -> p "f"', `// ${'x'.repeat(200000)}`];
  lines.forEach((line, index) => (line.textContent = text[index] ?? ''));
  const [first, second] = await Promise.all([runner.run(), runner.run()]);
  assert.equal(first, false);
  assert.equal(second, true);
});
