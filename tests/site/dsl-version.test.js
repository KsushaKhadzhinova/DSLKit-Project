import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseDiagram } from '../../site/js/notations/index.js';
import { CURRENT_DSL_VERSION, dslVersionMessage, isSupportedVersion, migrateDsl, readDslVersion, stripDslVersion } from '../../site/js/utils/dsl-version.js';

const GOOD = 'diagram graph "T"\nA -> B';

test('a legacy file is brought to the current version and nothing is lost', () => {
  const result = migrateDsl(`\uFEFF${GOOD.replace(/\n/g, '\r\n')}`);
  assert.equal(result.from, 1);
  assert.equal(result.to, CURRENT_DSL_VERSION);
  assert.deepEqual(result.warnings, ['migrated']);
  assert.equal(readDslVersion(result.source), CURRENT_DSL_VERSION);
  assert.equal(stripDslVersion(result.source), GOOD);
  const codes = (src) => parseDiagram(src).problems.map((item) => item.code);
  assert.deepEqual(codes(result.source), codes(GOOD));
});

test('a current file stays as it is, a newer one is only warned about', () => {
  const current = migrateDsl(`\n// dsl-version: ${CURRENT_DSL_VERSION}\n${GOOD}`);
  assert.equal(current.changed, false);
  assert.deepEqual(current.warnings, []);
  const newer = migrateDsl(`// dsl-version: 99\n${GOOD}`);
  assert.equal(newer.newer, true);
  assert.equal(newer.source, `// dsl-version: 99\n${GOOD}`);
  assert.match(dslVersionMessage('newer', 'en', newer), /99/);
  assert.match(dslVersionMessage('newer', 'ru', newer), /новее/);
  assert.match(dslVersionMessage('migrated', 'en', { from: 1, to: 2 }), /version 1/);
});

test('a version line after a note is replaced, not doubled', () => {
  const result = migrateDsl('// note\n// dsl-version: 1\ndiagram graph "T"');
  assert.equal(result.source, '// dsl-version: 2\n// note\ndiagram graph "T"');
});

test('strip leaves a source with other first lines', () => {
  assert.equal(stripDslVersion('\n\ndiagram x'), '\n\ndiagram x');
  assert.equal(stripDslVersion('// note\ndiagram x'), '// note\ndiagram x');
});

test('round trip and idempotence over many sources', () => {
  const samples = [GOOD, '', '\n\n', '// note\n' + GOOD, '// dsl-version: 1\n' + GOOD, 'diagram idef0 "A"\r\nA0: x'];
  for (const sample of samples) {
    const once = migrateDsl(sample);
    assert.equal(migrateDsl(once.source).source, once.source);
    assert.equal(migrateDsl(once.source).changed, false);
    assert.equal(
      stripDslVersion(once.source).replace(/\r\n?/g, '\n'),
      stripDslVersion(sample)
        .replace(/\r\n?/g, '\n')
        .replace(/^\uFEFF/, ''),
    );
  }
});

test('fuzz: random text never throws, never loses a line, migration is stable', () => {
  let seed = 12345;
  const rnd = (n) => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff), seed % n);
  const pieces = [
    'diagram flowchart "T"',
    '// dsl-version: 1',
    '// dsl-version: 2',
    '// dsl-version: 77',
    '// c',
    'a -> b',
    '',
    '\r',
    '  ',
    'ж ё',
    '\uFEFF',
    '{}',
  ];
  for (let i = 0; i < 400; i += 1) {
    const text = Array.from({ length: rnd(8) }, () => pieces[rnd(pieces.length)]).join(rnd(2) ? '\n' : '\r\n');
    const result = migrateDsl(text);
    if (result.newer) {
      assert.equal(result.source, text);
      continue;
    }
    assert.equal(readDslVersion(result.source), CURRENT_DSL_VERSION);
    assert.equal(migrateDsl(result.source).source, result.source);
    const body = (s) =>
      s
        .replace(/^\uFEFF/, '')
        .split(/\r\n?|\n/)
        .filter((l) => l.trim() !== '');
    const original = body(text);
    const first = original.findIndex((l) => /^\/\/\s*dsl-version:/.test(l.trim()));
    const header = original.findIndex((l) => !l.trim().startsWith('//'));
    if (first >= 0 && (header < 0 || first < header)) original.splice(first, 1);
    assert.deepEqual(body(stripDslVersion(result.source)), original);
  }
});

test('supported versions run from 1 to the current one', () => {
  assert.deepEqual([0, 1, CURRENT_DSL_VERSION, CURRENT_DSL_VERSION + 1].map(isSupportedVersion), [false, true, true, false]);
});
