'use strict';
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, strongPassword, uniqueEmail, randomSecret } = require('./helpers');
const { createLogMailer } = require('../src/mailer');
const { loadConfig } = require('../src/config');

const REQUEST = '/api/auth/password-reset/request';
const CONFIRM = '/api/auth/password-reset/confirm';
const tokenOf = (mail) => new URL(mail.link).hash.replace('#token=', '');

describe('password reset', () => {
  let s;
  before(async () => {
    s = await startServer();
  });
  after(() => s.close());

  const ask = (email) => s.api('POST', REQUEST, { body: { email } });
  const lastMail = () => s.mails[s.mails.length - 1];

  test('the answer is the same for a known and an unknown address', async () => {
    const user = await s.signup();
    const known = await ask(user.email);
    const unknown = await ask(uniqueEmail('nobody'));
    assert.equal(known.status, 202);
    assert.equal(unknown.status, 202);
    assert.deepEqual(known.body, unknown.body);
    assert.equal(s.mails.filter((m) => m.to === user.email).length, 1);
    assert.equal(s.mails.filter((m) => m.to.startsWith('nobody')).length, 0);
  });

  test('the email is matched in any letter case and the link carries the token in the fragment', async () => {
    const user = await s.signup();
    await ask(user.email.toUpperCase());
    const mail = lastMail();
    assert.equal(mail.to, user.email);
    assert.match(mail.link, /^http:\/\/localhost:5173\/app\/reset\.html#token=[\w-]{43}$/);
    assert.ok(mail.expiresAt.getTime() > s.clock.now);
  });

  test('only a hash of the token is stored, and it expires', async () => {
    const user = await s.signup();
    await ask(user.email);
    const token = tokenOf(lastMail());
    const rows = await s.db.PasswordReset.findAll({ where: { userId: user.id } });
    assert.equal(rows.length, 1);
    assert.notEqual(rows[0].tokenHash, token);
    assert.match(rows[0].tokenHash, /^[0-9a-f]{64}$/);
    assert.equal(rows[0].expiresAt.getTime(), s.clock.now + s.config.limits.passwordResetTokenMinutes * 60_000);
  });

  test('a new password applies, the old one stops working, the token works once', async () => {
    const user = await s.signup();
    await ask(user.email);
    const token = tokenOf(lastMail());
    s.clock.advance(1000);
    const fresh = strongPassword();
    const done = await s.api('POST', CONFIRM, { body: { token, password: fresh } });
    assert.equal(done.status, 204);
    assert.equal((await s.api('POST', '/api/auth/login', { body: { email: user.email, password: user.password } })).status, 401);
    s.clock.advance(2000);
    assert.equal((await s.api('POST', '/api/auth/login', { body: { email: user.email, password: fresh } })).status, 200);
    const again = await s.api('POST', CONFIRM, { body: { token, password: strongPassword() } });
    assert.equal(again.status, 400);
    assert.equal(again.body.error.code, 'invalid_reset_token');
  });

  test('every session ends: refresh tokens and access tokens issued before the reset', async () => {
    const user = await s.signup();
    const second = await s.api('POST', '/api/auth/login', { body: { email: user.email, password: user.password } });
    assert.equal((await s.api('GET', '/api/me', { token: user.token })).status, 200);
    s.clock.advance(5000);
    await ask(user.email);
    s.clock.advance(5000);
    assert.equal((await s.api('POST', CONFIRM, { body: { token: tokenOf(lastMail()), password: strongPassword() } })).status, 204);
    assert.equal((await s.api('GET', '/api/me', { token: user.token })).status, 401);
    assert.equal((await s.api('GET', '/api/me', { token: second.body.accessToken })).status, 401);
    for (const refreshToken of [user.refreshToken, second.body.refreshToken]) {
      assert.equal((await s.api('POST', '/api/auth/refresh', { body: { refreshToken } })).status, 401);
    }
    assert.equal(await s.db.RefreshToken.count({ where: { userId: user.id, revokedAt: null } }), 0);
  });

  test('an expired token is refused', async () => {
    const user = await s.signup();
    await ask(user.email);
    const token = tokenOf(lastMail());
    s.clock.advance((s.config.limits.passwordResetTokenMinutes * 60 + 1) * 1000);
    const res = await s.api('POST', CONFIRM, { body: { token, password: strongPassword() } });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'invalid_reset_token');
  });

  test('a made-up token is refused with the same error as a used one', async () => {
    const res = await s.api('POST', CONFIRM, { body: { token: 'x'.repeat(43), password: strongPassword() } });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'invalid_reset_token');
  });

  test('a weak new password is refused and the token stays usable', async () => {
    const user = await s.signup();
    await ask(user.email);
    const token = tokenOf(lastMail());
    const weak = await s.api('POST', CONFIRM, { body: { token, password: 'short' } });
    assert.equal(weak.status, 400);
    assert.equal(weak.body.error.code, 'validation_failed');
    assert.equal((await s.api('POST', CONFIRM, { body: { token, password: strongPassword() } })).status, 204);
  });

  test('a new request replaces the earlier token', async () => {
    const user = await s.signup();
    await ask(user.email);
    const first = tokenOf(lastMail());
    const sent = s.mails.length;
    await ask(user.email);
    assert.equal(s.mails.length, sent, 'no second letter inside the pause, the first link stays valid');
    s.clock.advance(s.config.limits.passwordResetPauseMinutes * 60_000);
    await ask(user.email);
    const second = tokenOf(lastMail());
    assert.notEqual(first, second);
    assert.equal((await s.api('POST', CONFIRM, { body: { token: first, password: strongPassword() } })).status, 400);
    assert.equal((await s.api('POST', CONFIRM, { body: { token: second, password: strongPassword() } })).status, 204);
  });

  test('parallel uses of one token: exactly one wins', async () => {
    const user = await s.signup();
    await ask(user.email);
    const token = tokenOf(lastMail());
    const results = await Promise.all(Array.from({ length: 4 }, () => s.api('POST', CONFIRM, { body: { token, password: strongPassword() } })));
    assert.equal(results.filter((r) => r.status === 204).length, 1);
    assert.equal(results.filter((r) => r.status === 400).length, 3);
  });

  test('a reset clears a lock of the account', async () => {
    const user = await s.signup();
    for (let i = 0; i < s.config.limits.loginMaxAttempts; i += 1) {
      await s.api('POST', '/api/auth/login', { body: { email: user.email, password: 'wrong-Pass1' } });
    }
    await ask(user.email);
    const fresh = strongPassword();
    s.clock.advance(2000);
    assert.equal((await s.api('POST', CONFIRM, { body: { token: tokenOf(lastMail()), password: fresh } })).status, 204);
    s.clock.advance(2000);
    assert.equal((await s.api('POST', '/api/auth/login', { body: { email: user.email, password: fresh } })).status, 200);
  });

  test('input is validated: bad email, unknown field, missing token', async () => {
    assert.equal((await s.api('POST', REQUEST, { body: { email: 'nope' } })).status, 400);
    assert.equal((await s.api('POST', REQUEST, { body: { email: uniqueEmail(), role: 'admin' } })).status, 400);
    assert.equal((await s.api('POST', CONFIRM, { body: { password: strongPassword() } })).status, 400);
  });

  test('a failing mailer does not change the answer', async () => {
    const failing = await startServer({
      mailer: {
        sendPasswordReset: async () => {
          throw new Error('smtp down');
        },
      },
    });
    try {
      const user = await failing.db.User.create({ email: uniqueEmail(), passwordHash: 'x', displayName: 'A', emailVerifiedAt: new Date() });
      const res = await failing.api('POST', REQUEST, { body: { email: user.email } });
      assert.equal(res.status, 202);
    } finally {
      await failing.close();
    }
  });
});

describe('password reset rate limits', () => {
  test('requests are limited per address and confirmations too', async () => {
    const s = await startServer({ limits: { passwordResetRequestRateMax: 2, passwordResetConfirmRateMax: 2 } });
    try {
      const email = uniqueEmail();
      assert.equal((await s.api('POST', REQUEST, { body: { email } })).status, 202);
      assert.equal((await s.api('POST', REQUEST, { body: { email } })).status, 202);
      const limited = await s.api('POST', REQUEST, { body: { email } });
      assert.equal(limited.status, 429);
      assert.ok(limited.headers.get('retry-after'));
      const body = { token: 'x'.repeat(43), password: strongPassword() };
      await s.api('POST', CONFIRM, { body });
      await s.api('POST', CONFIRM, { body });
      assert.equal((await s.api('POST', CONFIRM, { body })).status, 429);
    } finally {
      await s.close();
    }
  });
});

describe('log mailer and config', () => {
  const mail = { to: 'a@example.test', link: 'http://x.test/#token=abc', expiresAt: new Date(0) };

  test('the stub logs the link outside production only', async () => {
    const lines = [];
    const logger = { info: (line) => lines.push(line) };
    await createLogMailer({ logger, production: false }).sendPasswordReset(mail);
    await createLogMailer({ logger, production: true }).sendPasswordReset(mail);
    assert.match(lines[0], /token=abc/);
    assert.doesNotMatch(lines[1], /token=abc/);
    assert.match(lines[1], /a@example\.test/);
  });

  test('the stub works with a logger without info', async () => {
    await createLogMailer({ logger: {}, production: false }).sendPasswordReset(mail);
  });

  test('SITE_URL defaults, loses a trailing slash and must be an http address', () => {
    const base = { JWT_SECRET: randomSecret(), DATABASE_URL: 'postgres://h/db' };
    assert.equal(loadConfig(base).siteUrl, 'http://localhost:5173');
    assert.equal(loadConfig({ ...base, SITE_URL: 'https://dslkit.io/' }).siteUrl, 'https://dslkit.io');
    for (const bad of ['ftp://x.test', 'dslkit.io', 'http://']) {
      assert.throws(() => loadConfig({ ...base, SITE_URL: bad }), /SITE_URL/);
    }
  });
});

test('the reset letter and its link follow the language of the request', async () => {
  const { resetLetter } = require('../src/mail-text');
  const expiresAt = new Date(0);
  const ru = resetLetter({ link: 'L', expiresAt, language: 'ru' });
  const en = resetLetter({ link: 'L', expiresAt, language: 'en' });
  assert.match(ru.subject, /сброс пароля/);
  assert.doesNotMatch(`${ru.subject}${ru.text}`, /password/i);
  assert.match(en.subject, /password reset/);
  assert.doesNotMatch(`${en.subject}${en.text}`, /[а-яё]/i);
  assert.deepEqual(resetLetter({ link: 'L', expiresAt }), ru);
  const s = await startServer();
  try {
    const user = await s.signup();
    for (const language of ['en', 'ru', undefined]) {
      await s.api('POST', REQUEST, { body: { email: user.email, language } });
      s.clock.advance(24 * 3600_000);
    }
    assert.deepEqual(
      s.mails.map((m) => [m.language, new URL(m.link).pathname]),
      [
        ['en', '/en/app/reset.html'],
        ['ru', '/app/reset.html'],
        ['ru', '/app/reset.html'],
      ],
    );
    assert.equal((await s.api('POST', REQUEST, { body: { email: user.email, language: 'de' } })).status, 400);
  } finally {
    await s.close();
  }
});

describe('an old refresh token does not bring the session back after a reset (security scenario S-05)', () => {
  test('a token rotated just before the reset is refused inside the grace window', async () => {
    const s = await startServer();
    try {
      const u = await s.signup();
      const first = u.refreshToken;
      const rotated = await s.api('POST', '/api/auth/refresh', { body: { refreshToken: first } });
      assert.equal(rotated.status, 200);
      await s.api('POST', REQUEST, { body: { email: u.email } });
      const done = await s.api('POST', CONFIRM, { body: { token: tokenOf(s.mails.at(-1)), password: strongPassword() } });
      assert.equal(done.status, 204);
      for (const token of [first, rotated.body.refreshToken]) {
        assert.equal((await s.api('POST', '/api/auth/refresh', { body: { refreshToken: token } })).status, 401);
      }
    } finally {
      await s.close();
    }
  });
});
