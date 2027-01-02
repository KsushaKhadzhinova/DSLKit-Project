import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_INPUT_BYTES, isTooLarge } from '../../site/js/utils/input-limit.js';

test('the limit counts UTF-8 bytes, not characters', () => {
  assert.equal(isTooLarge('a'.repeat(MAX_INPUT_BYTES)), false);
  assert.equal(isTooLarge('a'.repeat(MAX_INPUT_BYTES + 1)), true);
  assert.equal(isTooLarge('я'.repeat(MAX_INPUT_BYTES / 2)), false);
  assert.equal(isTooLarge('я'.repeat(MAX_INPUT_BYTES / 2 + 1)), true);
  assert.equal(isTooLarge('€'.repeat(Math.floor(MAX_INPUT_BYTES / 3))), false);
  assert.equal(isTooLarge('€'.repeat(Math.floor(MAX_INPUT_BYTES / 3) + 1)), true);
  assert.equal(isTooLarge(''), false);
});
