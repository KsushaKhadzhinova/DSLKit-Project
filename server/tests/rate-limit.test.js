'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('../src/config');
const { createDatabase } = require('../src/db');
const { createRateLimiter } = require('../src/rate-limit');
const { purgeOldRecords } = require('../src/retention');
const { randomSecret, pgDatabase } = require('./helpers');

async function open() {
  const pg = await pgDatabase();
  const config = loadConfig({ NODE_ENV: 'test', DATABASE_URL: pg.url, JWT_SECRET: randomSecret(), BCRYPT_ROUNDS: '4', DB_SYNC: 'true' });
  const db = await createDatabase(config);
  return {
    db,
    config,
    done: async () => {
      await db.sequelize.close();
      await pg.drop();
    },
  };
}
const call = (middleware, ip = '10.0.0.1') =>
  new Promise((resolve) => {
    middleware({ ip }, null, resolve);
  });

test('two instances on one database share the same counters', async () => {
  const { db, done } = await open();
  const clock = { t: 1_800_000_000_000 };
  const a = createRateLimiter(() => clock.t, db.sequelize);
  const b = createRateLimiter(() => clock.t, db.sequelize);
  const rule = { name: 'shared', max: 3, windowMinutes: 15 };
  assert.equal(await call(a(rule)), undefined);
  assert.equal(await call(b(rule)), undefined);
  assert.equal(await call(a(rule)), undefined);
  const blocked = await call(b(rule));
  assert.equal(blocked.status, 429);
  assert.equal(blocked.code, 'rate_limited');
  assert.equal(blocked.retryAfter, 900);
  assert.equal(await call(a(rule), '10.0.0.2'), undefined);
  clock.t += 16 * 60_000;
  assert.equal(await call(b(rule)), undefined);
  await done();
});

test('parallel hits are all counted', async () => {
  const { db, done } = await open();
  const limit = createRateLimiter(() => 1_800_000_000_000, db.sequelize);
  const results = await Promise.all(Array.from({ length: 10 }, () => call(limit({ name: 'burst', max: 4, windowMinutes: 1 }))));
  assert.equal(results.filter((r) => r === undefined).length, 4);
  assert.equal(results.filter((r) => r?.status === 429).length, 6);
  await done();
});

test('a counter is read without counting, and an expired window reads as empty', async () => {
  const { db, done } = await open();
  const clock = { t: 1_800_000_000_000 };
  const counter = createRateLimiter(() => clock.t, db.sequelize).counter({ name: 'fails', max: 2, windowMinutes: 10 });
  assert.equal(await counter.blocked('u1'), false);
  assert.equal(await counter.retryAfter('u1'), 0);
  await counter.add('u1');
  assert.equal(await counter.blocked('u1'), false);
  await counter.add('u1');
  assert.equal(await counter.blocked('u1'), true);
  assert.equal(await counter.retryAfter('u1'), 600);
  assert.equal(await counter.blocked('u2'), false);
  clock.t += 11 * 60_000;
  assert.equal(await counter.blocked('u1'), false);
  await counter.add('u1');
  assert.equal(await counter.blocked('u1'), false);
  await done();
});

test('a failing database is passed on as an error, not as a free pass', async () => {
  const boom = new Error('down');
  const limit = createRateLimiter(Date.now, { query: async () => Promise.reject(boom) });
  assert.equal(await call(limit({ name: 'x', max: 1, windowMinutes: 1 })), boom);
});

test('the purge drops expired windows only', async () => {
  const { db, config, done } = await open();
  const t = 1_800_000_000_000;
  await db.RateLimit.bulkCreate([
    { key: 'old:1', count: 5, resetAt: new Date(t - 1000) },
    { key: 'live:1', count: 1, resetAt: new Date(t + 60_000) },
  ]);
  await purgeOldRecords({ db, config, now: () => t });
  assert.deepEqual(
    (await db.RateLimit.findAll()).map((r) => r.key),
    ['live:1'],
  );
  await done();
});
