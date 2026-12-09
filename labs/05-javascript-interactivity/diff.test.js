import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changeStarts, countChanges, diffLines, diffText, inlineRows, innerChange, sideRows } from '../../site/js/utils/diff.js';

test('diffLines marks added, removed and unchanged lines', () => {
  const ops = diffLines('a\nb\nc', 'a\nc\nd');
  assert.equal(diffText(ops), ' a\n-b\n c\n+d');
  assert.deepEqual(countChanges(ops), { add: 1, del: 1 });
  assert.deepEqual(diffLines('', ''), []);
  assert.deepEqual(diffLines('', 'x'), [{ type: 'add', text: 'x' }]);
  assert.deepEqual(diffLines('x', ''), [{ type: 'del', text: 'x' }]);
  assert.deepEqual(
    diffLines('a\nb', 'b\nc').map((op) => op.type),
    ['del', 'same', 'add'],
  );
  assert.deepEqual(
    diffLines('a\nx', 'a').map((op) => op.type),
    ['same', 'del'],
  );
  assert.deepEqual(
    diffLines('a', 'a\nx').map((op) => op.type),
    ['same', 'add'],
  );
});

test('innerChange cuts the common beginning and end of two lines', () => {
  assert.deepEqual(innerChange('box A1 "x"', 'box A1 "yy"'), { start: 8, beforeEnd: 9, afterEnd: 10 });
  assert.deepEqual(innerChange('abc', 'abc'), { start: 3, beforeEnd: 3, afterEnd: 3 });
  assert.deepEqual(innerChange('ab', 'abcd'), { start: 2, beforeEnd: 2, afterEnd: 4 });
  assert.deepEqual(innerChange('xab', 'ab'), { start: 0, beforeEnd: 1, afterEnd: 0 });
});

test('sideRows puts a removed run beside the added run and numbers both columns', () => {
  const rows = sideRows(diffLines('a\nb\nc\nd', 'a\nB\nC\nD\nE\nd'));
  assert.deepEqual(
    rows.map((row) => row.type),
    ['same', 'mod', 'mod', 'add', 'add', 'same'],
  );
  assert.equal(rows[1].left.oldNo, 2);
  assert.equal(rows[1].right.newNo, 2);
  assert.deepEqual(rows[1].inner, { start: 0, beforeEnd: 1, afterEnd: 1 });
  assert.equal(rows[4].left, null);
  assert.equal(rows[4].right.newNo, 5);
  assert.equal(rows[5].left.oldNo, 4);
  assert.equal(rows[5].right.newNo, 6);
  const gone = sideRows(diffLines('a\nb', 'a'));
  assert.equal(gone[1].type, 'del');
  assert.equal(gone[1].right, null);
  assert.deepEqual(sideRows([]), []);
});

test('inlineRows keeps one row per line and changeStarts finds the blocks', () => {
  const rows = inlineRows(diffLines('a\nb\nc', 'a\nc\nd'));
  assert.deepEqual(
    rows.map((row) => [row.type, row.left?.oldNo ?? null, row.right?.newNo ?? null]),
    [
      ['same', 1, 1],
      ['del', 2, null],
      ['same', 3, 2],
      ['add', null, 3],
    ],
  );
  assert.deepEqual(changeStarts(rows), [1, 3]);
  assert.deepEqual(changeStarts(inlineRows(diffLines('a', 'b'))), [0]);
  assert.deepEqual(changeStarts(inlineRows(diffLines('a', 'a'))), []);
});
