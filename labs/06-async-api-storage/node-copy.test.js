import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyElement } from '../../site/js/utils/node-copy.js';

test('a one-line block is copied under a new id and shifted when it has a place', () => {
  const code = 'diagram flowchart\nprocess A1 "Work" pos=100x50\nprocess B1 "Next"\nflow A1 -> B1';
  const out = copyElement(code, 'A1');
  assert.equal(out.id, 'A2');
  assert.match(out.code, /\nprocess A2 "Work" pos=140x90$/);
  assert.equal(copyElement(code, 'B1').code.endsWith('process B2 "Next"'), true);
});

test('a block with a body is copied whole', () => {
  const code = 'diagram erd\nentity E1 {\n  id: int pk\n}';
  assert.equal(copyElement(code, 'E1').code, `${code}\nentity E2 {\n  id: int pk\n}`);
});

test('an unclosed body runs to the end, an id without letters gets a default prefix, an unknown id gives null', () => {
  assert.equal(copyElement('diagram x\nclass C1 {\n  a', 'C1').code, 'diagram x\nclass C1 {\n  a\nclass C2 {\n  a');
  assert.equal(copyElement('diagram x\nvertex 1', '1').id, 'N1');
  assert.equal(copyElement('diagram x', 'Q'), null);
});
