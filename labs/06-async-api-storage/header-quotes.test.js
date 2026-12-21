import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TEMPLATES, parseDiagram, renderNotation } from '../../site/js/notations/index.js';
import { renameElement } from '../../site/js/utils/palette.js';
import { parseDsl } from '../../site/js/utils/dataParser.js';

test('quotes inside the title of the header do not turn the diagram into an untitled IDEF0', () => {
  const inner = 'My "quoted" title';
  assert.equal(parseDiagram(`diagram idef0 "${inner}"\nbox A1 "x" {\n}`).title, inner);
  const model = parseDiagram(`diagram uml class "${inner}"\nclass A`);
  assert.equal(model.notation, 'uml-class');
  assert.equal(model.title, inner);
  const dfd = parseDiagram('diagram dfd "T"\nentity E');
  assert.equal(dfd.notation, 'dfd');
  assert.equal(dfd.title, 'T');
  assert.equal(parseDiagram('diagram dfd "Esc \\"x\\""\nentity E').title, 'Esc "x"');
  assert.equal(parseDsl(`diagram idef0 "${inner}"`).title, inner);
  assert.equal(parseDiagram('diagram erd extra "A "b""\nentity E').notation, 'erd');
});

test('an IDEF0 label with a quote, a backslash or a line break written by the canvas is read back whole', () => {
  const code = 'diagram idef0 "T"\nbox A1 "Pay \\"now\\" \\\\ then\\nship" pos=10x20 {\n input: In\n control: Rule\n output: Out\n}';
  const model = parseDiagram(code);
  assert.deepEqual(
    model.problems.filter((problem) => problem.severity === 'error'),
    [],
  );
  assert.equal(model.boxes[0].name, 'Pay "now" \\ then\nship');
  assert.equal(model.boxes[0].pos, '10x20');
  assert.equal(renameElement(code, 'A1', 'Pay "now" \\ then\nship'), code);
  assert.ok(renderNotation(model).includes('Pay'));
  const special = renameElement(TEMPLATES.idef0, 'A1', 'it\'s #1 {ok} % & <b> "x"');
  assert.deepEqual(
    parseDiagram(special).problems.filter((problem) => problem.severity === 'error'),
    [],
  );
});
