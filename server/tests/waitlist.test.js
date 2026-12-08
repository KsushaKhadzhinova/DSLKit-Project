'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { startServer } = require('./helpers');
const { deliverWaitlist, waitlistMailer } = require('../src/waitlist-mail');

const application = {
  name: 'Alex Smith',
  email: 'alex@example.test',
  notation: 'idef0',
  team: 0,
  comment: 'Demo',
  language: 'en',
  consent: true,
};

test('guests submit without an account, data is validated, deduplicated and the list is admin only', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const post = (body) => server.api('POST', '/api/waitlist', { body });
  assert.equal((await post({ ...application, consent: false })).status, 400);
  const original = await post(application);
  assert.equal(original.status, 202);
  assert.deepEqual(original.body, { status: 'received' });
  assert.deepEqual((await post({ ...application, email: 'ALEX@example.test' })).body, original.body);
  assert.equal(await server.db.WaitlistRequest.count(), 1);
  assert.equal((await server.api('GET', '/api/waitlist')).status, 401);
  const user = await server.signup();
  assert.equal((await server.api('GET', '/api/waitlist', { token: user.token })).status, 403);
  const admin = await server.signup('admin');
  const list = await server.api('GET', '/api/waitlist', { token: admin.token });
  assert.equal(list.status, 200);
  assert.equal(list.body.items[0].email, application.email);
});

test('a filled honeypot is answered as received and stores nothing', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const bot = await server.api('POST', '/api/waitlist', { body: { ...application, website: 'http://spam.example.test' } });
  assert.equal(bot.status, 202);
  assert.equal(await server.db.WaitlistRequest.count(), 0);
  const human = await server.api('POST', '/api/waitlist', { body: { ...application, website: '' } });
  assert.equal(human.status, 202);
  assert.equal(await server.db.WaitlistRequest.count(), 1);
});

test('guest submissions are rate limited', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const statuses = [];
  for (let n = 0; n < 6; n += 1) statuses.push((await server.api('POST', '/api/waitlist', { body: { ...application, email: `a${n}@example.test` } })).status);
  assert.equal(statuses[5], 429);
});

test('the mail queue retries only the missing recipient and never discards the application', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const owner = 'owner@example.test';
  const calls = [];
  const mailer = {
    owner,
    async send(message) {
      calls.push(message);
      if (message.to === owner && calls.length === 2) throw new Error('test mail failure');
      return { accepted: [message.to] };
    },
  };
  await server.api('POST', '/api/waitlist', { body: application });
  const flush = () => deliverWaitlist({ db: server.db, mailer, now: () => server.clock.now });
  await flush();
  assert.deepEqual(
    calls.map((mail) => mail.to),
    [application.email, owner],
  );
  const first = await server.db.WaitlistRequest.findOne();
  assert.ok(first.applicantSentAt);
  assert.equal(first.ownerSentAt, null);
  await flush();
  assert.equal(calls.length, 2);
  server.clock.advance(3 * 60_000);
  await flush();
  assert.deepEqual(
    calls.map((mail) => mail.to),
    [application.email, owner, owner],
  );
  const done = await server.db.WaitlistRequest.findOne();
  assert.ok(done.ownerSentAt);
  assert.equal(done.attempts, 2);
  assert.match(calls[2].text, /Demo/);
  server.clock.advance(10 * 60_000);
  await flush();
  assert.equal(calls.length, 3);
});

test('the Russian applicant gets a Russian confirmation', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const sent = [];
  const mailer = { owner: 'owner@example.test', send: async (message) => (sent.push(message), { accepted: [message.to] }) };
  await server.api('POST', '/api/waitlist', { body: { ...application, language: 'ru' } });
  await deliverWaitlist({ db: server.db, mailer, now: () => server.clock.now });
  assert.match(sent[0].subject, /заявка получена/);
});

test('mail is optional, rejects a partial configuration and posts to the Resend API', async () => {
  assert.equal(waitlistMailer({}), null);
  assert.equal(waitlistMailer({ RESEND_API_KEY: 'change-me' }), null);
  assert.throws(() => waitlistMailer({ RESEND_API_KEY: 'test-only' }), { variable: 'RESEND_API_KEY' });
  assert.throws(() => waitlistMailer({ RESEND_API_KEY: 'test-only', MAIL_OWNER_TO: 'change-me' }), { variable: 'RESEND_API_KEY' });
  assert.throws(() => waitlistMailer({ RESEND_API_KEY: 'test-only', MAIL_FROM: '', MAIL_OWNER_TO: 'owner@example.test' }), { variable: 'RESEND_API_KEY' });
  const requests = [];
  const answer = { ok: true };
  const fetchImpl = async (url, init) => (requests.push({ url, init }), answer);
  const mailer = waitlistMailer({ RESEND_API_KEY: 'test-only', MAIL_OWNER_TO: 'owner@example.test' }, fetchImpl);
  assert.equal(mailer.owner, 'owner@example.test');
  assert.deepEqual(await mailer.send({ to: 'a@example.test', subject: 'S', text: 'T' }), { accepted: ['a@example.test'] });
  assert.equal(requests[0].url, 'https://api.resend.com/emails');
  assert.equal(requests[0].init.headers.Authorization, 'Bearer test-only');
  assert.deepEqual(JSON.parse(requests[0].init.body), { from: 'DSLKit <hello@dslkit.app>', to: ['a@example.test'], subject: 'S', text: 'T' });
  answer.ok = false;
  await assert.rejects(mailer.send({ to: 'a@example.test', subject: 'S', text: 'T' }));
});
