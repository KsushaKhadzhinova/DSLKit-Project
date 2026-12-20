const { test } = require('node:test');
const assert = require('node:assert/strict');
const { passwordProblem } = require('../src/security/password-policy');

test('a common word with digits added at the end is still refused', () => {
  assert.match(passwordProblem('Password99999'), /too common/);
  assert.match(passwordProblem('welcome2024'), /too common/);
});

test('a long run of digits is checked in linear time and is not a common word', () => {
  const started = Date.now();
  assert.equal(passwordProblem(`${'0'.repeat(60)}xy`), undefined);
  assert.ok(Date.now() - started < 200);
});

test('a password of digits only reduces to an empty text, which is not a common word', () => {
  assert.equal(passwordProblem('4815162342'), undefined);
});
