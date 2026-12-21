import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NOTATIONS, TEMPLATES, parseDiagram, renderNotation } from '../../site/js/notations/index.js';
import { formatProblem } from '../../site/js/notations/messages.js';
import { addElement, paletteFor } from '../../site/js/utils/palette.js';

const codes = (code) => parseDiagram(code).problems.map((item) => item.code);
const LINK = /->|--|\.\.|\*--|o--/;

test('a label that the drawing does not show is reported as ignored, and a shown one is not', () => {
  const fixed = [
    ['idef5', 'isa Manager -> Employee'],
    ['uml-deployment', 'deploy app -> tomcat'],
    ['uml-package', 'import ui -> domain'],
    ['uml-usecase', 'include order -> pay'],
    ['uml-usecase', 'extend gift -> order'],
    ['gantt', 'depends design -> build'],
  ];
  fixed.forEach(([key, line]) => {
    const code = TEMPLATES[key].replace(line, `${line} "Own"`);
    assert.notEqual(code, TEMPLATES[key], line);
    assert.ok(codes(code).includes('edge-label-ignored'), line);
    assert.ok(!codes(TEMPLATES[key]).includes('edge-label-ignored'), line);
    const found = parseDiagram(code).problems.find((item) => item.code === 'edge-label-ignored');
    assert.match(formatProblem(found, 'en'), /fixed by the notation/);
    assert.match(formatProblem(found, 'ru'), /задан нотацией/);
  });
  assert.ok(!codes(TEMPLATES['uml-usecase'].replace('include order -> pay', 'link customer -> order "Own"')).includes('edge-label-ignored'));
});

test('a new label of a link reaches the drawing in every notation that accepts it without a warning', () => {
  const lost = [];
  Object.entries(TEMPLATES).forEach(([key, template]) => {
    const lines = template.split('\n');
    const known = parseDiagram(template).problems.length;
    lines.forEach((line, index) => {
      if (!LINK.test(line.replace(/"[^"]*"/g, '""')) || /^\s*(diagram|mode|path|#)/.test(line)) return;
      const edited = /"[^"]*"\s*$/.test(line) ? line.replace(/"[^"]*"\s*$/, '"ZZQ"') : `${line} "ZZQ"`;
      const code = lines.map((item, at) => (at === index ? edited : item)).join('\n');
      const model = parseDiagram(code);
      if (model.problems.length > known) return;
      if (!String(renderNotation(model)).includes('ZZQ')) lost.push(`${key}: ${line.trim()}`);
    });
  });
  assert.deepEqual(lost, []);
});

test('a place pos= is reported where the drawing does not use it, and does not become a state name', () => {
  const placed = TEMPLATES.gantt.replace(/^(task \S+ "[^"]*")/m, '$1 pos=10x10');
  assert.ok(codes(placed).includes('pos-ignored'));
  assert.ok(!codes(TEMPLATES.gantt).includes('pos-ignored'));
  const timing = TEMPLATES['uml-timing'].replace(/^(lifeline .*states .*)$/m, '$1 pos=5x5');
  const model = parseDiagram(timing);
  assert.ok(model.problems.some((item) => item.code === 'pos-ignored'));
  assert.ok(model.lifelines.every((line) => line.states.every((state) => !state.includes('pos='))));
  assert.ok(!codes(TEMPLATES['uml-timing']).includes('pos-ignored'));
  assert.match(
    formatProblem(
      model.problems.find((item) => item.code === 'pos-ignored'),
      'ru',
    ),
    /не используется/,
  );
  assert.ok(NOTATIONS.gantt && NOTATIONS['uml-timing']);
});

test('an element added to a Gantt chart is not given a place that the drawing would ignore', () => {
  const added = addElement(TEMPLATES.gantt, 'gantt', paletteFor('gantt')[0], { x: 40, y: 50 });
  assert.ok(!added.code.includes('pos='));
  assert.ok(!codes(added.code).includes('pos-ignored'));
});

test('a pos= in the middle of the states of a lifeline is not taken for a place', () => {
  const model = parseDiagram('diagram uml-timing "T"\nlifeline X "X" states Low, a pos=1 b');
  assert.ok(!model.problems.some((item) => item.code === 'pos-ignored'));
});
