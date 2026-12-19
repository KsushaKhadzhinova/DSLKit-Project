'use strict';
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { startServer, validProject } = require('./helpers');

describe('daily limit of new diagrams (SA-46)', () => {
  let s;
  before(async () => {
    s = await startServer({ limits: { projectsPerDay: 2 } });
    s.clock.now = Date.now(); // createdAt is stamped with the real time, the quota window with the clock
  });
  after(() => s.close());

  test('the third new diagram of a day is refused with 429 daily_limit; a repeat with the same clientId is not counted', async () => {
    const u = await s.signup();
    const create = (over) => s.api('POST', '/api/projects', { token: u.token, body: validProject(over) });
    assert.equal((await create({ clientId: 'a' })).status, 201);
    assert.equal((await create({ clientId: 'b' })).status, 201);
    assert.equal((await create({ clientId: 'a' })).body.existing, true);
    const third = await create({ clientId: 'c' });
    assert.equal(third.status, 429);
    assert.equal(third.body.error.code, 'daily_limit');
    assert.ok(third.headers.get('retry-after'));
  });

  test('an administrator is not limited', async () => {
    const a = await s.signup('admin');
    for (let i = 0; i < 4; i += 1) assert.equal((await s.api('POST', '/api/projects', { token: a.token, body: validProject() })).status, 201);
  });

  test('the count is per account', async () => {
    const x = await s.signup();
    const y = await s.signup();
    for (let i = 0; i < 2; i += 1) await s.api('POST', '/api/projects', { token: x.token, body: validProject() });
    assert.equal((await s.api('POST', '/api/projects', { token: y.token, body: validProject() })).status, 201);
  });
});

describe('daily limit renews at midnight UTC (T005)', () => {
  let s;
  before(async () => {
    s = await startServer({ limits: { projectsPerDay: 1 } });
    s.clock.now = Date.now();
  });
  after(() => s.close());

  test('a diagram made just before midnight still counts until midnight, and not after it', async () => {
    const u = await s.signup();
    const create = (clientId) => s.api('POST', '/api/projects', { token: u.token, body: validProject({ clientId }) });
    assert.equal((await create('a')).status, 201);
    const stamp = new Date(s.clock.now);
    const midnight = Date.UTC(stamp.getUTCFullYear(), stamp.getUTCMonth(), stamp.getUTCDate());
    // Move the only diagram to one second before midnight of the previous day, then to the very start of today.
    const setCreated = (at) => s.db.Project.update({ createdAt: new Date(at) }, { where: { ownerId: u.id }, silent: true });
    await setCreated(midnight - 1000);
    assert.equal((await create('b')).status, 201, 'a diagram of the previous UTC day is not counted');
    await setCreated(midnight);
    await s.db.Project.destroy({ where: { clientId: 'b' }, force: true });
    const refused = await create('c');
    assert.equal(refused.status, 429, 'a diagram at 00:00:00 UTC of today is counted');
    assert.equal(refused.body.error.code, 'daily_limit');
  });

  test('startOfUtcDay cuts the day at 00:00 UTC', () => {
    const { startOfUtcDay } = require('../src/routes-projects');
    assert.equal(startOfUtcDay(Date.UTC(2026, 11, 19, 23, 59, 59, 999)).toISOString(), '2026-12-19T00:00:00.000Z');
    assert.equal(startOfUtcDay(Date.UTC(2026, 11, 20, 0, 0, 0, 0)).toISOString(), '2026-12-20T00:00:00.000Z');
  });
});

describe('storage quota per account (SA-22)', () => {
  let s;
  before(async () => {
    s = await startServer({ limits: { storageBytesPerUser: 900_000 } });
  });
  after(() => s.close());

  test('create and update are refused with 413 storage_quota once the account is full', async () => {
    const quota = 900_000;
    const u = await s.signup();
    const big = 'x'.repeat(200000);
    let created = 0;
    let last;
    for (let i = 0; i < Math.ceil(quota / 400000) + 2; i += 1) {
      last = await s.api('POST', '/api/projects', { token: u.token, body: validProject({ source: big }) });
      if (last.status !== 201) break;
      created += 1;
    }
    assert.equal(last.status, 413);
    assert.equal(last.body.error.code, 'storage_quota');
    assert.ok(created >= Math.floor(quota / 400000) - 1);
    const list = await s.api('GET', '/api/projects?mine=true', { token: u.token });
    const id = list.body.items[0].id;
    const patch = await s.api('PATCH', `/api/projects/${id}`, { token: u.token, body: { source: 'z'.repeat(200000) } });
    assert.equal(patch.status, 413);
    const small = await s.api('PATCH', `/api/projects/${id}`, { token: u.token, body: { description: 'ok' } });
    assert.equal(small.status, 200);
    const other = await s.signup();
    assert.equal((await s.api('POST', '/api/projects', { token: other.token, body: validProject({ source: big }) })).status, 201);
  });
});

describe('list size (SA-19)', () => {
  let s;
  before(async () => {
    s = await startServer();
  });
  after(() => s.close());

  test('large JSON is gzip-compressed on request and plain otherwise', async () => {
    const u = await s.signup();
    for (let i = 0; i < 3; i += 1) await s.api('POST', '/api/projects', { token: u.token, body: validProject({ source: 'node -> node\n'.repeat(5000) }) });
    const url = `${s.base}/api/projects?full=true&pageSize=50`;
    const res = await fetch(url, { headers: { authorization: `Bearer ${u.token}`, 'accept-encoding': 'gzip' } });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-encoding'), 'gzip');
    assert.equal(JSON.parse(await res.text()).items.length, 3);
    const raw = await fetch(url, { headers: { authorization: `Bearer ${u.token}`, 'accept-encoding': 'identity' } });
    assert.equal(raw.headers.get('content-encoding'), null);
    assert.equal(zlib.gunzipSync(zlib.gzipSync(await raw.text())).length > 100000, true);
  });

  test('updatedSince returns only changed projects and rejects a bad date', async () => {
    const u = await s.signup();
    await s.api('POST', '/api/projects', { token: u.token, body: validProject({ title: 'Old' }) });
    await new Promise((r) => setTimeout(r, 20));
    const cut = new Date().toISOString();
    await new Promise((r) => setTimeout(r, 20));
    await s.api('POST', '/api/projects', { token: u.token, body: validProject({ title: 'New' }) });
    const res = await s.api('GET', `/api/projects?mine=true&updatedSince=${encodeURIComponent(cut)}`, { token: u.token });
    assert.deepEqual(
      res.body.items.map((p) => p.title),
      ['New'],
    );
    assert.equal((await s.api('GET', '/api/projects?updatedSince=nope', { token: u.token })).status, 400);
  });
});

describe('mail availability (SA-33)', () => {
  test('in production without mail the health says so and password reset answers 503', async () => {
    const s = await startServer({
      env: { NODE_ENV: 'production', DB_SYNC: 'true', CORS_ORIGINS: 'https://dslkit.app', BCRYPT_ROUNDS: '10' },
      mailer: { configured: false, sendPasswordReset: async () => {} },
    });
    try {
      const health = await s.api('GET', '/api/health');
      assert.equal(health.body.mail, false);
      const res = await s.api('POST', '/api/auth/password-reset/request', { body: { email: 'someone@example.test' } });
      assert.equal(res.status, 503);
      assert.equal(res.body.error.code, 'mail_unavailable');
    } finally {
      await s.close();
    }
  });

  test('with mail the health reports it and the request is accepted', async () => {
    const s = await startServer();
    try {
      assert.equal((await s.api('GET', '/api/health')).body.mail, true);
      assert.equal((await s.api('POST', '/api/auth/password-reset/request', { body: { email: 'someone@example.test' } })).status, 202);
    } finally {
      await s.close();
    }
  });
});
