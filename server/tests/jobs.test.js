'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { startServer } = require('./helpers');
const { purgeOldRecords } = require('../src/retention');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const row = (server, userId, over = {}) =>
  server.db.Job.create({ userId, kind: 'echo', payload: {}, status: 'queued', maxAttempts: 3, runAfter: new Date(server.clock.now), ...over });

test('jobs API needs an account, validates the body and hides other accounts jobs', async (t) => {
  const server = await startServer({ jobHandlers: { echo: async (p) => p }, jobOptions: { perUserActive: 2 } });
  t.after(() => server.close());
  assert.equal((await server.api('POST', '/api/jobs', { body: { kind: 'echo' } })).status, 401);
  assert.equal((await server.api('GET', '/api/jobs/x')).status, 401);
  const ann = await server.signup();
  const bob = await server.signup();
  const post = (body, user = ann) => server.api('POST', '/api/jobs', { token: user.token, body });
  for (const body of [{}, { kind: 'nope' }, { kind: 'Echo' }, { kind: 'echo', payload: [] }, { kind: 'echo', payload: 'x' }]) {
    assert.equal((await post(body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await post({ kind: 'echo', payload: { big: 'x'.repeat(200_001) } })).status, 400);
  assert.equal((await post({ kind: 'echo', idempotencyKey: 'bad key!' })).status, 400);
  assert.equal((await post({ kind: 'echo', idempotencyKey: 5 })).status, 400);
  assert.equal((await server.api('POST', '/api/jobs', { token: ann.token, raw: 'null', headers: { 'content-type': 'application/json' } })).status, 400);

  const first = await post({ kind: 'echo', payload: { a: 1 }, idempotencyKey: 'k1' });
  assert.equal(first.status, 202);
  assert.equal(first.body.job.status, 'queued');
  assert.equal(first.body.job.payload, undefined);
  const again = await post({ kind: 'echo', payload: { a: 2 }, idempotencyKey: 'k1' });
  assert.equal(again.status, 200);
  assert.equal(again.body.job.id, first.body.job.id);
  assert.equal((await post({ kind: 'echo', idempotencyKey: 'k1' }, bob)).body.job.id === first.body.job.id, false);

  const get = (id, user) => server.api('GET', `/api/jobs/${id}`, { token: user.token });
  assert.equal((await get(first.body.job.id, ann)).body.job.id, first.body.job.id);
  assert.equal((await get(first.body.job.id, bob)).status, 404);
  assert.equal((await get('not-an-id', ann)).status, 400);
  assert.equal((await get('00000000-0000-4000-8000-000000000000', ann)).status, 404);

  // Limit of unfinished jobs per account: ann has 1 queued, a second fits, a third does not.
  assert.equal((await post({ kind: 'echo' })).status, 202);
  const limited = await post({ kind: 'echo' });
  assert.equal(limited.status, 429);
  assert.equal(limited.body.error.code, 'jobs_limit');
});

test('a queued job runs, its result is saved, and a missing result is null', async (t) => {
  const server = await startServer({ jobHandlers: { echo: async (p) => ({ got: p }), empty: async () => undefined } });
  t.after(() => server.close());
  const user = await server.signup();
  const make = (kind, payload) => server.api('POST', '/api/jobs', { token: user.token, body: { kind, payload } });
  const a = (await make('echo', { n: 1 })).body.job;
  await server.jobs.pump();
  await server.jobs.idle();
  const done = (await server.api('GET', `/api/jobs/${a.id}`, { token: user.token })).body.job;
  assert.equal(done.status, 'done');
  assert.deepEqual(done.result, { got: { n: 1 } });
  assert.equal(done.attempts, 1);
  assert.ok(done.finishedAt);
});

test('a kind without a payload gets an empty one and empty results are null', async (t) => {
  const server = await startServer({ jobHandlers: { empty: async () => undefined } });
  t.after(() => server.close());
  const user = await server.signup();
  const made = await server.api('POST', '/api/jobs', { token: user.token, body: { kind: 'empty' } });
  assert.equal(made.status, 202);
  await server.jobs.pump();
  await server.jobs.idle();
  const job = await server.db.Job.findByPk(made.body.job.id);
  assert.equal(job.status, 'done');
  assert.equal(job.result, null);
  assert.deepEqual(job.payload, {});
});

test('a failed job is retried with a growing delay and fails for good at the attempt limit', async (t) => {
  let calls = 0;
  const server = await startServer({
    jobHandlers: {
      flaky: async () => {
        calls += 1;
        if (calls < 2) throw new Error('boom');
        return 'ok';
      },
      broken: async () => {
        throw new Error('always');
      },
    },
    jobOptions: { maxAttempts: 3, retryBaseMs: 1000 },
  });
  t.after(() => server.close());
  const user = await server.signup();
  const enqueue = async (kind) => (await server.jobs.enqueue({ userId: user.id, kind, payload: {} })).job.id;
  const state = async (id) => (await server.db.Job.findByPk(id)).get({ plain: true });

  const flaky = await enqueue('flaky');
  await server.jobs.pump();
  await server.jobs.idle();
  let s = await state(flaky);
  assert.equal(s.status, 'queued');
  assert.equal(s.error, 'handler_failed');
  assert.equal(s.attempts, 1);
  await server.jobs.pump(); // not yet: the retry time has not come
  await server.jobs.idle();
  assert.equal((await state(flaky)).attempts, 1);
  server.clock.advance(1000);
  await server.jobs.pump();
  await server.jobs.idle();
  s = await state(flaky);
  assert.equal(s.status, 'done');
  assert.equal(s.attempts, 2);
  assert.equal(s.result, 'ok');
  assert.equal(s.error, null);

  const broken = await enqueue('broken');
  for (const wait of [0, 1000, 2000]) {
    server.clock.advance(wait);
    await server.jobs.pump();
    await server.jobs.idle();
  }
  s = await state(broken);
  assert.equal(s.status, 'failed');
  assert.equal(s.attempts, 3);
  assert.equal(s.error, 'handler_failed');
  assert.ok(s.finishedAt);
});

test('a handler that does not answer in time is stopped; the last attempt fails with timeout', async (t) => {
  const server = await startServer({
    jobHandlers: { hang: () => new Promise(() => {}) },
    jobOptions: { timeoutMs: 40, maxAttempts: 1 },
  });
  t.after(() => server.close());
  const user = await server.signup();
  const { job } = await server.jobs.enqueue({ userId: user.id, kind: 'hang', payload: {} });
  await server.jobs.pump();
  await server.jobs.idle();
  const saved = await server.db.Job.findByPk(job.id);
  assert.equal(saved.status, 'failed');
  assert.equal(saved.error, 'timeout');
});

test('a job left running by a dead worker is taken again, or failed when no attempts remain', async (t) => {
  const server = await startServer({ jobHandlers: { echo: async () => 'again' } });
  t.after(() => server.close());
  const user = await server.signup();
  const past = new Date(server.clock.now - 1000);
  const stale = await row(server, user.id, { status: 'running', attempts: 1, lockedUntil: past });
  const spent = await row(server, user.id, { status: 'running', attempts: 3, lockedUntil: past });
  const alive = await row(server, user.id, { status: 'running', attempts: 1, lockedUntil: new Date(server.clock.now + 60_000) });
  await server.jobs.pump();
  await server.jobs.idle();
  const reload = async (j) => (await server.db.Job.findByPk(j.id)).get({ plain: true });
  const a = await reload(stale);
  assert.equal(a.status, 'done');
  assert.equal(a.attempts, 2);
  const b = await reload(spent);
  assert.equal(b.status, 'failed');
  assert.equal(b.error, 'timeout');
  assert.equal((await reload(alive)).status, 'running');
});

test('parallel workers never take the same job', async (t) => {
  const server = await startServer({ jobHandlers: { echo: async () => 1 } });
  t.after(() => server.close());
  const user = await server.signup();
  for (let i = 0; i < 5; i += 1) await row(server, user.id);
  const taken = await Promise.all(Array.from({ length: 12 }, () => server.jobs.claim()));
  const ids = taken.filter(Boolean).map((j) => j.id);
  assert.equal(ids.length, 5);
  assert.equal(new Set(ids).size, 5);
  assert.equal(await server.db.Job.count({ where: { status: 'running', attempts: 1 } }), 5);
  assert.equal(await server.jobs.claim(), null);
});

test('two parallel pumps together respect the limit of parallel jobs', async (t) => {
  let now = 0;
  let peak = 0;
  const gates = [];
  const server = await startServer({
    jobHandlers: {
      slow: () => {
        now += 1;
        peak = Math.max(peak, now);
        return new Promise((resolve) => gates.push(() => ((now -= 1), resolve('x'))));
      },
    },
    jobOptions: { concurrency: 2, perUserActive: 10 },
  });
  t.after(() => server.close());
  const user = await server.signup();
  for (let i = 0; i < 5; i += 1) await server.jobs.enqueue({ userId: user.id, kind: 'slow', payload: {} });
  await Promise.all([server.jobs.pump(), server.jobs.pump()]);
  await sleep(20);
  assert.equal(gates.length, 2);
  assert.equal(await server.db.Job.count({ where: { status: 'running' } }), 2);
  while ((await server.db.Job.count({ where: { status: 'done' } })) < 5) {
    gates.splice(0).forEach((open) => open());
    await sleep(20);
    await server.jobs.pump();
  }
  assert.equal(peak, 2);
});

test('the same idempotency key sent in parallel makes one job', async (t) => {
  const server = await startServer({ jobHandlers: { echo: async () => 1 } });
  t.after(() => server.close());
  const user = await server.signup();
  const results = await Promise.all(
    Array.from({ length: 6 }, () => server.jobs.enqueue({ userId: user.id, kind: 'echo', payload: {}, idempotencyKey: 'same' })),
  );
  assert.equal(new Set(results.map((r) => r.job.id)).size, 1);
  assert.equal(results.filter((r) => r.created).length, 1);
  assert.equal(await server.db.Job.count({ where: { userId: user.id } }), 1);
});

test('the worker loop picks up jobs on its own and stops cleanly', async (t) => {
  const server = await startServer({ jobHandlers: { echo: async () => 'loop' }, jobOptions: { pollMs: 20 } });
  t.after(() => server.close());
  const user = await server.signup();
  server.jobs.start();
  server.jobs.start();
  const { job } = await server.jobs.enqueue({ userId: user.id, kind: 'echo', payload: {} });
  for (let i = 0; i < 100 && (await server.db.Job.findByPk(job.id)).status !== 'done'; i += 1) await sleep(20);
  await server.jobs.stop();
  assert.equal((await server.db.Job.findByPk(job.id)).status, 'done');
  await server.jobs.stop();
});

test('a database error while taking a job is logged and does not break the pump', async (t) => {
  const logged = [];
  const server = await startServer({ jobHandlers: { echo: async () => 1 }, logger: { error: (m) => logged.push(m), info() {} } });
  t.after(() => server.close());
  await server.db.sequelize.query('ALTER TABLE jobs RENAME TO jobs_gone');
  await server.jobs.pump();
  await server.db.sequelize.query('ALTER TABLE jobs_gone RENAME TO jobs');
  assert.equal(logged.length, 1);
  assert.match(logged[0], /job queue/);
});

test('retention removes done and failed jobs older than jobsRetentionDays and keeps the rest', async (t) => {
  const server = await startServer({ jobHandlers: { echo: async () => 1 } });
  t.after(() => server.close());
  const user = await server.signup();
  const day = 86400_000;
  const days = server.config.limits.jobsRetentionDays;
  const old = new Date(server.clock.now - (days + 1) * day);
  const fresh = new Date(server.clock.now - (days - 1) * day);
  const oldDone = await row(server, user.id, { status: 'done', finishedAt: old });
  const oldFailed = await row(server, user.id, { status: 'failed', finishedAt: old });
  const freshDone = await row(server, user.id, { status: 'done', finishedAt: fresh });
  const oldQueued = await row(server, user.id, { status: 'queued' });
  const oldRunning = await row(server, user.id, { status: 'running', lockedUntil: old });
  const out = await purgeOldRecords({ db: server.db, config: server.config, now: () => server.clock.now });
  assert.equal(out.jobs, 2);
  assert.equal(await server.db.Job.findByPk(oldDone.id), null);
  assert.equal(await server.db.Job.findByPk(oldFailed.id), null);
  for (const kept of [freshDone, oldQueued, oldRunning]) assert.ok(await server.db.Job.findByPk(kept.id));
});
