import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkNewWorkflows, findAiMarks, findCrlf, run, selectFiles } from '../ci/pr-precheck.mjs';

test('selectFiles filters by extension', () => {
  assert.deepEqual(selectFiles(['a.js', 'b.png'], /\.js$/), ['a.js']);
});

test('findCrlf flags CR only', () => {
  assert.equal(findCrlf('a.js', 'x\r\ny').length, 1);
  assert.deepEqual(findCrlf('a.js', 'x\ny'), []);
});

test('findAiMarks flags AI trailers', () => {
  assert.equal(findAiMarks('fix\n\nCo-Authored-By: X\nGenerated with tool').length, 2);
  assert.deepEqual(findAiMarks('fix: plain'), []);
});

test('new advisory or aggregate workflows must be listed', () => {
  const read = (f) => (f.includes('adv') ? 'continue-on-error: true' : f.includes('agg') ? '\n  passed:\n' : 'plain');
  const out = checkNewWorkflows(['.github/workflows/adv.yml', '.github/workflows/agg.yml', '.github/workflows/ok.yml'], read, "'agg.yml'");
  assert.equal(out.length, 1);
  assert.match(out[0], /adv\.yml/);
});

test('run passes on an empty diff', () => {
  const out = [];
  assert.equal(
    run('HEAD', (m) => out.push(m)),
    0,
  );
  assert.deepEqual(out, ['pr-precheck: ok']);
});
