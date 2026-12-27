// Property tests of the notation parsers (fast-check). The seed is fixed, so a run is the same on every machine; numRuns keeps it short.
// A failing case prints its seed and counterexample. To explore further locally: FUZZ_RUNS=2000 FUZZ_SEED=<number> node --test <this file>.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import * as fc from 'fast-check';
import { NOTATION_KEYS, TEMPLATES, parseDiagram, renderNotation } from '../../site/js/notations/index.js';

const RUNS = Number(process.env.FUZZ_RUNS ?? 25);
const SEED = Number(process.env.FUZZ_SEED ?? 20261226);
const config = { numRuns: RUNS, seed: SEED, endOnFailure: true };

const header = (key) => (key.startsWith('uml-') ? `diagram uml ${key.slice(4)}` : `diagram ${key}`);
const keyArb = fc.constantFrom(...NOTATION_KEYS);
// Text close to the syntax: words of the template and punctuation of the languages, plus fully arbitrary text.
const TOKENS = ['->', '-->', '{', '}', '"', ':', ';', '=', '#', ',', '\\', '|', '[', ']', '(', ')', '\t', ' ', 'A1', 'node', 'arc', 'box', 'input', 'output'];
const noisy = fc
  .array(fc.oneof(fc.constantFrom(...TOKENS), fc.string({ maxLength: 12 }), fc.string({ unit: 'binary', maxLength: 6 })), { maxLength: 40 })
  .map((parts) => parts.join(''));
const body = fc.oneof(fc.string({ maxLength: 200 }), noisy);

const corpusDir = fileURLToPath(new URL('../../testing-course/import-samples/', import.meta.url));
const CORPUS = readdirSync(corpusDir)
  .filter((name) => /\.(dot|csv|tsv|xml|bpmn|uml|xmi|graphml|gexf|excalidraw|drawio)$/.test(name))
  .map((name) => readFileSync(`${corpusDir}${name}`, 'utf8').slice(0, 4000));

// The mutation of a real template: some lines removed, doubled or cut in the middle.
const mutated = fc
  .record({ key: keyArb, cuts: fc.array(fc.tuple(fc.nat(60), fc.constantFrom('drop', 'dup', 'cut')), { maxLength: 6 }) })
  .map(({ key, cuts }) => {
    const lines = TEMPLATES[key].split('\n');
    cuts.forEach(([at, how]) => {
      const index = at % lines.length;
      if (how === 'drop') lines.splice(index, 1);
      else if (how === 'dup') lines.splice(index, 0, lines[index]);
      else lines[index] = lines[index].slice(0, Math.floor(lines[index].length / 2));
    });
    return { key, source: lines.join('\n') };
  });

const lineCount = (source) => source.split(/\r\n|\r|\n/).length;
const check = (source) => {
  const model = parseDiagram(source);
  assert.ok(Array.isArray(model.problems));
  for (const item of model.problems) {
    assert.ok(Number.isInteger(item.line) && item.line >= 1 && item.line <= lineCount(source), `problem ${item.code} has line ${item.line}`);
    assert.ok(['error', 'warning', 'info', 'hint'].includes(item.severity) || typeof item.severity === 'string');
    assert.ok(typeof item.code === 'string' && item.code.length > 0);
  }
  return model;
};
const renderClean = (model) => {
  const svg = renderNotation(model);
  assert.equal(typeof svg, 'string');
  assert.ok(!/NaN|Infinity|undefined/.test(svg), 'the SVG has NaN, Infinity or undefined');
};

test('fuzz: the parser never throws and every problem has a line of the source', () => {
  fc.assert(
    fc.property(keyArb, body, (key, text) => {
      check(`${header(key)}\n${text}`);
    }),
    config,
  );
  fc.assert(
    fc.property(fc.string({ maxLength: 300 }), (text) => {
      check(text);
    }),
    config,
  );
});

test('fuzz: a model without errors renders without NaN in the coordinates', () => {
  fc.assert(
    fc.property(keyArb, body, (key, text) => {
      const model = check(`${header(key)}\n${text}`);
      if (!model.problems.some((item) => item.severity === 'error')) renderClean(model);
    }),
    config,
  );
});

test('fuzz: broken templates keep the lines of the problems and the render does not throw', () => {
  fc.assert(
    fc.property(mutated, ({ source }) => {
      const model = check(source);
      if (!model.problems.some((item) => item.severity === 'error')) renderClean(model);
    }),
    config,
  );
});

test('fuzz corpus: real files of other tools under every header do not break the parser', () => {
  assert.ok(CORPUS.length > 5);
  fc.assert(
    fc.property(keyArb, fc.constantFrom(...CORPUS), (key, text) => {
      check(`${header(key)}\n${text}`);
      check(text);
    }),
    { ...config, numRuns: Math.min(RUNS, 40) },
  );
});

test('every template renders without NaN in the coordinates', () => {
  NOTATION_KEYS.forEach((key) => renderClean(parseDiagram(TEMPLATES[key])));
});
