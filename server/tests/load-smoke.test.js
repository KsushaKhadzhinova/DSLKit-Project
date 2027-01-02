'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { percentile, summarize } = require('../scripts/load-smoke');

test('percentile takes the nearest rank and survives an empty list', () => {
  assert.equal(percentile([], 95), 0);
  assert.equal(percentile([5, 1, 3, 2, 4], 50), 3);
  assert.equal(
    percentile(
      Array.from({ length: 100 }, (_, i) => i + 1),
      95,
    ),
    95,
  );
});

test('summarize passes a clean run', () => {
  const out = summarize(
    [
      { step: 'login', status: 200, ms: 10 },
      { step: 'read', status: 200, ms: 20 },
    ],
    100,
  );
  assert.equal(out.ok, true);
  assert.deepEqual(
    out.rows.map((r) => r.step),
    ['login', 'read'],
  );
});

test('summarize fails on 5xx, failed requests, slow p95 and an empty run', () => {
  const out = summarize(
    [
      { step: 'a', status: 500, ms: 500 },
      { step: 'a', status: 0, ms: 1 },
      { step: 'a', status: 401, ms: 1 },
    ],
    100,
  );
  assert.equal(out.ok, false);
  assert.equal(out.problems.length, 3);
  assert.deepEqual(summarize([], 100).problems, ['no requests were made']);
});
