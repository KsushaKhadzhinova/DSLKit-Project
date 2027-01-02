import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseDiagram, renderNotation } from '../../site/js/notations/index.js';
import { gridStats } from '../../site/js/notations/grid.js';

// Benchmark with a ceiling far above the normal time: it guards against a return to work that grows with the square of the diagram.
const dfd = (blocks, links) => {
  const lines = ['diagram dfd "Large"'];
  const kinds = ['entity', 'process', 'store'];
  for (let i = 0; i < blocks; i += 1) lines.push(`${kinds[i % 3]} n${i} "Block ${i}"`);
  for (let i = 0; i < links; i += 1) lines.push(`flow n${i % blocks} -> n${((i % blocks) + 1 + (i >= blocks ? 3 : 0)) % blocks} "l${i}"`);
  return lines.join('\n');
};

const petri = (blocks, links) => {
  const lines = ['diagram petri "Large"'];
  for (let i = 0; i < blocks; i += 1) lines.push(`${i % 2 === 0 ? 'place' : 'transition'} n${i} "B${i}"`);
  for (let i = 0; i < links; i += 1) lines.push(`arc n${i % blocks} -> n${((i % blocks) + 1) % blocks} "l${i}"`);
  return lines.join('\n');
};

for (const [blocks, links, ceiling] of [
  [1000, 2000, 30000],
  [10000, 20000, 120000],
]) {
  test(`${blocks} blocks and ${links} links: reading the DSL stays near linear`, () => {
    const started = performance.now();
    const model = parseDiagram(dfd(blocks, links));
    assert.equal(model.nodes.length, blocks);
    assert.equal(model.edges.length, links);
    assert.ok(performance.now() - started < ceiling, 'took too long');
  });
}

test('2000 blocks and 2000 arcs: label placement asks the grid, not every block', () => {
  const model = parseDiagram(petri(2000, 2000));
  assert.equal(model.edges.length, 2000);
  gridStats.returned = 0;
  const started = performance.now();
  assert.ok(renderNotation(model).includes('notation__edge'));
  // A label sees the blocks near it, so the answers per label are bounded by the density of blocks, not by their number.
  assert.ok(gridStats.returned < 2000 * 7 * 40, `grid answers: ${gridStats.returned}`);
  assert.ok(performance.now() - started < 120000, 'took too long');
});
