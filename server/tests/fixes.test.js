'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, uniqueEmail } = require('./helpers');

test('a password with Cyrillic letters and a digit is accepted (DV-05)', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const password = 'Пароль-2026-тест';
  const res = await s.api('POST', '/api/auth/register', { body: { email: uniqueEmail(), password, displayName: 'Ксения' } });
  assert.equal(res.status, 202);
  const noDigit = await s.api('POST', '/api/auth/register', { body: { email: uniqueEmail(), password: 'ПарольБезЦифры', displayName: 'X' } });
  assert.equal(noDigit.status, 400);
});

test('two administrators deleting themselves at once leave one (DV-03)', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const a = await s.signup('admin');
  const b = await s.signup('admin');
  const remove = (who) => s.api('DELETE', '/api/me', { token: who.token, body: { password: who.password } });
  const results = await Promise.all([remove(a), remove(b)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [204, 409]);
  assert.equal(await s.db.User.count({ where: { role: 'admin' } }), 1);
});

test('request log rows of a deleted account do not outlive it (DV-04)', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const u = await s.signup();
  for (let i = 0; i < 5; i += 1) await s.api('GET', '/api/me', { token: u.token });
  assert.equal((await s.api('DELETE', '/api/me', { token: u.token, body: { password: u.password } })).status, 204);
  assert.equal(await s.db.RequestLog.count({ where: { userId: u.id } }), 0);
});
