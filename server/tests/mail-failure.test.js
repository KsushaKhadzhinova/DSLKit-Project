'use strict';
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, uniqueEmail } = require('./helpers');

const REQUEST = '/api/auth/password-reset/request';

describe('password reset when the mail provider refuses (T022)', () => {
  let s;
  let fail = true;
  let firstUser;
  before(async () => {
    const mailer = {
      sendEmailConfirmation: async (mail) => void s.letters.push({ ...mail, kind: 'confirm' }),
      sendPasswordReset: async () => {
        if (fail) throw Object.assign(new Error('refused for victim@example.test key re_secret'), { name: 'MailProviderRefused', status: 403 });
      },
    };
    s = await startServer({ mailer });
  });
  after(() => s.close());

  test('the unsent link is revoked and the first answer is the usual 202', async () => {
    const user = await s.signup();
    firstUser = user;
    const known = await s.api('POST', REQUEST, { body: { email: firstUser.email } });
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
    // Registration needs a letter too, so during the pause the account of the first test is used.
    const known = await s.api('POST', REQUEST, { body: { email: firstUser.email } });
    const unknown = await s.api('POST', REQUEST, { body: { email: uniqueEmail('nobody') } });
    assert.equal(known.status, 503);
    assert.equal(unknown.status, 503);
    assert.deepEqual(known.body, unknown.body);
    assert.equal(known.body.error.code, 'mail_unavailable');
    assert.equal(await s.db.PasswordReset.count({ where: { userId: firstUser.id, usedAt: null } }), 0);
    fail = false;
    s.clock.advance(6 * 60_000);
    assert.equal((await s.api('POST', REQUEST, { body: { email: firstUser.email } })).status, 202);
  });
});

describe('a refusal of one recipient does not switch mail off for everyone', () => {
  const cases = [
    [422, 'recipient refused', 202],
    [404, 'recipient refused', 202],
    [500, 'provider failure', 503],
    [429, 'provider rate limit', 503],
    [undefined, 'network failure', 503],
  ];
  for (const [status, label, expected] of cases) {
    test(`status ${status} (${label}) leaves password reset ${expected === 202 ? 'open' : 'paused'}`, async () => {
      const ref = {};
      const mailer = {
        sendEmailConfirmation: async (mail) => void ref.s.letters.push({ ...mail, kind: 'confirm' }),
        sendPasswordReset: async () => {
          throw Object.assign(new Error('x'), { name: 'MailProviderRefused', status });
        },
      };
      const s = await startServer({ mailer });
      ref.s = s;
      try {
        const user = await s.signup();
        assert.equal((await s.api('POST', REQUEST, { body: { email: user.email } })).status, 202);
        // The failure handler runs after the answer; wait until the link is revoked.
        for (let i = 0; i < 100; i += 1) {
          if ((await s.db.PasswordReset.count({ where: { userId: user.id, usedAt: null } })) === 0) break;
          await new Promise((r) => setTimeout(r, 50));
        }
        const other = await s.signup();
        assert.equal((await s.api('POST', REQUEST, { body: { email: other.email } })).status, expected);
      } finally {
        await s.close();
      }
    });
  }
});

describe('log of the failure', () => {
  test('carries status and reason, never the address, the link or the key', async () => {
    const lines = [];
    const { createApp } = require('../src/app');
    const { loadConfig } = require('../src/config');
    const { createDatabase } = require('../src/db');
    const { randomSecret, pgDatabase } = require('./helpers');
    const pg = await pgDatabase();
    const config = loadConfig(
      { NODE_ENV: 'test', DATABASE_URL: pg.url, JWT_SECRET: randomSecret(), BCRYPT_ROUNDS: '4' },
      { passwordResetRequestRateMax: 1000, loginRateMax: 1000, generalRateMax: 100000, registerRateMax: 1000 },
    );
    const db = await createDatabase(config);
    const mailer = {
      sendEmailConfirmation: async () => {},
      sendPasswordReset: async () => Promise.reject(Object.assign(new Error('x victim@example.test'), { name: 'MailProviderRefused', status: 429 })),
    };
    const { app } = createApp({ config, db, logger: { error: (m) => lines.push(m), info() {} }, mailer });
    const server = await new Promise((r) => {
      const x = app.listen(0, '127.0.0.1', () => r(x));
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    const post = (path, body) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    await post('/api/auth/register', { email: 'victim@example.test', displayName: 'V' });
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

test('the account letters go through the transport with the address, a subject and the link', async () => {
  const { accountMailer } = require('../src/mail-text');
  const sent = [];
  const mailer = accountMailer({ send: async (mail) => void sent.push(mail) });
  const mail = { to: 'a@example.test', link: 'https://dslkit.app/x', expiresAt: new Date(0), language: 'en' };
  await mailer.sendPasswordReset(mail);
  await mailer.sendEmailConfirmation(mail);
  await mailer.sendRegistrationNotice(mail);
  assert.equal(sent.length, 3);
  for (const letter of sent) {
    assert.equal(letter.to, mail.to);
    assert.ok(letter.subject);
    assert.ok(letter.text.includes(mail.link));
  }
});

test('a confirmation link that cannot be revoked after a mail failure is logged', async () => {
  const lines = [];
  const s = await startServer({
    mailer: {
      sendEmailConfirmation: async () => {
        s.db.EmailConfirmation.update = async () => Promise.reject(new Error('database is gone'));
        throw new Error('refused');
      },
    },
    logger: { error: (line) => lines.push(line), info() {} },
  });
  const email = uniqueEmail('lost');
  const answer = await s.api('POST', '/api/auth/register', { body: { email, displayName: 'Lost' } });
  assert.equal(answer.status, 202);
  for (let i = 0; i < 100 && !lines.some((l) => l.includes('could not be revoked')); i += 1) await new Promise((r) => setTimeout(r, 50));
  assert.ok(lines.some((l) => l.includes('could not be revoked')));
  await s.close();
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
