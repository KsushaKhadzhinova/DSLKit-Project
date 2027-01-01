import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  NOTATIONS,
  NOTATION_KEYS,
  TEMPLATES,
  TEMPLATES_RU,
  formatProblem,
  generate,
  hasLocalRenderer,
  parseDiagram,
  renderNotation,
} from '../../site/js/notations/index.js';

// A shipped template or example must not raise an error or a warning of the rule registry (hints are allowed).
const faults = (name, source) =>
  parseDiagram(source)
    .problems.filter((item) => item.severity !== 'info')
    .map((item) => `${name}: line ${item.line}: ${item.code}: ${formatProblem(item, 'en')}`);

// The tutorial of the Problems panel shows code with a deliberate typo ('contro'): it is meant to fail.
const DELIBERATE = /^\s*contro:/m;

const fences = (file) => {
  const text = readFileSync(new URL(`../../site/js/docs/${file}`, import.meta.url), 'utf8');
  return [...text.matchAll(/\\`\\`\\`\w*\n(diagram [\s\S]*?)\\`\\`\\`/g)].map((match, index) => [`${file} example ${index + 1}`, match[1]]);
};

test('every notation has a template in both languages and each builds without errors or warnings', () => {
  assert.deepEqual(Object.keys(TEMPLATES_RU).sort(), Object.keys(TEMPLATES).sort());
  assert.equal(Object.keys(TEMPLATES).length, NOTATION_KEYS.length);
  const found = [
    ...Object.entries(TEMPLATES).flatMap(([key, source]) => faults(`en ${key}`, source)),
    ...Object.entries(TEMPLATES_RU).flatMap(([key, source]) => faults(`ru ${key}`, source)),
  ];
  assert.deepEqual(found, []);
});

test('the examples of the documentation build without errors or warnings', () => {
  const examples = [...fences('content.ru.js'), ...fences('content.en.js')];
  assert.equal(examples.filter(([, source]) => DELIBERATE.test(source)).length, 2);
  assert.ok(examples.length > 0);
  assert.deepEqual(
    examples.filter(([, source]) => !DELIBERATE.test(source)).flatMap(([name, source]) => faults(name, source)),
    [],
  );
});

// Every template of every notation is walked through the whole pipeline: strict check in both modes, drawing and every text export.
const ALL = [
  ...Object.entries(TEMPLATES).map(([key, source]) => [`en ${key}`, key, source]),
  ...Object.entries(TEMPLATES_RU).map(([key, source]) => [`ru ${key}`, key, source]),
];

test('every template is recognised as its own notation, has a title and is not empty', () => {
  for (const [name, key, source] of ALL) {
    const model = parseDiagram(source);
    assert.equal(model.notation, key, `${name}: notation`);
    assert.ok(String(model.title ?? '').trim() !== '', `${name}: title`);
    assert.ok(!model.empty, `${name}: empty`);
  }
});

test('every template passes the strict check in the standard mode too', () => {
  const found = ALL.flatMap(([name, , source]) =>
    parseDiagram(source, 'standard')
      .problems.filter((item) => item.severity !== 'info')
      .map((item) => `${name}: line ${item.line}: ${item.code}`),
  );
  assert.deepEqual(found, []);
});

test('every template is drawn and exported in every text format its notation supports', () => {
  for (const [name, key, source] of ALL) {
    const model = parseDiagram(source);
    assert.ok(hasLocalRenderer(model), `${name}: renderer`);
    assert.ok(String(renderNotation(model)).length > 0, `${name}: drawing`);
    const formats = Object.keys(NOTATIONS[key].generators);
    assert.ok(formats.length > 0, `${name}: formats`);
    for (const format of formats) {
      const text = generate(model, format);
      assert.ok(typeof text === 'string' && text.trim() !== '', `${name}: ${format}`);
    }
  }
});
