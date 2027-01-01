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
