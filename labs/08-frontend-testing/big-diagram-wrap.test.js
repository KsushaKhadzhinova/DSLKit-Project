// A model of a hundred blocks must not be drawn as a strip tens of times wider than high: long chains wrap into bands.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseDiagram, renderNotation } from '../../site/js/notations/index.js';
import { bandCount, wrapRanks, MAX_STRIP } from '../../site/js/notations/wrap.js';
import { defects } from './layout-check.js';

const COUNT = 100;
const MAX_ASPECT = 3;

const chain = (head, kind, edge, count = COUNT) =>
  [
    head,
    ...Array.from({ length: count }, (_, i) => `${kind} n${i} "Step ${i}"`),
    ...Array.from({ length: count - 1 }, (_, i) => `${edge} n${i} -> n${i + 1}`),
  ].join('\n');

const MODELS = {
  idef3: chain('diagram idef3 "Big"', 'uob', 'precedence'),
  bpmn: chain('diagram bpmn "Big"', 'task', 'flow'),
  gost: chain('diagram gost "Big"', 'process', 'flow'),
  'uml activity': chain('diagram uml activity "Big"', 'action', 'flow'),
  'uml state': chain('diagram uml state "Big"', 'state', 'transition'),
  'uml overview': chain('diagram uml overview "Big"', 'interaction', 'flow'),
  mindmap: [
    'diagram mindmap "Big"',
    'root n0 "Root"',
    ...Array.from({ length: COUNT - 1 }, (_, i) => `topic n${i + 1} "Topic ${i + 1}"`),
    ...Array.from({ length: COUNT - 1 }, (_, i) => `branch n${i} -> n${i + 1}`),
  ].join('\n'),
};

for (const [name, source] of Object.entries(MODELS)) {
  test(`${name} with ${COUNT} elements is not drawn as an extremely long strip`, () => {
    const model = parseDiagram(source);
    assert.equal(model.nodes.length, COUNT);
    const svg = renderNotation(model);
    const [, width, height] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg).map(Number);
    assert.ok(Math.max(width, height) / Math.min(width, height) <= MAX_ASPECT, `${width}x${height}`);
    assert.equal(svg.match(/class="notation__node"/g).length, COUNT);
    assert.deepEqual(
      defects(svg).filter((text) => /text|symbol/i.test(String(text))),
      [],
    );
  });
}

test('a short chain keeps its single row', () => {
  const source = chain('diagram bpmn "Short"', 'task', 'flow', 8);
  const [, width, height] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(renderNotation(parseDiagram(source))).map(Number);
  assert.ok(width > height * 3);
});

test('the number of bands is one for a strip that is short or not extreme', () => {
  assert.equal(bandCount(MAX_STRIP, 100, 20), 1);
  assert.equal(bandCount(MAX_STRIP * 2, MAX_STRIP, 20), 1);
  assert.ok(bandCount(20000, 100, 100) > 5);
});

test('every second band runs backwards, so a band ends next to the start of the next one', () => {
  const ranks = Array.from({ length: 40 }, (_, i) => ({ at: 100 * i + 50, span: 100 }));
  const wrapped = wrapRanks(ranks, 100);
  assert.ok(wrapped.bands > 1);
  const bands = [...new Set(wrapped.place.map((slot) => slot.band))];
  assert.equal(bands.length, wrapped.bands);
  const last = wrapped.place.findLast((slot) => slot.band === 0);
  const next = wrapped.place.find((slot) => slot.band === 1);
  assert.ok(Math.abs(last.main - next.main) <= 100);
});

test('an empty list of ranks is one empty band', () => {
  assert.deepEqual(wrapRanks([], 100), { bands: 1, length: 0, place: [] });
});
