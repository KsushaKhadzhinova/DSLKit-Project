'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRateLimiter, clientKey } = require('../src/rate-limit');

test('IPv6 clients share one key per /64, IPv4 stays whole (B-03)', () => {
  assert.equal(clientKey('203.0.113.7'), '203.0.113.7');
  assert.equal(clientKey('::ffff:203.0.113.7'), '203.0.113.7');
  assert.equal(clientKey('2001:db8:1:2:aaaa:bbbb:cccc:dddd'), clientKey('2001:DB8:1:2::1'));
  assert.equal(clientKey('2001:db8:1:2:aaaa:bbbb:cccc:dddd'), '2001:db8:1:2');
  assert.notEqual(clientKey('2001:db8:1:3::1'), clientKey('2001:db8:1:2::1'));
  assert.equal(clientKey('::1'), '0:0:0:0');
  assert.equal(clientKey('2001:db8::'), '2001:db8:0:0');
  assert.equal(clientKey('2001:db8:0:0:0:0:0:1'), '2001:db8:0:0');
});

test('the limiter and the counter count one /64 together (B-03)', async () => {
  const keys = [];
  const sequelize = { query: async (_sql, { replacements }) => (keys.push(replacements.key), [{ count: 1, resetAt: new Date(60_000) }]) };
  const limit = createRateLimiter(() => 0, sequelize);
  await new Promise((resolve) => limit({ name: 'x', max: 1, windowMinutes: 1 })({ ip: '2001:db8:1:2::1' }, null, resolve));
  const c = limit.counter({ name: 'c', max: 1, windowMinutes: 1 });
  await c.add('2001:db8:1:2::9');
  await c.blocked('2001:db8:1:2::9');
  assert.deepEqual(keys, ['x:2001:db8:1:2', 'c:2001:db8:1:2', 'c:2001:db8:1:2']);
});
