import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NOTATIONS, TEMPLATES, TEMPLATES_RU, formatProblem, generate, parseDiagram, renderNotation } from '../../site/js/notations/index.js';

const codes = (source) =>
  parseDiagram(source)
    .problems.filter((item) => item.severity !== 'info')
    .map((item) => `${item.severity}:${item.code}`);
const TREE = 'diagram wbs\nproject 1\ndeliverable 1.1\nwork 1.1.1\nwork 1.1.2\ncontains 1 -> 1.1\ncontains 1.1 -> 1.1.1\ncontains 1.1 -> 1.1.2';

test('WBS is registered, its templates are clean in both languages, it draws and exports to three formats', () => {
  assert.ok(NOTATIONS.wbs.name.ru && NOTATIONS.wbs.name.en && NOTATIONS.wbs.short);
  [TEMPLATES.wbs, TEMPLATES_RU.wbs].forEach((source) => {
    assert.deepEqual(codes(source), []);
    const model = parseDiagram(source);
    assert.equal(model.notation, 'wbs');
    assert.match(renderNotation(model), /^<svg /);
    ['graphviz', 'mermaid', 'plantuml'].forEach((format) => assert.ok(generate(model, format).length > 20, format));
  });
});

test('a WBS has one root, one parent per block, no loops and no block outside the tree', () => {
  assert.deepEqual(codes('diagram wbs "Empty"'), []);
  assert.ok(codes(`${TREE}\nproject 2`).includes('error:wbs-top'));
  assert.ok(codes('diagram wbs\nproject a\ndeliverable b\ncontains a -> b\ncontains b -> a').includes('error:wbs-top'));
  assert.ok(codes(`${TREE}\ndeliverable 1.2\nwork 1.2.1\ncontains 1 -> 1.2\ncontains 1.2 -> 1.2.1\ncontains 1.1 -> 1.2.1`).includes('error:wbs-parent'));
  assert.ok(codes(`${TREE}\ncontains 1.1.1 -> 1.1`).includes('error:wbs-cycle'));
  assert.ok(
    codes('diagram wbs\nproject a\ndeliverable b\ndeliverable c\ndeliverable d\ncontains a -> b\ncontains c -> d\ncontains d -> c').includes(
      'error:wbs-unreachable',
    ),
  );
  assert.ok(codes('diagram wbs\nproject a\ndeliverable x\ncontains a -> x\ncontains x -> x').includes('error:strict-self-loop'));
});

test('a work package is a leaf, a block is cut into at least two parts and a deliverable ends in work packages', () => {
  assert.ok(codes(`${TREE}\nwork 1.1.1.1\ncontains 1.1.1 -> 1.1.1.1`).includes('warning:wbs-package-parts'));
  assert.ok(codes('diagram wbs\nproject 1\nwork 1.1\ncontains 1 -> 1.1').includes('warning:wbs-single-part'));
  assert.ok(codes('diagram wbs\nproject 1\ndeliverable 1.1\ndeliverable 1.2\ncontains 1 -> 1.1\ncontains 1 -> 1.2').includes('warning:wbs-open-leaf'));
});

test('effort is a number and the parts add up to the whole (the 100% rule)', () => {
  const with_ = (root, a, b) => `diagram wbs\nproject 1${root}\nwork 1.1${a}\nwork 1.2${b}\ncontains 1 -> 1.1\ncontains 1 -> 1.2`;
  assert.deepEqual(codes(with_(' effort=10', ' effort=4', ' effort=6')), []);
  assert.deepEqual(codes(with_(' effort=1', ' effort=0.4', ' effort=0.6')), []);
  const off = parseDiagram(with_(' effort=10', ' effort=4', ' effort=5'));
  assert.match(
    formatProblem(
      off.problems.find((item) => item.code === 'wbs-sum'),
      'en',
    ),
    /add up to 9, its effort is 10/,
  );
  assert.deepEqual(codes(with_(' effort=10', ' effort=4', '')), []);
  assert.deepEqual(codes(with_('', ' effort=4', ' effort=5')), []);
  assert.ok(codes(with_(' effort=lots', '', '')).includes('error:wbs-number'));
  assert.ok(codes(with_(' effort', '', '')).includes('error:wbs-number'));
});

test('a code continues the code of its parent, a name that is not a code is left alone', () => {
  assert.ok(codes(`${TREE}\nwork 1.2.1\ncontains 1.1 -> 1.2.1`).includes('warning:wbs-code'));
  assert.ok(codes(`${TREE}\nwork 2.9\ncontains 1.1 -> 2.9`).includes('warning:wbs-code'));
  assert.deepEqual(codes('diagram wbs\nproject 0\nwork 1\nwork 2\ncontains 0 -> 1\ncontains 0 -> 2'), []);
  assert.deepEqual(codes('diagram wbs\nproject site\nwork front\nwork back\ncontains site -> front\ncontains site -> back'), []);
  assert.deepEqual(codes('diagram wbs\nproject site\nwork 1.1\nwork 1.2\ncontains site -> 1.1\ncontains site -> 1.2'), []);
});
