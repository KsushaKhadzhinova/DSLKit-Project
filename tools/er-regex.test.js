// The entity header and the subtype list of ERD are read without super-linear backtracking.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseDiagram } from '../site/js/notations/index.js';

test('entity headers still read with and without a brace', () => {
  for (const line of ['entity A', 'entity A {', 'entity A{', 'entity A pos=1,2 {']) {
    const model = parseDiagram(`diagram erd "T"\n${line}\n}`);
    assert.equal(model.entities[0]?.id ?? model.entities[0]?.name, 'A', line);
  }
});

test('a very long run of spaces after an entity is read in short time', () => {
  const started = Date.now();
  parseDiagram(`diagram erd "T"\nentity A${' '.repeat(50000)}!`);
  parseDiagram(`diagram erd "T"\nentity A { ${' '.repeat(50000)}x`);
  assert.ok(Date.now() - started < 1500);
});
