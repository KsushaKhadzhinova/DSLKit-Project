import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arrangeNodes, arrangeCode } from '../../site/js/utils/node-align.js';

const three = [
  { id: 'A', cx: 0, cy: 10 },
  { id: 'B', cx: 30, cy: 50 },
  { id: 'C', cx: 90, cy: 20 },
];

test('align-x and align-y put the centres on one line', () => {
  assert.deepEqual(
    arrangeNodes(three, 'align-x').map((n) => n.cx),
    [40, 40, 40],
  );
  assert.deepEqual(
    arrangeNodes(three, 'align-y').map((n) => n.cy),
    [80 / 3, 80 / 3, 80 / 3],
  );
});

test('spread-x makes equal gaps and keeps the outer blocks', () => {
  assert.deepEqual(
    arrangeNodes(three, 'spread-x').map((n) => n.cx),
    [0, 45, 90],
  );
  assert.deepEqual(
    arrangeNodes(three, 'spread-y').map((n) => [n.id, n.cy]),
    [
      ['A', 10],
      ['C', 30],
      ['B', 50],
    ],
  );
});

test('too few blocks or an unknown mode give null', () => {
  assert.equal(arrangeNodes(three.slice(0, 1), 'align-x'), null);
  assert.equal(arrangeNodes(three.slice(0, 2), 'spread-x'), null);
  assert.equal(arrangeNodes(three, 'zoom'), null);
  assert.equal(arrangeCode('x', three.slice(0, 1), 'align-x'), null);
});

test('arrangeCode writes pos= for every block and fails on an unknown block', () => {
  const code = 'diagram flowchart\nprocess A "a"\nprocess B "b"\nprocess C "c"';
  const out = arrangeCode(code, three, 'align-x');
  assert.match(out, /process A "a" pos=40x10/);
  assert.match(out, /process C "c" pos=40x20/);
  assert.equal(arrangeCode(code, [...three, { id: 'Z', cx: 1, cy: 1 }], 'align-x'), null);
});
