import assert from 'node:assert/strict';
import test from 'node:test';
import { parseDsl } from '../site/js/utils/dataParser.js';

test('a box header with many braces after pos is read quickly', () => {
  const started = Date.now();
  const model = parseDsl(`diagram a\nbox A1 "x" pos=1,2${'{'.repeat(40)}!`);
  assert.equal(model.boxes.length, 0);
  assert.ok(Date.now() - started < 1000);
});

test('a box header keeps its position before the brace', () => {
  const model = parseDsl('diagram a\nbox A1 "x" pos=10,20{\n}');
  assert.equal(model.boxes.length, 1);
});
