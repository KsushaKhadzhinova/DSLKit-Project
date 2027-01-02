'use strict';
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, strongPassword, uniqueEmail } = require('./helpers');
const { createLogMailer } = require('../src/mailer');
const { confirmLetter, noticeLetter } = require('../src/mail-text');
const { purgeOldRecords } = require('../src/retention');

const REGISTER = '/api/auth/register';
const CONFIRM = '/api/auth/confirm-email';
const RESEND = '/api/auth/confirm-email/resend';
const tokenOf = (mail) => new URL(mail.link).hash.replace('#token=', '');

describe('registration with a confirmed email', () => {
  let s;
  before(async () => {
    s = await startServer();
  });
  after(() => s.close());

  const sign = (over = {}) => ({ email: uniqueEmail('new'), displayName: 'Ann', ...over });
  const register = (body) => s.api('POST', REGISTER, { body });
  const mailsTo = (email, kind) => s.letters.filter((m) => m.to === email && m.kind === kind);

  test('a new, a waiting and a taken address get the same answer', async () => {
    const taken = await s.signup();
    const fresh = sign();
    const answers = [await register(fresh), await register(fresh), await register(sign({ email: taken.email.toUpperCase() }))];
    for (const a of answers) {
      assert.equal(a.status, 202);
      assert.deepEqual(a.body, { status: 'confirmation_sent' });
      assert.equal(a.text, answers[0].text);
    }
  });

  test('a new address gets a link, a taken one gets a notice, and never the other way', async () => {
    const taken = await s.signup();
    const fresh = sign();
    await register(fresh);
    await register(sign({ email: taken.email, language: 'en' }));
    assert.equal(mailsTo(fresh.email, 'confirm').length, 1);
    assert.equal(mailsTo(fresh.email, 'notice').length, 0);
    const notice = mailsTo(taken.email, 'notice');
    assert.equal(notice.length, 1);
    assert.equal(mailsTo(taken.email, 'confirm').length, 1, 'only the letter of the first registration');
    assert.match(notice[0].link, /^http:\/\/localhost:5173\/en\/app\/login\.html$/);
    assert.doesNotMatch(notice[0].link, /token/);
  });

  test('the notice is sent once in the pause, not for every attempt', async () => {
    const taken = await s.signup();
    for (let i = 0; i < 3; i++) await register(sign({ email: taken.email }));
    assert.equal(mailsTo(taken.email, 'notice').length, 1);
    s.clock.advance(3 * 60_000);
    await register(sign({ email: taken.email }));
    assert.equal(mailsTo(taken.email, 'notice').length, 2);
  });

  test('the account is inactive: no session and no sign-in with any password, until the link is used', async () => {
    const body = sign();
    const res = await register(body);
    assert.equal(res.headers.getSetCookie().length, 0);
    for (const password of [strongPassword(), 'x'.repeat(12)]) {
      const login = await s.api('POST', '/api/auth/login', { body: { email: body.email, password } });
      assert.equal(login.status, 401);
      assert.equal(login.body.error.code, 'invalid_credentials');
    }
  });

  test('a stranger who registers a foreign address gets no password, no access and cannot change the account', async () => {
    const victim = sign({ displayName: 'Victim' });
    await register({ ...victim, displayName: 'Stranger' });
    s.clock.advance(3 * 60_000);
    await register(victim);
    assert.equal(await s.db.User.count({ where: { email: victim.email } }), 1);
    const row = await s.db.User.findOne({ where: { email: victim.email } });
    assert.equal(row.displayName, 'Stranger', 'the first name stays: nothing of a later try is stored');
    const own = strongPassword();
    const letters = mailsTo(victim.email, 'confirm');
    const done = await s.api('POST', CONFIRM, { body: { token: tokenOf(letters[letters.length - 1]), password: own } });
    assert.equal(done.status, 200);
    assert.equal((await s.api('POST', '/api/auth/login', { body: { email: victim.email, password: own } })).status, 200);
  });

  test('a refused password does not use up the link; the policy is the same as everywhere', async () => {
    const body = sign();
    await register(body);
    const token = tokenOf(mailsTo(body.email, 'confirm')[0]);
    for (const password of ['short', 'Abcdefghijkl', undefined]) {
      assert.equal((await s.api('POST', CONFIRM, { body: { token, password } })).status, 400);
    }
    assert.equal((await s.api('POST', CONFIRM, { body: { token, password: strongPassword() } })).status, 200);
  });

  test('the link in the letter confirms, signs in and works once; only a hash is stored', async () => {
    const body = sign();
    await register(body);
    const mail = mailsTo(body.email, 'confirm')[0];
    assert.match(mail.link, /^http:\/\/localhost:5173\/app\/confirm\.html#token=[\w-]{43}$/);
    const token = tokenOf(mail);
    const row = await s.db.EmailConfirmation.findOne({ where: { userId: (await s.db.User.findOne({ where: { email: body.email } })).id } });
    assert.match(row.tokenHash, /^[0-9a-f]{64}$/);
    assert.notEqual(row.tokenHash, token);
    const password = strongPassword();
    const done = await s.api('POST', CONFIRM, { body: { token, password }, headers: { 'x-requested-with': 'dslkit' } });
    assert.equal(done.status, 200);
    assert.equal(done.body.user.email, body.email);
    assert.ok(done.body.accessToken);
    assert.equal(done.body.refreshToken, undefined);
    assert.match(done.headers.getSetCookie().join(';'), /dslkit_rt=.*HttpOnly/);
    const again = await s.api('POST', CONFIRM, { body: { token, password } });
    assert.equal(again.status, 400);
    assert.equal(again.body.error.code, 'invalid_confirm_token');
    assert.equal((await s.api('POST', '/api/auth/login', { body: { email: body.email, password } })).status, 200);
  });

  test('an unknown, a wrong and an expired token are refused alike', async () => {
    const body = sign();
    await register(body);
    const token = tokenOf(mailsTo(body.email, 'confirm')[0]);
    s.clock.advance((s.config.limits.emailConfirmTokenMinutes + 1) * 60_000);
    for (const t of [token, 'x'.repeat(43)]) {
      const res = await s.api('POST', CONFIRM, { body: { token: t, password: strongPassword() } });
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, 'invalid_confirm_token');
    }
    assert.equal((await s.api('POST', CONFIRM, { body: { password: strongPassword() } })).status, 400);
  });

  test('of two parallel uses of one link one wins', async () => {
    const body = sign();
    await register(body);
    const token = tokenOf(mailsTo(body.email, 'confirm')[0]);
    const results = await Promise.all([1, 2, 3].map(() => s.api('POST', CONFIRM, { body: { token, password: strongPassword() } })));
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 400, 400]);
  });

  test('a second try inside the pause or after it sends no new data into the account', async () => {
    const first = sign();
    await register(first);
    await register({ ...first, displayName: 'Other' });
    assert.equal(mailsTo(first.email, 'confirm').length, 1);
    s.clock.advance(3 * 60_000);
    await register({ ...first, displayName: 'Bea' });
    assert.equal(mailsTo(first.email, 'confirm').length, 2);
    assert.equal(await s.db.User.count({ where: { email: first.email } }), 1);
    const oldToken = tokenOf(mailsTo(first.email, 'confirm')[0]);
    assert.equal((await s.api('POST', CONFIRM, { body: { token: oldToken, password: strongPassword() } })).status, 400);
    const password = strongPassword();
    const done = await s.api('POST', CONFIRM, { body: { token: tokenOf(mailsTo(first.email, 'confirm')[1]), password } });
    assert.equal(done.body.user.displayName, 'Ann');
  });

  test('resend: the same answer for every address, one letter in the pause, none for a confirmed one', async () => {
    const body = sign();
    await register(body);
    s.clock.advance(3 * 60_000);
    const known = await s.api('POST', RESEND, { body: { email: body.email, language: 'en' } });
    const unknown = await s.api('POST', RESEND, { body: { email: uniqueEmail('nobody') } });
    assert.equal(known.status, 202);
    assert.equal(known.text, unknown.text);
    assert.equal(mailsTo(body.email, 'confirm').length, 2);
    assert.match(mailsTo(body.email, 'confirm')[1].link, /\/en\/app\/confirm\.html#token=/);
    await s.api('POST', RESEND, { body: { email: body.email } });
    assert.equal(mailsTo(body.email, 'confirm').length, 2);
    const done = await s.signup();
    s.clock.advance(3 * 60_000);
    await s.api('POST', RESEND, { body: { email: done.email } });
    assert.equal(mailsTo(done.email, 'confirm').length, 1);
    assert.equal(s.letters.filter((m) => m.to.startsWith('nobody')).length, 0);
  });

  test('a password reset by the letter also confirms the address', async () => {
    const body = sign();
    await register(body);
    await s.api('POST', '/api/auth/password-reset/request', { body: { email: body.email } });
    const reset = s.mails.findLast((m) => m.to === body.email);
    const password = strongPassword();
    assert.equal((await s.api('POST', '/api/auth/password-reset/confirm', { body: { token: tokenOf(reset), password } })).status, 204);
    assert.equal((await s.api('POST', '/api/auth/login', { body: { email: body.email, password } })).status, 200);
  });

  test('after a reset confirmed the address, the old confirmation link is dead and gives no session', async () => {
    const body = sign();
    await register(body);
    const confirmToken = tokenOf(mailsTo(body.email, 'confirm')[0]);
    s.clock.advance(1000);
    await s.api('POST', '/api/auth/password-reset/request', { body: { email: body.email } });
    const reset = s.mails.findLast((m) => m.to === body.email);
    const password = strongPassword();
    assert.equal((await s.api('POST', '/api/auth/password-reset/confirm', { body: { token: tokenOf(reset), password } })).status, 204);
    const late = await s.api('POST', CONFIRM, { body: { token: confirmToken, password: strongPassword() } });
    assert.equal(late.status, 400);
    assert.equal(late.body.error.code, 'invalid_confirm_token');
    assert.equal(late.body.accessToken, undefined);
    assert.equal((await s.api('POST', '/api/auth/login', { body: { email: body.email, password } })).status, 200);
  });

  test('accounts that never confirmed are removed after the days given, with their links', async () => {
    const body = sign();
    await register(body);
    const kept = await s.signup();
    // The rows are stamped by the real clock, the server runs on the fake one.
    await s.db.User.update({ createdAt: new Date(s.clock.now) }, { where: { email: body.email }, silent: true });
    const purge = () => purgeOldRecords({ db: s.db, config: s.config, now: () => s.clock.now });
    await purge();
    assert.ok(await s.db.User.findOne({ where: { email: body.email } }));
    s.clock.advance((s.config.limits.unconfirmedAccountDays + 1) * 86400_000);
    await purge();
    assert.equal(await s.db.User.findOne({ where: { email: body.email } }), null);
    assert.equal(await s.db.EmailConfirmation.count(), 0);
    assert.ok(await s.db.User.findByPk(kept.id), 'a confirmed account stays');
  });

  test('the routes are limited', async () => {
    const limited = await startServer({ limits: { emailConfirmRateMax: 1, emailConfirmResendRateMax: 1 } });
    try {
      const token = { token: 'x'.repeat(43), password: strongPassword() };
      assert.equal((await limited.api('POST', CONFIRM, { body: token })).status, 400);
      assert.equal((await limited.api('POST', CONFIRM, { body: token })).status, 429);
      const resend = { email: uniqueEmail() };
      assert.equal((await limited.api('POST', RESEND, { body: resend })).status, 202);
      assert.equal((await limited.api('POST', RESEND, { body: resend })).status, 429);
    } finally {
      await limited.close();
    }
  });
});

describe('mail that does not work', () => {
  test('in production without mail the registration answers 503 for every address', async () => {
    const s = await startServer({
      env: { NODE_ENV: 'production', DB_SYNC: 'true', CORS_ORIGINS: 'https://dslkit.app', BCRYPT_ROUNDS: '10' },
      mailer: { configured: false, sendEmailConfirmation: async () => {}, sendRegistrationNotice: async () => {} },
    });
    try {
      const res = await s.api('POST', REGISTER, { body: { email: uniqueEmail(), displayName: 'A' } });
      assert.equal(res.status, 503);
      assert.equal(res.body.error.code, 'mail_unavailable');
      assert.equal(await s.db.User.count(), 0);
    } finally {
      await s.close();
    }
  });

  test('a failed letter revokes its link and marks the provider down for every address', async () => {
    let fail = true;
    const sent = [];
    const s = await startServer({
      mailer: {
        sendEmailConfirmation: async (mail) => {
          if (fail) throw Object.assign(new Error(`x ${mail.to}`), { name: 'MailProviderRefused', status: 500 });
          sent.push(mail);
        },
      },
    });
    try {
      const body = { email: uniqueEmail(), displayName: 'A' };
      assert.equal((await s.api('POST', REGISTER, { body })).status, 202);
      await new Promise((r) => setTimeout(r, 50));
      const user = await s.db.User.findOne({ where: { email: body.email } });
      assert.equal(await s.db.EmailConfirmation.count({ where: { userId: user.id, usedAt: null } }), 0);
      assert.equal((await s.api('POST', REGISTER, { body: { ...body, email: uniqueEmail() } })).status, 503);
      assert.equal((await s.api('POST', RESEND, { body: { email: body.email } })).status, 503);
      fail = false;
      s.clock.advance(6 * 60_000);
      assert.equal((await s.api('POST', RESEND, { body: { email: body.email } })).status, 202);
      await new Promise((r) => setTimeout(r, 50));
      assert.equal(sent.length, 1);
    } finally {
      await s.close();
    }
  });

  test('a failed notice marks the provider down and an unrevokable link is only logged', async () => {
    const sent = [];
    const s = await startServer({
      mailer: {
        sendEmailConfirmation: async (mail) => void sent.push(mail),
        sendRegistrationNotice: async () => {
          throw new Error('down');
        },
      },
    });
    try {
      const body = { email: uniqueEmail(), displayName: 'A' };
      await s.api('POST', REGISTER, { body });
      await s.api('POST', CONFIRM, { body: { token: tokenOf(sent[0]), password: strongPassword() } });
      s.clock.advance(3 * 60_000);
      assert.equal((await s.api('POST', REGISTER, { body })).status, 202);
      await new Promise((r) => setTimeout(r, 50));
      assert.equal((await s.api('POST', REGISTER, { body })).status, 503);
    } finally {
      await s.close();
    }
  });
});

test('the letters follow the language and the stub logs no link in production', async () => {
  const expiresAt = new Date(0);
  const ru = confirmLetter({ link: 'L', expiresAt, language: 'ru' });
  const en = confirmLetter({ link: 'L', expiresAt, language: 'en' });
  assert.match(ru.subject, /подтверждение/);
  assert.doesNotMatch(`${ru.subject}${ru.text}`, /confirm/i);
  assert.match(en.subject, /confirm/);
  assert.doesNotMatch(`${en.subject}${en.text}`, /[а-яё]/i);
  assert.deepEqual(confirmLetter({ link: 'L', expiresAt }), ru);
  assert.match(noticeLetter({ link: 'L', language: 'ru' }).subject, /регистрации/);
  assert.match(noticeLetter({ link: 'L', language: 'en' }).text, /already exists/);
  assert.deepEqual(noticeLetter({ link: 'L' }), noticeLetter({ link: 'L', language: 'ru' }));
  const lines = [];
  const logger = { info: (line) => lines.push(line) };
  const mail = { to: 'a@example.test', link: 'http://x.test/#token=abc', expiresAt };
  await createLogMailer({ logger, production: false }).sendEmailConfirmation(mail);
  await createLogMailer({ logger, production: true }).sendEmailConfirmation(mail);
  await createLogMailer({ logger, production: true }).sendRegistrationNotice(mail);
  assert.match(lines[0], /token=abc/);
  assert.doesNotMatch(lines[1], /token=abc/);
  assert.match(lines[2], /a@example\.test/);
  await createLogMailer({ logger: {}, production: false }).sendEmailConfirmation(mail);
  await createLogMailer({ logger: {}, production: false }).sendRegistrationNotice(mail);
});
