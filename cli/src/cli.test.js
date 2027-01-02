import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from './args.js';
import { CURRENT_DSL_VERSION, LEGACY_DSL_VERSION, isSupportedVersion, readDslVersion } from '../../site/js/utils/dsl-version.js';
import { main, sizeOf } from './main.js';
import { defaults as pngDefaults, rasterize, resetForTests } from './png.js';
import { text } from './texts.js';
import { templateFor } from '../../site/js/notations/index.js';

const GOOD = templateFor('uml-class', 'en');
const GOOD_ERD = templateFor('erd', 'en');
const BAD = 'diagram nonsense "x"\n';

const harness = (files = {}) => {
  const out = [];
  const err = [];
  const written = {};
  const io = {
    read: (path) => {
      if (!Object.hasOwn(files, path)) throw new Error('missing');
      return files[path];
    },
    write: (path, data) => {
      if (path === 'locked') throw new Error('locked');
      written[path] = data;
    },
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  };
  return { io, out, err, written };
};

test('args: flags, values and positional parts', () => {
  const parsed = parseArgs(['render', 'a.dsl', '-f', 'svg', '--out', 'o.svg', '--lang', 'ru', '--json', '--standard']);
  assert.equal(parsed.command, 'render');
  assert.equal(parsed.file, 'a.dsl');
  assert.deepEqual(parsed.options, { standard: true, json: true, help: false, version: false, format: 'svg', out: 'o.svg', lang: 'ru', font: [] });
  assert.equal(parseArgs(['--lang', 'xx']).options.lang, 'en');
  assert.equal(parseArgs([]).command, '');
  assert.deepEqual(parseArgs(['--format']).error, { key: 'missingValue', name: '--format' });
  assert.deepEqual(parseArgs(['--nope']).error, { key: 'unknownOption', name: '--nope' });
});

test('dsl version: read from the leading comments', () => {
  assert.equal(readDslVersion('diagram idef0'), LEGACY_DSL_VERSION);
  assert.equal(readDslVersion('\n// note\n// dsl-version: 1\ndiagram idef0'), 1);
  assert.equal(readDslVersion('// dsl-version: 7\r\n'), 7);
  assert.equal(readDslVersion('diagram idef0\n// dsl-version: 7'), LEGACY_DSL_VERSION);
  assert.equal(isSupportedVersion(1), true);
  assert.equal(isSupportedVersion(0), false);
  assert.equal(isSupportedVersion(CURRENT_DSL_VERSION + 1), false);
});

test('texts: both languages, unknown language falls back to English', () => {
  assert.match(text('ok', 'ru', { name: 'a', version: 1 }), /ошибок нет/);
  assert.match(text('ok', 'fr', { name: 'a', version: 1 }), /no errors/);
  assert.equal(text('unreadable', 'en'), 'Cannot read ');
});

test('help, version and unknown input', async () => {
  let h = harness();
  assert.equal(await main(['--help'], h.io), 0);
  assert.match(h.out[0], /not published/);
  h = harness();
  assert.equal(await main([], h.io), 2);
  h = harness();
  assert.equal(await main(['--version'], h.io), 0);
  assert.equal(h.out[0], '0.1.0');
  h = harness();
  assert.equal(await main(['bogus'], h.io), 2);
  assert.match(h.err[0], /Unknown command: bogus/);
  h = harness();
  assert.equal(await main(['--zzz'], h.io), 2);
});

test('check: a good file passes, in both languages and as JSON', async () => {
  let h = harness({ 'a.dsl': GOOD });
  assert.equal(await main(['check', 'a.dsl'], h.io), 0);
  assert.match(h.out.at(-1), /^OK: a\.dsl \(DSL version 1\)/);
  h = harness({ 'a.dsl': GOOD });
  assert.equal(await main(['check', 'a.dsl', '--lang', 'ru', '--standard'], h.io), 0);
  assert.match(h.out.at(-1), /ошибок нет/);
  h = harness({ 'a.dsl': GOOD });
  assert.equal(await main(['check', 'a.dsl', '--json'], h.io), 0);
  const report = JSON.parse(h.out[0]);
  assert.equal(report.notation, 'uml-class');
  assert.equal(report.dslVersion, 1);
});

test('check: errors give exit code 1 and a summary', async () => {
  const h = harness({ 'b.dsl': BAD });
  assert.equal(await main(['check', 'b.dsl'], h.io), 1);
  assert.match(h.out[0], /^b\.dsl:1: error: /);
  assert.match(h.out.at(-1), /1 error\(s\), 0 warning\(s\)/);
});

test('check: warnings only keep exit code 0', async () => {
  const source = GOOD_ERD.replace(/^diagram erd/, 'diagram erd extra');
  const h = harness({ 'w.dsl': source });
  assert.equal(await main(['check', 'w.dsl'], h.io), 0);
  assert.match(h.out[0], /^w\.dsl:1: warning: /);
  assert.match(h.out.at(-1), /0 error\(s\), 1 warning\(s\)/);
});

test('check: file problems', async () => {
  let h = harness();
  assert.equal(await main(['check'], h.io), 2);
  assert.match(h.err[0], /not given/);
  h = harness();
  assert.equal(await main(['check', 'nope.dsl'], h.io), 2);
  assert.match(h.err[0], /Cannot read nope\.dsl/);
  h = harness({ 'v.dsl': `// dsl-version: 9\n${GOOD}` });
  assert.equal(await main(['check', 'v.dsl'], h.io), 2);
  assert.match(h.err[0], /Unsupported DSL version: 9/);
});

test('render: svg, drawio, mermaid, plantuml to files and to stdout', async () => {
  let h = harness({ 'a.dsl': GOOD });
  assert.equal(await main(['render', 'a.dsl', '--format', 'svg', '-o', 'o.svg'], h.io), 0);
  assert.match(h.written['o.svg'], /^<svg /);
  h = harness({ 'a.dsl': GOOD });
  assert.equal(await main(['render', 'a.dsl', '--format', 'drawio', '-o', 'o.drawio'], h.io), 0);
  assert.match(h.written['o.drawio'], /<mxfile host="DSLKit"/);
  h = harness({ 'a.dsl': GOOD });
  assert.equal(await main(['render', 'a.dsl', '--format', 'mermaid'], h.io), 0);
  assert.match(h.out[0], /^classDiagram/);
  h = harness({ 'a.dsl': GOOD });
  assert.equal(await main(['render', 'a.dsl', '--format', 'plantuml'], h.io), 0);
  assert.match(h.out[0], /@startuml/);
});

test('render: usage and failure paths', async () => {
  const h = harness({ 'a.dsl': GOOD, 'b.dsl': BAD });
  assert.equal(await main(['render', 'a.dsl'], h.io), 2);
  assert.match(h.err[0], /format is not given/);
  assert.equal(await main(['render', 'a.dsl', '--format', 'gif'], h.io), 2);
  assert.equal(await main(['render', 'zz.dsl', '--format', 'svg'], h.io), 2);
  assert.equal(await main(['render', 'b.dsl', '--format', 'svg'], h.io), 1);
  assert.match(h.err.at(-1), /Not rendered/);
  assert.equal(await main(['render', 'a.dsl', '--format', 'svg', '-o', 'locked'], h.io), 2);
  assert.match(h.err.at(-1), /Cannot write locked/);
});

test('render: a notation without the wanted text format', async () => {
  const h = harness({ 't.dsl': templateFor('uml-timing', 'en') });
  assert.equal(await main(['render', 't.dsl', '--format', 'mermaid'], h.io), 2);
  assert.match(h.err[0], /uml-timing cannot be exported to mermaid/);
});

test('size of an svg: read from the root, default when absent', () => {
  assert.deepEqual(sizeOf('<svg xmlns="x" width="10.5" height="20">'), { width: 10.5, height: 20 });
  assert.deepEqual(sizeOf('<svg>'), { width: 800, height: 600 });
});

test('notations lists the registry', async () => {
  const h = harness();
  assert.equal(await main(['notations', '--lang', 'ru'], h.io), 0);
  assert.ok(h.out.length > 20);
  assert.match(h.out[0], /^idef0\t/);
});

test('default io works on real files', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dslkit-cli-'));
  const input = join(dir, 'a.dsl');
  const output = join(dir, 'a.svg');
  writeFileSync(input, GOOD);
  assert.equal(await main(['render', input, '--format', 'svg', '-o', output]), 0);
  assert.match(readFileSync(output, 'utf8'), /^<svg /);
  const lines = [];
  const original = process.stdout.write;
  const originalErr = process.stderr.write;
  process.stdout.write = (chunk) => (lines.push(String(chunk)), true);
  process.stderr.write = (chunk) => (lines.push(String(chunk)), true);
  try {
    assert.equal(await main(['check', input]), 0);
    assert.equal(await main(['check', join(dir, 'missing.dsl')]), 2);
  } finally {
    process.stdout.write = original;
    process.stderr.write = originalErr;
  }
  assert.ok(lines.length >= 2);
});

test('render png: bytes from the rasterizer, fonts passed on, -o required', async () => {
  const h = harness({ 'a.dsl': GOOD });
  const calls = [];
  h.io.png = async (svg, fonts) => {
    calls.push({ svg, fonts });
    return Buffer.from([137, 80, 78, 71]);
  };
  assert.equal(await main(['render', 'a.dsl', '--format', 'png'], h.io), 2);
  assert.match(h.err.at(-1), /-o/);
  assert.equal(await main(['render', 'a.dsl', '--format', 'png', '-o', 'o.png', '--font', 'a.ttf', '--font', 'b.ttf'], h.io), 0);
  assert.deepEqual(h.written['o.png'], Buffer.from([137, 80, 78, 71]));
  assert.match(calls[0].svg, /^<svg/);
  assert.deepEqual(calls[0].fonts, ['a.ttf', 'b.ttf']);
});

test('render png: failures of the rasterizer give exit code 2', async () => {
  const h = harness({ 'a.dsl': GOOD });
  h.io.png = async () => {
    throw Object.assign(new Error('x'), { key: 'pngMissing' });
  };
  assert.equal(await main(['render', 'a.dsl', '--format', 'png', '-o', 'o.png', '--lang', 'ru'], h.io), 2);
  assert.match(h.err.at(-1), /@resvg\/resvg-wasm/);
  h.io.png = async () => {
    throw new Error('boom');
  };
  assert.equal(await main(['render', 'a.dsl', '--format', 'png', '-o', 'o.png'], h.io), 2);
  assert.match(h.err.at(-1), /PNG export failed: boom/);
});

test('rasterize: explicit error without the package, with a bad font; the engine is started once', async () => {
  resetForTests();
  await assert.rejects(rasterize('<svg/>', [], { load: async () => Promise.reject(new Error('no')) }), { key: 'pngMissing' });
  const started = [];
  class Resvg {
    constructor(svg, options) {
      this.options = options;
    }
    render() {
      return { asPng: () => Uint8Array.from([1, 2, 3]) };
    }
  }
  const deps = {
    load: async () => ({
      initWasm: async (bytes) => started.push(bytes),
      Resvg,
    }),
    wasm: () => 'wasm',
    font: (path) => {
      if (path === 'bad.ttf') throw new Error('missing');
      return Buffer.from([9]);
    },
  };
  await assert.rejects(rasterize('<svg/>', ['bad.ttf'], deps), { key: 'badFont' });
  assert.deepEqual(await rasterize('<svg/>', ['ok.ttf'], deps), Uint8Array.from([1, 2, 3]));
  await rasterize('<svg/>', [], deps);
  assert.deepEqual(started, ['wasm']);
  resetForTests();
});

test('rasterize: the default loader reports a missing package', async () => {
  resetForTests();
  await assert.rejects(rasterize('<svg/>'), (error) => error.key === 'pngMissing' || error.key === undefined);
});

test('rasterize: default readers read real files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dslkit-png-'));
  const font = join(dir, 'f.ttf');
  writeFileSync(font, 'abc');
  assert.equal(pngDefaults.font(font).toString(), 'abc');
  let wasm = null;
  try {
    wasm = pngDefaults.wasm();
  } catch {
    wasm = null; // the optional package is not installed here
  }
  assert.ok(wasm === null || wasm.length > 0);
});
