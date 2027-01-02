import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NOTATIONS, TEMPLATES, TEMPLATES_RU, formatProblem, generate, parseDiagram, renderNotation } from '../../site/js/notations/index.js';

const codes = (source) =>
  parseDiagram(source)
    .problems.filter((item) => item.severity !== 'info')
    .map((item) => `${item.severity}:${item.code}`);
const BASE = 'diagram dmn\ninput a\ninput b\nbkm k\nsource s\ndecision d\ndecision e\n';

test('DMN is registered, its templates are clean in both languages, it draws and exports to three formats', () => {
  assert.ok(NOTATIONS.dmn.name.ru && NOTATIONS.dmn.name.en && NOTATIONS.dmn.short);
  [TEMPLATES.dmn, TEMPLATES_RU.dmn].forEach((source) => {
    assert.deepEqual(codes(source), []);
    const model = parseDiagram(source);
    assert.equal(model.notation, 'dmn');
    const svg = renderNotation(model);
    assert.match(svg, /^<svg /);
    assert.match(svg, /m-dot/);
    ['graphviz', 'mermaid', 'plantuml'].forEach((format) => assert.ok(generate(model, format).length > 20, format));
  });
});

test('every requirement joins only the elements the DRD allows', () => {
  assert.deepEqual(
    codes(`${BASE}info a -> d\ninfo d -> e\nknowledge k -> d\nauthority s -> d\nauthority b -> s\nauthority a -> k\ninfo b -> e`).filter(
      (c) => c !== 'error:strict-self-loop',
    ),
    [],
  );
  assert.ok(codes(`${BASE}info k -> d`).includes('error:dmn-info-ends'));
  assert.ok(codes(`${BASE}info d -> a`).includes('error:dmn-info-ends'));
  assert.ok(codes(`${BASE}knowledge d -> e`).includes('error:dmn-knowledge-ends'));
  assert.ok(codes(`${BASE}knowledge k -> s`).includes('error:dmn-knowledge-ends'));
  assert.ok(codes(`${BASE}authority k -> d`).includes('error:dmn-authority-ends'));
});

test('input data is not computed, a DRD has no loops and needs a decision', () => {
  assert.ok(codes(`${BASE}authority s -> a`).includes('error:dmn-authority-ends'));
  assert.ok(codes('diagram dmn\ninput a\ninput b\ninfo a -> b').includes('error:dmn-input-in'));
  assert.ok(codes(`${BASE}info d -> e\ninfo e -> d`).includes('error:dmn-cycle'));
  assert.ok(codes('diagram dmn\ninput a\nsource s\nauthority a -> s').includes('warning:dmn-no-decision'));
  assert.deepEqual(codes('diagram dmn "Empty"'), []);
  const hint = parseDiagram('diagram dmn\ndecision d').problems.find((item) => item.code === 'dmn-no-input');
  assert.equal(hint.severity, 'info');
  assert.match(formatProblem(hint, 'en'), /no information requirements/);
});
