import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NOTATIONS, TEMPLATES, TEMPLATES_RU, formatProblem, generate, parseDiagram, renderNotation } from '../../site/js/notations/index.js';

const codes = (source) =>
  parseDiagram(source)
    .problems.filter((item) => item.severity !== 'info')
    .map((item) => `${item.severity}:${item.code}`);

const MAP = [
  'diagram bsc',
  'goal f1 "F" perspective=finance',
  'goal c1 "C" perspective=customer',
  'measure m1 "M1" type=lag',
  'measure m2 "M2" type=lead',
  'influence c1 -> f1 weight=2',
  'measuredby f1 -> m1',
  'measuredby c1 -> m2',
].join('\n');
const without = (line) =>
  MAP.split('\n')
    .filter((text) => text !== line)
    .join('\n');

test('the balanced scorecard is registered, both templates are clean, it draws and exports to three formats', () => {
  assert.ok(NOTATIONS.bsc.name.ru && NOTATIONS.bsc.name.en && NOTATIONS.bsc.short);
  [TEMPLATES.bsc, TEMPLATES_RU.bsc].forEach((source) => {
    assert.deepEqual(codes(source), []);
    const model = parseDiagram(source);
    assert.equal(model.notation, 'bsc');
    assert.match(renderNotation(model), /^<svg /);
    ['graphviz', 'mermaid', 'plantuml'].forEach((format) => assert.ok(generate(model, format).length > 20, format));
  });
  assert.deepEqual(codes(MAP), []);
  assert.deepEqual(codes('diagram bsc "Empty"'), []);
});

test('the strength of an influence sets the thickness of its arrow', () => {
  const width = (weight) =>
    /stroke-width="([\d.]+)"/.exec(
      renderNotation(parseDiagram(MAP.replace('weight=2', weight)))
        .split('<path')
        .find((part) => part.includes('marker-end')),
    )[1];
  assert.equal(width('weight=0.25'), '1.5');
  assert.ok(Number(width('weight=4')) > Number(width('weight=1')));
  assert.equal(width('foo=1'), '1.5');
});

test('a goal needs a known perspective, a measure needs a type and a goal', () => {
  assert.ok(codes(MAP.replace('perspective=finance', 'perspective=money')).includes('error:bsc-perspective'));
  assert.ok(codes(MAP.replace(' perspective=customer', '')).includes('error:bsc-perspective'));
  assert.ok(codes(MAP.replace('type=lag', 'type=slow')).includes('error:bsc-measure-type'));
  assert.ok(codes(MAP.replace(' type=lead', '')).includes('error:bsc-measure-type'));
  assert.deepEqual(codes(without('measuredby c1 -> m2')).sort(), ['error:bsc-measure-goal', 'warning:bsc-goal-no-measure']);
});

test('links join the right kinds and carry a known strength', () => {
  assert.ok(codes(`${MAP}\ninfluence m1 -> f1`).includes('error:bsc-edge-ends'));
  assert.ok(codes(`${MAP}\nmeasuredby m1 -> f1`).includes('error:bsc-edge-ends'));
  assert.ok(codes(MAP.replace('weight=2', 'weight=3')).includes('error:bsc-weight'));
  assert.ok(codes(MAP.replace('weight=2', 'weight')).includes('error:bsc-weight'));
  assert.ok(codes(MAP.replace('measuredby f1 -> m1', 'measuredby f1 -> m1 weight=1')).includes('error:bsc-weight'));
  assert.ok(codes(`${MAP}\ninfluence f1 -> f1`).includes('error:strict-self-loop'));
  assert.ok(codes(`${MAP}\ninfluence f1 -> c1`).includes('error:bsc-cycle'));
  assert.ok(!codes(`${MAP}\ninfluence f1 -> f1`).includes('error:bsc-cycle'));
});

test('a cause lies below its effect and the map keeps to the recommended size', () => {
  const down = codes(`${MAP}\ngoal l1 "L" perspective=learning\nmeasure m3 "M3" type=lead\nmeasuredby l1 -> m3\ninfluence f1 -> l1`);
  assert.ok(down.includes('warning:bsc-direction'));
  assert.ok(!codes(MAP).includes('warning:bsc-direction'));
  assert.ok(codes(`${MAP}\ngoal x "X" perspective=process`).includes('warning:bsc-goal-no-measure'));
  const many = ['m3', 'm4', 'm5'].map((id) => `measure ${id} "${id}" type=lead\nmeasuredby c1 -> ${id}`).join('\n');
  assert.ok(codes(`${MAP}\n${many}`).includes('warning:bsc-measures-max'));
  const goals = Array.from({ length: 26 }, (_, n) => `goal g${n} "G${n}" perspective=process\nmeasure k${n} "K${n}" type=lag\nmeasuredby g${n} -> k${n}`);
  assert.ok(codes(`diagram bsc\n${goals.join('\n')}`).includes('warning:bsc-goals-max'));
  assert.ok(!codes(`diagram bsc\n${goals.slice(0, 25).join('\n')}`).includes('warning:bsc-goals-max'));
});

test('the messages of the rules name the goal and the allowed values', () => {
  const text = (source, code) =>
    formatProblem(
      parseDiagram(source).problems.find((item) => item.code === code),
      'en',
    );
  assert.match(text(MAP.replace('perspective=finance', 'perspective=money'), 'bsc-perspective'), /Goal "f1".*finance, customer, process, learning/);
  assert.match(text(MAP.replace('weight=2', 'weight=3'), 'bsc-weight'), /0\.25, 0\.5, 1, 2, 4/);
});
