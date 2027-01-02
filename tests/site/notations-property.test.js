// Property tests (fast-check) of the notation registry: parser, renderer and the export of the code.
// The seed is fixed and numRuns is small, so a run is the same on every machine and takes seconds.
// To explore further locally: PROP_RUNS=500 PROP_SEED=<number> node --test tests/site/notations-property.test.js
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as fc from 'fast-check';
import { ROUND_TRIP, exportText } from '../../site/js/export/text-formats.js';
import { NOTATION_KEYS, TEMPLATES, parseDiagram, renderNotation } from '../../site/js/notations/index.js';
import { importDiagram } from '../../site/js/utils/import-diagram.js';

const RUNS = Number(process.env.PROP_RUNS ?? 20);
const SEED = Number(process.env.PROP_SEED ?? 20270102);
const config = { numRuns: RUNS, seed: SEED, endOnFailure: true };
// A parse or a render of one input must end quickly: a hang (catastrophic backtracking, a loop without an end) fails the case.
const LIMIT_MS = 3000;

const header = (key) => (key.startsWith('uml-') ? `diagram uml ${key.slice(4)}` : `diagram ${key}`);
const keyArb = fc.constantFrom(...NOTATION_KEYS);

// Text of the kinds that break parsers: control characters, NUL, line separators, surrogate pairs, emoji, right-to-left text, combining marks.
const CONTROL = Array.from({ length: 32 }, (_, code) => String.fromCharCode(code));
const UNICODE = ['\u2028', '\u2029', '\u0085', '\ufeff', '\u200b', '\u202e', '😀', '👨‍👩‍👧', 'é', 'ё', '中', 'ש', '\ud800', '\udfff', '\uffff'];
const SYNTAX = ['->', '-->', '{', '}', '"', "'", ':', ';', '=', '#', ',', '\\', '|', '[', ']', '(', ')', '/*', '*/', '//', ' ', 'node', 'input', 'output'];
const piece = fc.oneof(fc.constantFrom(...CONTROL), fc.constantFrom(...UNICODE), fc.constantFrom(...SYNTAX), fc.string({ maxLength: 10 }));
const wild = fc.array(piece, { maxLength: 60 }).map((parts) => parts.join(''));
// A very long line and a very long text made of few pieces: the size is the point, the shape is not.
const long = fc
  .tuple(fc.oneof(piece, fc.constantFrom('a', 'ab ', '->', '"', '(', '\\')), fc.integer({ min: 2000, max: 40000 }))
  .map(([unit, count]) => unit.repeat(Math.ceil(count / Math.max(unit.length, 1))));
const manyLines = fc
  .tuple(fc.constantFrom('node A', 'A -> B', 'box x', ''), fc.integer({ min: 200, max: 1500 }))
  .map(([line, count]) => Array(count).fill(line).join('\n'));
const body = fc.oneof(wild, long, manyLines, fc.string({ unit: 'binary', maxLength: 300 }));

// A real template with a few lines removed, doubled or cut: text close to valid, where the deep branches of a parser live.
const mutated = fc
  .record({ key: keyArb, cuts: fc.array(fc.tuple(fc.nat(60), fc.constantFrom('drop', 'dup', 'cut', 'noise'), wild), { maxLength: 6 }) })
  .map(({ key, cuts }) => {
    const lines = TEMPLATES[key].split('\n');
    cuts.forEach(([at, how, noise]) => {
      const index = at % lines.length;
      if (how === 'drop') lines.splice(index, 1);
      else if (how === 'dup') lines.splice(index, 0, lines[index]);
      else if (how === 'cut') lines[index] = lines[index].slice(0, Math.floor(lines[index].length / 2));
      else lines[index] = `${lines[index]}${noise}`;
    });
    return { key, source: lines.join('\n') };
  });

// Only whole lines are removed or doubled, so most of the results are still valid diagrams and reach the round trip.
const gentle = fc.record({ key: keyArb, cuts: fc.array(fc.tuple(fc.nat(60), fc.constantFrom('drop', 'dup')), { maxLength: 2 }) }).map(({ key, cuts }) => {
  const lines = TEMPLATES[key].split('\n');
  cuts.forEach(([at, how]) => lines.splice(at % lines.length, how === 'drop' ? 1 : 0, ...(how === 'dup' ? [lines[at % lines.length]] : [])));
  return { key, source: lines.join('\n') };
});

const timed = (action) => {
  const started = performance.now();
  const result = action();
  const spent = performance.now() - started;
  assert.ok(spent < LIMIT_MS, `took ${Math.round(spent)} ms`);
  return result;
};
const parse = (source) => {
  const model = timed(() => parseDiagram(source));
  assert.ok(model !== null && typeof model === 'object');
  assert.ok(Array.isArray(model.problems));
  model.problems.forEach((item) => {
    assert.equal(typeof item.code, 'string');
    assert.ok(Number.isInteger(item.line) && item.line >= 1, `problem ${item.code} has line ${item.line}`);
  });
  return model;
};
const hasError = (model) => model.problems.some((item) => item.severity === 'error');
const assertSvg = (svg) => {
  assert.equal(typeof svg, 'string');
  assert.match(svg, /^\s*<svg[\s>]/);
  assert.match(svg, /<\/svg>\s*$/);
  assert.ok(!/NaN|Infinity|undefined/.test(svg), 'the SVG has NaN, Infinity or undefined');
};

test('the parser never throws and never hangs on control characters, unicode and very long text, under every header', () => {
  fc.assert(
    fc.property(keyArb, body, (key, text) => {
      parse(`${header(key)}\n${text}`);
    }),
    config,
  );
});

test('the parser never throws on text without a header, with any line ending', () => {
  fc.assert(
    fc.property(body, fc.constantFrom('\n', '\r\n', '\r'), (text, eol) => {
      parse(text.replace(/\n/g, eol));
    }),
    config,
  );
});

test('the parser never throws on a mutated template and keeps the model deterministic', () => {
  fc.assert(
    fc.property(mutated, ({ source }) => {
      const first = parse(source);
      assert.deepEqual(parse(source), first);
    }),
    config,
  );
});

test('a model without errors renders a valid SVG with no NaN in the coordinates', () => {
  fc.assert(
    fc.property(
      fc.oneof(
        mutated,
        fc.tuple(keyArb, wild).map(([key, text]) => ({ key, source: `${header(key)}\n${text}` })),
      ),
      ({ source }) => {
        const model = parse(source);
        if (!hasError(model)) assertSvg(timed(() => renderNotation(model)));
      },
    ),
    config,
  );
});

test('a long, valid diagram renders a valid SVG in time', () => {
  fc.assert(
    fc.property(keyArb, fc.integer({ min: 20, max: 120 }), (key, copies) => {
      const lines = TEMPLATES[key].split('\n');
      const source = [lines[0], ...Array.from({ length: copies }, () => lines.slice(1).join('\n'))].join('\n');
      const model = parse(source);
      if (!hasError(model)) assertSvg(timed(() => renderNotation(model)));
    }),
    { ...config, numRuns: Math.min(RUNS, 10) },
  );
});

test('the export of the code and its import give an equal model, where the export is a round trip', () => {
  let checked = 0;
  fc.assert(
    fc.property(fc.constantFrom('mermaid', 'plantuml'), gentle, (format, { source }) => {
      const model = parse(source);
      if (hasError(model) || !ROUND_TRIP[format].includes(model.notation)) return;
      const out = exportText(source, format);
      assert.equal(out.ok, true);
      const back = importDiagram(out.text);
      assert.equal(back.ok, true, `${format} ${model.notation}`);
      const whole = (item) => JSON.parse(JSON.stringify(item, (key, value) => (key === 'problems' ? undefined : value)));
      assert.deepEqual(whole(parse(back.dsl)), whole(model));
      checked += 1;
    }),
    { ...config, numRuns: Math.max(RUNS, 60) },
  );
  assert.ok(checked > 0, 'no case reached the round trip');
});

test('the importer never throws on arbitrary text', () => {
  fc.assert(
    fc.property(
      fc.oneof(
        body,
        mutated.map(({ source }) => source),
      ),
      (text) => {
        const back = timed(() => importDiagram(text));
        assert.equal(typeof back.ok, 'boolean');
      },
    ),
    config,
  );
});
