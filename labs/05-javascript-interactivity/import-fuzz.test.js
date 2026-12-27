// Property tests of the file importers (draw.io, Mermaid, Visio, JSON and the rest): fast-check with a fixed seed, a short input and a time limit.
// A run is the same on every machine. Go deeper locally: FUZZ_RUNS=1500 FUZZ_SEED=<number> node --test <this file>.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import * as fc from 'fast-check';
import { importUpload } from '../../site/js/automation/upload.js';
import { vsdxToXml } from '../../site/js/utils/diagram-file-import.js';
import { parseDiagram } from '../../site/js/notations/index.js';

const RUNS = Number(process.env.FUZZ_RUNS ?? 25);
const SEED = Number(process.env.FUZZ_SEED ?? 20261227);
const config = { numRuns: RUNS, seed: SEED, endOnFailure: true };
const MAX_INPUT = 4000;
const TIME_LIMIT_MS = 3000;

const dir = new URL('../../testing-course/import-samples/', import.meta.url);
const names = readdirSync(dir);
const TEXT = names
  .filter((name) => /\.(dot|csv|tsv|xml|bpmn|uml|xmi|graphml|gexf|excalidraw|drawio|svg|mmd|puml)$/.test(name))
  .map((name) => ({ name, text: readFileSync(new URL(name, dir), 'utf8') }));
const VSDX = names.filter((name) => name.endsWith('.vsdx')).map((name) => new Uint8Array(readFileSync(new URL(name, dir))));

const FILE_NAMES = ['', 'a.json', 'a.drawio', 'a.mmd', 'a.xml', 'a.dot', 'a.csv', 'a.puml', 'a.svg', 'a.md'];
const fileName = fc.constantFrom(...FILE_NAMES);
const PIECES = [
  '-->',
  '---',
  '-.->',
  '==>',
  '|',
  '[',
  ']',
  '(',
  ')',
  '{',
  '}',
  '"',
  '<',
  '>',
  '/',
  '=',
  ';',
  ',',
  '\n',
  ' ',
  'A',
  'B',
  'graph TD',
  'flowchart LR',
  'sequenceDiagram',
  'subgraph',
  'end',
  '<mxCell',
  'id="1"',
  'source="1"',
  '<![CDATA[',
  '&amp;',
];
const noisy = fc.array(fc.oneof(fc.constantFrom(...PIECES), fc.string({ maxLength: 8 })), { maxLength: 80 }).map((parts) => parts.join(''));
// A sample of a real tool with a few holes: a cut tail, a removed or inserted piece.
const damaged = fc
  .record({
    sample: fc.constantFrom(...TEXT),
    edits: fc.array(fc.tuple(fc.nat(MAX_INPUT), fc.nat(40), fc.string({ maxLength: 6 })), { maxLength: 4 }),
    cut: fc.nat(MAX_INPUT),
  })
  .map(({ sample, edits, cut }) => {
    let text = sample.text.slice(0, MAX_INPUT);
    edits.forEach(([at, remove, insert]) => {
      text = text.slice(0, at) + insert + text.slice(at + remove);
    });
    return { name: sample.name, text: text.slice(0, Math.max(1, cut)) };
  });

// The importer answers { ok: false, reason } or a result whose code parses, and it never throws or hangs.
const checkImport = async (text, name) => {
  const started = performance.now();
  const result = await importUpload(text.slice(0, MAX_INPUT * 2), { fileName: name, lang: 'en' });
  assert.ok(performance.now() - started < TIME_LIMIT_MS, 'the import is too slow');
  assert.equal(typeof result.ok, 'boolean');
  if (!result.ok) {
    assert.equal(typeof result.reason, 'string');
    return;
  }
  assert.equal(typeof result.dsl, 'string');
  assert.ok(Array.isArray(result.problems));
  assert.ok(Array.isArray(parseDiagram(result.dsl).problems));
};

test('fuzz import: arbitrary text under every file name never throws', async () => {
  await fc.assert(
    fc.asyncProperty(fc.string({ maxLength: 300 }), noisy, fileName, async (plain, tokens, name) => {
      await checkImport(plain, name);
      await checkImport(tokens, name);
    }),
    config,
  );
});

test('fuzz import: damaged real samples (draw.io, Mermaid, BPMN, XMI, SVG, DOT, CSV...) are read or refused', async () => {
  assert.ok(TEXT.length > 15);
  await fc.assert(
    fc.asyncProperty(damaged, async ({ name, text }) => {
      await checkImport(text, name);
    }),
    config,
  );
});

test('fuzz import: JSON documents of any shape never throw', async () => {
  await fc.assert(
    fc.asyncProperty(fc.json({ maxDepth: 4 }), fc.constantFrom('a.json', 'a.excalidraw', ''), async (json, name) => {
      await checkImport(json, name);
      await checkImport(`{"elements":${json},"nodes":${json},"edges":${json},"type":"excalidraw"}`, name);
    }),
    config,
  );
});

test('fuzz import: a damaged Visio archive is converted or refused with an error, never hangs', async () => {
  assert.equal(VSDX.length, 3);
  await fc.assert(
    fc.asyncProperty(
      fc.constantFrom(...VSDX),
      fc.array(fc.tuple(fc.nat(60000), fc.nat(255)), { maxLength: 6 }),
      fc.nat(60000),
      async (original, flips, cut) => {
        const bytes = original.slice(0, Math.max(1, cut));
        flips.forEach(([at, value]) => {
          if (at < bytes.length) bytes[at] = value;
        });
        const started = performance.now();
        try {
          assert.equal(typeof (await vsdxToXml(bytes)), 'string');
        } catch (error) {
          assert.ok(error instanceof Error);
        }
        assert.ok(performance.now() - started < TIME_LIMIT_MS, 'the Visio unpacking is too slow');
      },
    ),
    config,
  );
});
