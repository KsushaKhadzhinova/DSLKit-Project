'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { startServer } = require('./helpers');
const { deliverFeedback } = require('../src/feedback-mail');

const report = {
  kind: 'bug',
  message: 'Export fails',
  email: 'Ann@Example.test',
  language: 'en',
  consent: true,
  tech: { version: '1.0', notation: 'dfd', extra: 'x' },
};

test('guests report a problem, data is validated and trimmed to the allowed fields', async (t) => {
  const server = await startServer({ limits: { feedbackRateMax: 100 } });
  t.after(() => server.close());
  const post = (body) => server.api('POST', '/api/feedback', { body });
  assert.equal((await post({ ...report, consent: false })).status, 400);
  assert.equal((await post({ ...report, kind: 'other' })).status, 400);
  assert.equal((await post({ ...report, message: 'x'.repeat(2001) })).status, 400);
  assert.equal((await post({ ...report, message: '   ' })).status, 400);
  assert.equal((await post({ ...report, email: 'nope' })).status, 400);
  const ok = await post(report);
  assert.equal(ok.status, 202);
  assert.deepEqual(ok.body, { status: 'received' });
  const row = await server.db.FeedbackReport.findOne();
  assert.equal(row.email, 'ann@example.test');
  assert.equal(row.diagram, null);
  assert.deepEqual(JSON.parse(row.tech), { version: '1.0', notation: 'dfd' });
  assert.equal(row.userId, null);
});

test('a signed-in report keeps the account and the optional diagram', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const user = await server.signup();
  const res = await server.api('POST', '/api/feedback', { token: user.token, body: { ...report, email: '', diagram: 'a -> b' } });
  assert.equal(res.status, 202);
  const row = await server.db.FeedbackReport.findOne();
  assert.equal(row.userId, user.id);
  assert.equal(row.diagram, 'a -> b');
  assert.equal(row.email, null);
});

test('a filled honeypot is answered as received and stores nothing', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const bot = await server.api('POST', '/api/feedback', { body: { ...report, website: 'http://spam.example.test' } });
  assert.equal(bot.status, 202);
  assert.equal(await server.db.FeedbackReport.count(), 0);
});

test('reports are rate limited per address and per account', async (t) => {
  const server = await startServer({ limits: { feedbackRateMax: 100, feedbackPerUserMax: 2 } });
  t.after(() => server.close());
  const user = await server.signup();
  const post = () => server.api('POST', '/api/feedback', { token: user.token, body: report });
  assert.equal((await post()).status, 202);
  assert.equal((await post()).status, 202);
  assert.equal((await post()).status, 429);
  const ip = await startServer({ limits: { feedbackRateMax: 2 } });
  t.after(() => ip.close());
  const statuses = [];
  for (let n = 0; n < 3; n += 1) statuses.push((await ip.api('POST', '/api/feedback', { body: report })).status);
  assert.deepEqual(statuses, [202, 202, 429]);
});

test('the owner letter is retried until sent and never exposes errors to the sender', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  await server.api('POST', '/api/feedback', { body: report });
  const sent = [];
  let fail = true;
  const mailer = {
    owner: 'owner@example.test',
    async send(m) {
      if (fail) throw new Error('down');
      sent.push(m);
    },
  };
  const clock = () => server.clock.now;
  await deliverFeedback({ db: server.db, mailer, now: clock });
  assert.equal(sent.length, 0);
  fail = false;
  server.clock.advance(10 * 60_000);
  await deliverFeedback({ db: server.db, mailer, now: clock });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'owner@example.test');
  assert.equal(sent[0].subject, 'DSLKit feedback: bug');
  assert.match(sent[0].text, /Export fails/);
  server.clock.advance(10 * 60_000);
  await deliverFeedback({ db: server.db, mailer, now: clock });
  assert.equal(sent.length, 1);
});
