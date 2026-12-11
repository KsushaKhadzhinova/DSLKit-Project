import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('security.txt names a contact, an expiry date and its own address', () => {
  const text = readFileSync('site/.well-known/security.txt', 'utf8');
  assert.match(text, /^Contact: mailto:\S+@dslkit\.app$/m);
  assert.match(text, /^Expires: \d{4}-\d{2}-\d{2}T[\d:.]+Z$/m);
  assert.match(text, /^Canonical: https:\/\/dslkit\.app\/\.well-known\/security\.txt$/m);
  assert.match(readFileSync('.github/workflows/pages.yml', 'utf8'), /include-hidden-files: true/);
});

test('favicon.ico is a real icon file', () => {
  assert.deepEqual([...readFileSync('site/favicon.ico').subarray(0, 4)], [0, 0, 1, 0]);
});
