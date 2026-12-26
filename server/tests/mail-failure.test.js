'use strict';
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, uniqueEmail } = require('./helpers');

const REQUEST = '/api/auth/password-reset/request';

describe('password reset when the mail provider refuses (T022)', () => {
  let s;
  let fail = true;
  before(async () => {
    const mailer = {
      sendPasswordReset: async () => {
        if (fail) throw Object.assign(new Error('refused for victim@example.test key re_secret'), { name: 'MailProviderRefused', status: 403 });
      },
    };
    s = await startServer({ mailer });
  });
  after(() => s.close());

  test('the unsent link is revoked and the first answer is the usual 202', async () => {
    const user = await s.signup();
    const known = await s.api('POST', REQUEST, { body: { email: user.email } });
    assert.equal(known.status, 202);
    // The revocation runs after the 202 is sent; wait for it instead of a fixed 50 ms that fails on a slow runner.
    let rows = [];
    for (let i = 0; i < 100; i += 1) {
      rows = await s.db.PasswordReset.findAll({ where: { userId: user.id } });
      if (rows.length === 1 && rows[0].usedAt !== null) break;
      await new Promise((r) => setTimeout(r, 50));
    }
    assert.equal(rows.length, 1);
    assert.notEqual(rows[0].usedAt, null, 'the unsent link is revoked');
  });

  test('afterwards every address, known or not, gets the same honest 503 until the pause ends', async () => {
    const user = await s.signup();
    const known = await s.api('POST', REQUEST, { body: { email: user.email } });
    const unknown = await s.api('POST', REQUEST, { body: { email: uniqueEmail('nobody') } });
    assert.equal(known.status, 503);
    assert.equal(unknown.status, 503);
    assert.deepEqual(known.body, unknown.body);
    assert.equal(known.body.error.code, 'mail_unavailable');
    assert.equal(await s.db.PasswordReset.count({ where: { userId: user.id } }), 0);
    fail = false;
    s.clock.advance(6 * 60_000);
    assert.equal((await s.api('POST', REQUEST, { body: { email: user.email } })).status, 202);
  });
});

describe('log of the failure', () => {
  test('carries status and reason, never the address, the link or the key', async () => {
    const lines = [];
    const { createApp } = require('../src/app');
    const { loadConfig } = require('../src/config');
    const { createDatabase } = require('../src/db');
    const { randomSecret, strongPassword, pgDatabase } = require('./helpers');
    const pg = await pgDatabase();
    const config = loadConfig(
      { NODE_ENV: 'test', DATABASE_URL: pg.url, JWT_SECRET: randomSecret(), BCRYPT_ROUNDS: '4' },
      { passwordResetRequestRateMax: 1000, loginRateMax: 1000, generalRateMax: 100000, registerRateMax: 1000 },
    );
    const db = await createDatabase(config);
    const mailer = {
      sendPasswordReset: async () => Promise.reject(Object.assign(new Error('x victim@example.test'), { name: 'MailProviderRefused', status: 429 })),
    };
    const { app } = createApp({ config, db, logger: { error: (m) => lines.push(m), info() {} }, mailer });
    const server = await new Promise((r) => {
      const x = app.listen(0, '127.0.0.1', () => r(x));
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    const post = (path, body) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    await post('/api/auth/register', { email: 'victim@example.test', password: strongPassword(), displayName: 'V' });
    await post(REQUEST, { email: 'victim@example.test' });
    await new Promise((r) => setTimeout(r, 50));
    server.close();
    await db.sequelize.close();
    await pg.drop();
    assert.deepEqual(lines, ['Password reset mail failed: status=429 reason=MailProviderRefused']);
  });
});

test('/api/ready asks the database, /api/health stays cheap', async () => {
  const s = await startServer();
  try {
    assert.deepEqual((await s.api('GET', '/api/ready')).body, { status: 'ready', database: 'ok' });
    await s.db.sequelize.close();
    assert.equal((await s.api('GET', '/api/health')).status, 200);
    const down = await s.api('GET', '/api/ready');
    assert.equal(down.status, 503);
    assert.equal(down.body.database, 'down');
  } finally {
    await s.close().catch(() => {});
  }
});

test('/api/ready answers 503 when the database hangs instead of waiting for it', async () => {
  const s = await startServer({ readyTimeoutMs: 50 });
  try {
    s.db.sequelize.query = () => new Promise(() => {});
    const started = Date.now();
    const down = await s.api('GET', '/api/ready');
    assert.equal(down.status, 503);
    assert.equal(down.body.database, 'down');
    assert.ok(Date.now() - started < 2000);
  } finally {
    await s.close().catch(() => {});
  }
});
