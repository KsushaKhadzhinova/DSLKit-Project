'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ConnectionRefusedError, ConnectionTimedOutError, TimeoutError } = require('sequelize');
const { errorHandler } = require('../src/middleware');
const { startServer, validProject } = require('./helpers');

// Faults are injected here only, by replacing a function of the test server; no live address is touched.
const answer = (handler, err) => {
  const res = {
    headers: {},
    set(name, value) {
      this.headers[name] = value;
      return this;
    },
    status(code) {
      this.code = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  handler(err, {}, res, () => {});
  return res;
};

test('a database that is down, refuses or is too slow is a 503 with a pause, not a 500; other errors stay 500', () => {
  const logged = [];
  const handler = errorHandler({ error: (e) => logged.push(e) });
  for (const err of [
    new ConnectionRefusedError(new Error('ECONNREFUSED')),
    new ConnectionTimedOutError(new Error('timeout')),
    new TimeoutError(new Error('query timeout')),
  ]) {
    const res = answer(handler, err);
    assert.equal(res.code, 503, err.name);
    assert.equal(res.body.error.code, 'service_unavailable');
    assert.equal(res.headers['Retry-After'], '5');
    assert.doesNotMatch(JSON.stringify(res.body), /ECONNREFUSED/, 'no internal text leaks');
  }
  assert.equal(logged.length, 3, 'the cause stays in the log');
  const bug = answer(handler, new Error('boom'));
  assert.equal(bug.code, 500);
  assert.equal(bug.body.error.code, 'internal_error');
});

test('with the database unreachable the API answers 503 (also for a sign-in), readiness says so, and it recovers on its own', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const user = await server.signup();
  const manager = server.db.sequelize.connectionManager;
  const original = manager.getConnection;
  manager.getConnection = async () => {
    throw new ConnectionRefusedError(new Error('ECONNREFUSED 127.0.0.1:5432'));
  };
  try {
    const list = await server.api('GET', '/api/projects', { token: user.token });
    assert.equal(list.status, 503);
    assert.equal(list.body.error.code, 'service_unavailable');
    assert.equal(list.headers.get('retry-after'), '5');
    assert.doesNotMatch(list.text, /ECONNREFUSED|5432/);
    const save = await server.api('POST', '/api/projects', { token: user.token, body: validProject() });
    assert.equal(save.status, 503);
    const login = await server.api('POST', '/api/auth/login', { body: { email: user.email, password: user.password } });
    assert.equal(login.status, 503);
    assert.equal((await server.api('GET', '/api/ready')).status, 503);
    assert.equal((await server.api('GET', '/api/health')).status, 200, 'liveness does not need the database');
  } finally {
    manager.getConnection = original;
  }
  assert.equal((await server.api('GET', '/api/projects', { token: user.token })).status, 200);
  assert.equal((await server.api('POST', '/api/auth/login', { body: { email: user.email, password: user.password } })).status, 200);
});

test('a creation that fails half way leaves nothing behind: no project, no spent daily quota; the same resend then works once', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const user = await server.signup();
  const body = validProject({ clientId: 'local-1' });
  const original = server.db.ProjectVersion.create;
  server.db.ProjectVersion.create = async () => {
    throw new Error('disk full');
  };
  try {
    assert.equal((await server.api('POST', '/api/projects', { token: user.token, body })).status, 500);
  } finally {
    server.db.ProjectVersion.create = original;
  }
  assert.equal(await server.db.Project.count({ where: { ownerId: user.id } }), 0, 'the insert was rolled back');
  assert.ok(!(await server.db.User.findByPk(user.id)).createdCount, 'the daily counter was rolled back');
  const first = await server.api('POST', '/api/projects', { token: user.token, body });
  assert.equal(first.status, 201);
  const again = await server.api('POST', '/api/projects', { token: user.token, body });
  assert.equal(again.status, 200);
  assert.equal(again.body.existing, true);
  assert.equal(again.body.project.id, first.body.project.id);
  assert.equal(await server.db.Project.count({ where: { ownerId: user.id } }), 1);
});

test('the same creation sent again in parallel (a double click, a retry after a cut answer) makes one project', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const user = await server.signup();
  const body = validProject({ clientId: 'local-parallel' });
  const results = await Promise.all(Array.from({ length: 6 }, () => server.api('POST', '/api/projects', { token: user.token, body })));
  assert.ok(
    results.every((r) => r.status === 201 || r.status === 200),
    results.map((r) => r.status).join(),
  );
  assert.equal(results.filter((r) => r.status === 201).length, 1);
  assert.equal(new Set(results.map((r) => r.body.project.id)).size, 1);
  assert.equal(await server.db.Project.count({ where: { ownerId: user.id } }), 1);
});

test('a save that fails half way keeps the old text and revision; the retry applies once and a repeated one changes nothing', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const user = await server.signup();
  const made = (await server.api('POST', '/api/projects', { token: user.token, body: validProject({ source: 'v1' }) })).body.project;
  const original = server.db.ProjectVersion.create;
  server.db.ProjectVersion.create = async () => {
    throw new Error('disk full');
  };
  try {
    const failed = await server.api('PATCH', `/api/projects/${made.id}`, { token: user.token, body: { source: 'v2', baseRev: made.rev } });
    assert.equal(failed.status, 500);
  } finally {
    server.db.ProjectVersion.create = original;
  }
  const kept = (await server.api('GET', `/api/projects/${made.id}`, { token: user.token })).body.project;
  assert.equal(kept.source, 'v1');
  assert.equal(kept.rev, made.rev);
  const send = () => server.api('PATCH', `/api/projects/${made.id}`, { token: user.token, body: { source: 'v2', baseRev: made.rev } });
  const first = await send();
  assert.equal(first.status, 200);
  assert.equal(first.body.project.rev, made.rev + 1);
  // The answer was lost and the client sends the same save again with the old revision: the server reports the state it holds, the text is the same.
  const second = await send();
  assert.equal(second.status, 409);
  assert.equal(second.body.error.current.source, 'v2');
  assert.equal(second.body.error.current.rev, made.rev + 1);
  const versions = await server.db.ProjectVersion.count({ where: { projectId: made.id } });
  assert.equal(versions, 2, 'one version per real change');
});

test('an old worker that answers after another took its job over changes nothing, whether it succeeds or fails', async (t) => {
  let open;
  const gate = new Promise((resolve) => {
    open = resolve;
  });
  const server = await startServer({
    jobHandlers: {
      slow: async () => {
        await gate;
        return { by: 'old' };
      },
      late: async () => {
        await gate;
        throw new Error('late failure');
      },
    },
  });
  t.after(() => server.close());
  const user = await server.signup();
  const a = (await server.jobs.enqueue({ userId: user.id, kind: 'slow', payload: {} })).job;
  const b = (await server.jobs.enqueue({ userId: user.id, kind: 'late', payload: {} })).job;
  await server.jobs.pump();
  // The process "restarts": the lock of the first attempt runs out and another worker takes both jobs over and finishes them.
  server.clock.advance(server.jobs.config.timeoutMs + 1000);
  const taken = [await server.jobs.claim(), await server.jobs.claim()];
  assert.deepEqual(
    taken.map((j) => j.attempts),
    [2, 2],
  );
  await server.db.Job.update({ status: 'done', result: { by: 'new' }, lockedUntil: null }, { where: { id: [a.id, b.id] } });
  open();
  await server.jobs.idle();
  for (const job of [a, b]) {
    const saved = await server.db.Job.findByPk(job.id);
    assert.equal(saved.status, 'done');
    assert.deepEqual(saved.result, { by: 'new' });
    assert.equal(saved.attempts, 2);
  }
});
