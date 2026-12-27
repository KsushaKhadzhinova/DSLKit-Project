import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NOTATIONS, TEMPLATES, TEMPLATES_RU, formatProblem, generate, parseDiagram, renderNotation } from '../../site/js/notations/index.js';

const codes = (source) =>
  parseDiagram(source)
    .problems.filter((item) => item.severity !== 'info')
    .map((item) => `${item.severity}:${item.code}`);
const KIDS = 'node A1\nnode A2\nnode A3\ndecomposes A0 -> A1\ndecomposes A0 -> A2\ndecomposes A0 -> A3';

test('the node tree is registered, its templates are clean in both languages, it draws and exports to three formats', () => {
  assert.ok(NOTATIONS.nodetree.name.ru && NOTATIONS.nodetree.name.en && NOTATIONS.nodetree.short);
  [TEMPLATES.nodetree, TEMPLATES_RU.nodetree].forEach((source) => {
    assert.deepEqual(codes(source), []);
    const model = parseDiagram(source);
    assert.equal(model.notation, 'nodetree');
    assert.match(renderNotation(model), /^<svg /);
    ['graphviz', 'mermaid', 'plantuml'].forEach((format) => assert.ok(generate(model, format).length > 20, format));
  });
});

test('a node tree has one root, one parent per node, no loops and a context node only on top', () => {
  assert.deepEqual(codes('diagram nodetree "Empty"'), []);
  assert.deepEqual(codes(`diagram nodetree\nnode A0\n${KIDS}`), []);
  assert.deepEqual(codes('diagram nodetree\nnode A0\nnode B'), ['error:nt-top']);
  assert.ok(codes(`diagram nodetree\nnode A0\nnode X\n${KIDS}\ndecomposes X -> A3`).includes('error:nt-parent'));
  assert.ok(codes(`diagram nodetree\nnode A0\nnode lost\n${KIDS}\ndecomposes lost -> lost`).includes('error:nt-cycle'));
  assert.ok(codes('diagram nodetree\nnode A0\nnode x\nnode y\ndecomposes x -> y\ndecomposes y -> x').includes('error:nt-unreachable'));
  assert.ok(codes('diagram nodetree\ncontext top\nnode A0\ndecomposes A0 -> top').includes('error:nt-context'));
  assert.deepEqual(codes('diagram nodetree\ncontext top "A-0"\nnode A0\ndecomposes top -> A0'), []);
  const message = formatProblem(
    parseDiagram('diagram nodetree\nnode a\nnode b').problems.find((item) => item.code === 'nt-top'),
    'en',
  );
  assert.match(message, /exactly one root, there are 2/);
});

test('a decomposition has 3 to 6 boxes and the numbers continue the number of the parent', () => {
  assert.ok(codes('diagram nodetree\nnode A0\nnode A1\ndecomposes A0 -> A1').includes('warning:nt-children'));
  assert.ok(codes('diagram nodetree\nnode A0\nnode A1\nnode A2\ndecomposes A0 -> A1\ndecomposes A0 -> A2').includes('warning:nt-children'));
  const seven = [1, 2, 3, 4, 5, 6, 7].map((n) => `node A${n}\ndecomposes A0 -> A${n}`).join('\n');
  assert.ok(codes(`diagram nodetree\nnode A0\n${seven}`).includes('warning:nt-children'));
  const six = [1, 2, 3, 4, 5, 6].map((n) => `node A1${n}\ndecomposes A1 -> A1${n}`).join('\n');
  assert.deepEqual(codes(`diagram nodetree\nnode A0\nnode A1\nnode A2\nnode A3\ndecomposes A0 -> A1\ndecomposes A0 -> A2\ndecomposes A0 -> A3\n${six}`), []);
  assert.ok(
    codes(`diagram nodetree\nnode A0\nnode A1\nnode A5\n${'node A2\n'}decomposes A0 -> A1\ndecomposes A0 -> A2\ndecomposes A1 -> A5`).includes(
      'warning:nt-number',
    ),
  );
  assert.ok(
    codes('diagram nodetree\nnode A0\nnode A7\nnode A2\nnode A3\ndecomposes A0 -> A7\ndecomposes A0 -> A2\ndecomposes A0 -> A3').includes('warning:nt-number'),
  );
});
