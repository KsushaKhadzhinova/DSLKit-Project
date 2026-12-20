import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { NOTATION_KEYS, TEMPLATES, TEMPLATES_RU, formatProblem, parseDiagram } from '../../site/js/notations/index.js';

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
