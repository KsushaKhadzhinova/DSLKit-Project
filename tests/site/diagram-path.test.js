import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { initDiagramRunner } from '../../site/js/components/diagram-runner.js';

const open = (extra) => {
  const { window } = new JSDOM(`<div class="app-page--editor"><figure class="canvas">${extra}<p class="canvas__status"></p>
    <div class="canvas__remote"></div></figure><div class="code"></div></div>`);
  const memory = new Map();
  const storage = { get: (key, fallback) => memory.get(key) ?? fallback, set: (key, value) => memory.set(key, value) };
  const root = window.document;
  const runner = initDiagramRunner({ root, storage, autoRun: false, logger: { error() {} } });
  const run = async (source) => {
    root.querySelector('.code').replaceChildren(
      ...source.split('\n').map((line) => {
        const row = root.createElement('div');
        row.className = 'code__line';
        row.appendChild(root.createElement('code')).textContent = line;
        return row;
      }),
    );
    await runner.run();
    return root.querySelector('.canvas__breadcrumb')?.textContent;
  };
  return { root, run };
};

test('the path "A-0 › A0" is shown only for IDEF0, and only as deep as the diagram goes', async () => {
  const { root, run } = open('<figcaption></figcaption><nav class="canvas__breadcrumb"></nav>');
  assert.equal(await run('diagram idef0\nbox A-0 "Run shop" {\n}'), 'A-0');
  assert.equal(await run('diagram idef0\nbox A1 "Take order" {\n}'), 'A-0 › A0');
  assert.equal(await run('diagram idef0'), '');
  assert.equal(await run('diagram erd\nentity A {\n id int pk\n}'), '');
  assert.match(root.querySelector('figcaption').textContent, /ERD/);
});

test('a page without the path and the caption still draws', async () => {
  const { run } = open('');
  assert.equal(await run('diagram idef0\nbox A1 "Take order" {\n}'), undefined);
});
