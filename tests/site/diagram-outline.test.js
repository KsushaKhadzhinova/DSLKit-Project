import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initDiagramRunner } from '../../site/js/components/diagram-runner.js';
import { showCode } from '../../site/js/components/code-lines.js';
import { describeStructure } from '../../site/js/utils/node-description.js';
import { TEMPLATES } from '../../site/js/notations/index.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

test('the structure lists the counts, every element with its place inside a container, and its connections (T042)', () => {
  const model = {
    title: 'Shop',
    nodes: [
      { id: 'p', label: 'Pool' },
      { id: 'a', label: 'A', attrs: { pool: 'p' } },
      { id: 'b', label: 'B', attrs: { lane: 'zzz' } },
      { id: 'c', label: ' ' },
    ],
    edges: [{ from: 'a', to: 'b' }],
  };
  const en = describeStructure(model, 'en');
  assert.equal(en[0], 'Diagram: Shop. Elements: 4, connections: 1.');
  assert.match(en[2], /^2\. A\. Inside: Pool\. Connections: outgoing: to B\.$/);
  assert.match(en[3], /Inside: zzz\./);
  assert.match(en[4], /^4\. c\. Connections: no connections\.$/);
  assert.equal(describeStructure({ boxes: [{ id: 'A1', name: 'Make' }] }, 'ru')[0], 'Диаграмма. Элементов: 1, связей: 0.');
  assert.equal(describeStructure({}).length, 1);
});

for (const lang of ['ru', 'en']) {
  test(`the page has a hidden region and a button that moves the focus to it (${lang})`, async () => {
    const file = lang === 'ru' ? 'site/app/editor.html' : 'site/en/app/editor.html';
    const { document } = new JSDOM(readFileSync(file, 'utf8'), { url: 'http://localhost/' }).window;
    const runner = initDiagramRunner({
      root: document,
      storage: createStorage(createMemoryBackend()),
      logger: { error() {} },
      autoRun: false,
      isOnline: () => true,
    });
    showCode(document, document.querySelector('.code__lines'), TEMPLATES.idef0);
    await runner.run();
    const region = document.querySelector('.canvas__outline');
    assert.ok(region.classList.contains('visually-hidden'));
    assert.ok(region.querySelectorAll('p').length > 1);
    assert.match(region.firstChild.textContent, lang === 'ru' ? /^Диаграмма/ : /^Diagram/);
    document.querySelector('.canvas__describe').click();
    assert.equal(document.activeElement, region);
  });
}

test('a page without the region still runs', async () => {
  const { document } = new JSDOM(readFileSync('site/app/editor.html', 'utf8'), { url: 'http://localhost/' }).window;
  document.querySelector('.canvas__describe').remove();
  const runner = initDiagramRunner({
    root: document,
    storage: createStorage(createMemoryBackend()),
    logger: { error() {} },
    autoRun: false,
    isOnline: () => true,
  });
  showCode(document, document.querySelector('.code__lines'), TEMPLATES.idef0);
  assert.equal(await runner.run(), true);
});

test('a page without the region but with the button still runs', async () => {
  const { document } = new JSDOM(readFileSync('site/app/editor.html', 'utf8'), { url: 'http://localhost/' }).window;
  document.querySelector('.canvas__outline').remove();
  const runner = initDiagramRunner({
    root: document,
    storage: createStorage(createMemoryBackend()),
    logger: { error() {} },
    autoRun: false,
    isOnline: () => true,
  });
  showCode(document, document.querySelector('.code__lines'), TEMPLATES.idef0);
  assert.equal(await runner.run(), true);
});
