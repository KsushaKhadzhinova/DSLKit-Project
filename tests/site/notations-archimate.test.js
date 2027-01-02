import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NOTATIONS, TEMPLATES, TEMPLATES_RU, generate, parseDiagram, renderNotation } from '../../site/js/notations/index.js';

const codes = (source) =>
  parseDiagram(source)
    .problems.filter((item) => item.severity !== 'info')
    .map((item) => `${item.severity}:${item.code}`);
const HEAD =
  'diagram archimate\nbusiness-process p "P"\nbusiness-process q "Q"\nbusiness-object o "O"\napplication-component c "C"\ndata-object d "D"\napplication-service s "S"\n';

test('ArchiMate is registered as experimental, its templates are clean and it draws and exports', () => {
  assert.equal(NOTATIONS.archimate.experimental, true);
  assert.match(NOTATIONS.archimate.name.en, /experimental/);
  [TEMPLATES.archimate, TEMPLATES_RU.archimate].forEach((source) => {
    assert.deepEqual(codes(source), []);
    const model = parseDiagram(source);
    assert.equal(model.notation, 'archimate');
    assert.match(renderNotation(model), /<svg/);
    ['graphviz', 'mermaid', 'plantuml'].forEach((format) => assert.ok(generate(model, format).length > 20, format));
  });
});

test('every layer has its default colour and the colour can be changed', () => {
  const model = parseDiagram('diagram archimate\nbusiness-actor a "A"\ndata-object d "D"\nnode n "N" color=#ff0000');
  assert.deepEqual(
    model.nodes.map((node) => node.attrs.color),
    ['#fff2b3', '#cfe8ff', '#ff0000'],
  );
});

test('composition, aggregation and specialization stay inside a layer', () => {
  assert.ok(codes(`${HEAD}composition p -> c`).includes('warning:archimate-same-layer'));
  assert.ok(codes(`${HEAD}specialization p -> c`).includes('warning:archimate-same-layer'));
  assert.ok(!codes(`${HEAD}aggregation p -> q`).includes('warning:archimate-same-layer'));
});

test('serving goes from a lower layer to an upper one', () => {
  assert.ok(codes(`${HEAD}serving p -> c`).includes('warning:archimate-serving-direction'));
  assert.ok(!codes(`${HEAD}serving c -> p`).includes('warning:archimate-serving-direction'));
});

test('access ends at a passive element', () => {
  assert.ok(codes(`${HEAD}access p -> q`).includes('error:archimate-access-target'));
  assert.ok(!codes(`${HEAD}access p -> o\naccess c -> d`).includes('error:archimate-access-target'));
});

test('triggering and flow join processes and services', () => {
  assert.ok(codes(`${HEAD}triggering p -> o`).includes('warning:archimate-behaviour-only'));
  assert.ok(codes(`${HEAD}flow c -> s`).includes('warning:archimate-behaviour-only'));
  assert.ok(!codes(`${HEAD}triggering p -> q\nflow s -> p`).includes('warning:archimate-behaviour-only'));
});

test('an unknown identifier in a link is left to the shared checks, a lone element is reported', () => {
  assert.ok(!codes(`${HEAD}serving p -> nowhere`).includes('warning:archimate-serving-direction'));
  assert.ok(!codes(`${HEAD}serving nowhere -> p`).includes('warning:archimate-serving-direction'));
  assert.ok(codes(HEAD).includes('warning:isolated'));
  assert.equal(parseDiagram('diagram archimate').problems.length, 0);
});
