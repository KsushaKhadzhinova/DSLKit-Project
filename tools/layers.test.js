import assert from 'node:assert/strict';
import test from 'node:test';
import { backEdgesOf, edgesAmong, rankOf } from '../site/js/notations/layers.js';
import { parseDiagram, renderNotation } from '../site/js/notations/index.js';

const nodes = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
const edge = (from, to) => ({ from, to });

test('the edge that closes a cycle and a self loop are back edges', () => {
  const edges = [edge('a', 'b'), edge('b', 'c'), edge('c', 'a'), edge('d', 'd')];
  assert.deepEqual([...backEdgesOf(nodes, edges)], [edges[2], edges[3]]);
});

test('the rank is the longest path, whatever the order of the edges, also with parallel edges', () => {
  const edges = [edge('c', 'd'), edge('a', 'd'), edge('b', 'c'), edge('a', 'b'), edge('a', 'b')];
  assert.deepEqual(Object.fromEntries(rankOf(nodes, edges, new Set())), { a: 0, b: 1, c: 2, d: 3 });
});

test('only edges between the given nodes stay', () => {
  const edges = [edge('a', 'b'), edge('a', 'z'), edge('z', 'b')];
  assert.deepEqual(edgesAmong(nodes, edges), [edges[0]]);
});

// The layout runs while the user types, so it must not grow with nodes times edges. The limit is generous for a loaded CI runner:
// the old code needed more than 8 seconds of processor time for this flowchart, the present one well under one.
test('a flowchart of 2000 blocks is drawn without quadratic ranking', () => {
  const n = 2000;
  const source = [
    'diagram gost "Long"',
    'start s "Start"',
    ...Array.from({ length: n }, (_, i) => `process p${i} "Step ${i}"`),
    'end e "End"',
    'flow s -> p0',
    ...Array.from({ length: n - 1 }, (_, i) => `flow p${i} -> p${i + 1}`),
    `flow p${n - 1} -> e`,
  ].join('\n');
  const model = parseDiagram(source);
  const before = process.cpuUsage();
  const svg = renderNotation(model);
  const spent = process.cpuUsage(before);
  assert.equal(svg.match(/class="notation__node"/g).length, n + 2);
  assert.ok((spent.user + spent.system) / 1000 < 5000);
});

test('a chain of 20000 nodes is walked without overflowing the call stack', () => {
  const chain = Array.from({ length: 20000 }, (_, i) => ({ id: `n${i}` }));
  const links = chain.slice(1).map((node, i) => edge(`n${i}`, node.id));
  links.push(edge('n19999', 'n0'));
  assert.deepEqual([...backEdgesOf(chain, links)], [links[links.length - 1]]);
});

test('empty dfd and gost diagrams have a finite size', () => {
  ['dfd', 'gost'].forEach((kind) => {
    const svg = renderNotation(parseDiagram(`diagram ${kind} "Empty"`));
    assert.doesNotMatch(svg, /NaN|Infinity/);
  });
});

test('positioned blocks pushed onto one centre by long labels still get finite arrows', () => {
  const label = 'w'.repeat(100);
  const source = [
    'diagram dag "Wide"',
    `task a "A ${label}" pos=110x90`,
    `task b "B ${label}" pos=310x90`,
    'depend a -> b',
  ].join('\n');
  assert.doesNotMatch(renderNotation(parseDiagram(source)), /NaN|Infinity/);
});
