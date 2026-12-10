import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_RUN_DELAY_MS, RUN_DELAY_MS, runDelay } from '../../site/js/components/code-input.js';

test('the pause before drawing grows with the code and stays within its limits', () => {
  const lines = (count) => Array.from({ length: count }, () => 'a').join('\n');
  assert.equal(runDelay(''), RUN_DELAY_MS);
  assert.equal(runDelay(lines(250)), RUN_DELAY_MS);
  assert.equal(runDelay(lines(1500)), 900);
  assert.equal(runDelay(lines(10000)), MAX_RUN_DELAY_MS);
});
