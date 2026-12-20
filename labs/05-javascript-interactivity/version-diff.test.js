import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareVersions } from '../../site/js/utils/version-diff.js';

const NL = String.fromCharCode(10);
const src = (...lines) => lines.join(NL);

test('tells the changed lines, the added and removed elements and the change of the counts', () => {
  const before = src('diagram dag "T"', 'task a "A"', 'task b "B"', 'depend a -> b');
  const after = src('diagram dag "T"', 'task a "A"', 'task c "C"', 'task b "B"', 'depend a -> c', 'depend c -> b');
  const result = compareVersions(before, after);
  assert.equal(result.same, false);
  assert.deepEqual(result.added, ['c']);
  assert.deepEqual(result.removed, []);
  assert.equal(result.delta.nodes, 1);
  assert.equal(result.delta.links, 1);
  assert.ok(result.lines.some((line) => line.type === 'add' && line.text === 'task c "C"'));
});

test('identical versions are the same and a removed element is listed; works for entities too', () => {
  const code = src('diagram erd "X"', 'entity A {', '  id int pk', '}', 'entity B {', '  id int pk', '}');
  assert.equal(compareVersions(code, code).same, true);
  const result = compareVersions(code, src('diagram erd "X"', 'entity A {', '  id int pk', '}'));
  assert.deepEqual(result.removed, ['B']);
  assert.equal(compareVersions('', '').same, true);
});
