import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { declaredNames, matrixToCsv, traceMatrix, usedInOthers } from '../../site/js/utils/trace-matrix.js';
import { initTracePanel } from '../../site/js/components/trace-panel.js';
import { initEditorProperties } from '../../site/js/components/editor-properties.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';
import { showCode } from '../../site/js/components/code-lines.js';
import { createProjectStore } from '../../site/js/storage/projects.js';

const A = { id: 'a', title: 'Process', source: 'diagram dfd "A"\nprocess pay "Pay"\nprocess ship "Ship"\nflow pay -> ship\n# note x\n' };
const B = { id: 'b', title: 'Data, "B"', source: 'diagram erd "B"\nentity Pay "=x"\nentity Own\nrelationship Pay -> Own\n' };
const C = { id: 'c', title: 'C', source: 'diagram dfd "C"\nprocess ship\nflow ship -> ship\n' };

test('declaredNames reads identifiers once, skipping header, comments, links and quoted text', () => {
  assert.deepEqual(declaredNames(A.source), ['pay', 'ship']);
  assert.deepEqual(declaredNames('process p\nprocess P\n// x\n\n'), ['p']);
  assert.deepEqual(declaredNames(''), []);
});

test('usedInOthers skips the open diagram and prefers a declaration', () => {
  assert.deepEqual(usedInOthers([A, B, C], 'a', 'pay'), [{ id: 'b', title: 'Data, "B"', role: 'declaration', line: 2 }]);
  assert.deepEqual(usedInOthers([A, B], 'a', 'nothing'), []);
  const user = { id: 'u', title: 'U', source: 'flow ship -> z' };
  assert.equal(usedInOthers([user], null, 'ship')[0].role, 'use');
});

test('traceMatrix keeps elements met in two diagrams and sorts them', () => {
  const matrix = traceMatrix([A, B, C]);
  assert.deepEqual(
    matrix.rows.map((row) => [row.name, row.cells]),
    [
      ['pay', ['declaration', 'declaration', '']],
      ['ship', ['declaration', '', 'declaration']],
    ],
  );
  assert.deepEqual(traceMatrix([A]).rows, []);
  const used = traceMatrix([A, { id: 'd', title: 'D', source: 'flow ship -> pay' }]);
  assert.deepEqual(used.rows[0].cells, ['declaration', 'use']);
});

test('CSV quotes cells and neutralises formulas', () => {
  const csv = matrixToCsv({ diagrams: [{ title: 'Data, "B"' }, { title: '=1' }], rows: [{ name: 'p', cells: ['declaration', 'use'] }] });
  assert.equal(csv, 'Element,"Data, ""B""",\'=1\r\np,D,U');
  assert.equal(matrixToCsv({ diagrams: [], rows: [{ name: 'p', cells: ['zz'] }] }, 'E'), 'E\r\np,');
});

const page = (path) => new JSDOM(readFileSync(path, 'utf8'), { url: 'http://localhost/app/dashboard.html' }).window;
const filled = () => {
  const storage = createStorage(createMemoryBackend());
  const store = createProjectStore({ storage, unlimited: true });
  for (const item of [A, B, C]) store.save({ title: item.title, notation: 'dfd', source: item.source });
  return storage;
};

for (const [path, head, none] of [
  ['site/app/dashboard.html', 'Элемент', 'Общих элементов'],
  ['site/en/app/dashboard.html', 'Element', 'No shared'],
]) {
  test(`trace panel ${path} shows the matrix and saves CSV`, () => {
    const window = page(path);
    const { document } = window;
    const saved = [];
    const none1 = initTracePanel({ root: document, storage: createStorage(createMemoryBackend()), save: (...args) => saved.push(args) });
    none1.render();
    assert.ok(document.querySelector('[data-trace-body]').textContent.startsWith(none));
    assert.equal(document.querySelector('[data-trace-csv]').disabled, true);
    const panel = initTracePanel({ root: document, storage: filled(), save: (...args) => saved.push(args) });
    panel.render();
    assert.equal(document.querySelector('.trace__table th').textContent, head);
    assert.equal(document.querySelectorAll('.trace__table tbody tr').length, 2);
    document.querySelector('#trace-panel').open = true;
    document.querySelector('#trace-panel').dispatchEvent(new window.Event('toggle'));
    document.querySelector('[data-trace-csv]').click();
    assert.equal(saved[0][1], 'traceability-matrix.csv');
  });
}

test('trace panel is absent without its markup', () => {
  assert.equal(initTracePanel({ root: new JSDOM('<body></body>').window.document }), null);
});

test('properties list other diagrams that name the element, in both languages', () => {
  ['site/app/editor.html', 'site/en/app/editor.html'].forEach((file, index) => {
    const { document, CustomEvent } = new JSDOM(readFileSync(file, 'utf8'), { url: 'http://localhost/app/editor.html?p=none' }).window;
    showCode(document, document.querySelector('.code__lines'), 'diagram dfd "T"\nprocess ship "S"\n');
    initEditorProperties({ root: document, storage: filled() });
    document.querySelector('.app-page--editor').dispatchEvent(new CustomEvent('dslkit:pick', { bubbles: true, detail: { id: 'ship' } }));
    const links = [...document.querySelectorAll('.props__used-link')].slice(1);
    assert.equal(links.length, 2);
    assert.match(links[0].getAttribute('href'), /^editor\.html\?p=.+#line-2$/);
    assert.match(links[0].textContent, index === 0 ? /^В диаграмме «/ : /^In the diagram "/);
  });
});
