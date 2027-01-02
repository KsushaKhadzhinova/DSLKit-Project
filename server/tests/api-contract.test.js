'use strict';
// Contract tests of the whole API surface. The list of routes comes from openapi.json (which openapi.test.js keeps equal to the
// routes Express registers), so a new route is swept here at once: a status that the description does not list fails the test.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { startServer, validProject, uniqueEmail } = require('./helpers');
const spec = require('../openapi.json');

const OPS = Object.entries(spec.paths).flatMap(([path, ops]) =>
  Object.entries(ops).map(([method, op]) => ({ key: `${method.toUpperCase()} ${path}`, method: method.toUpperCase(), path, op })),
);
const BODY_OPS = OPS.filter((o) => o.op.requestBody && ['POST', 'PUT', 'PATCH'].includes(o.method));
const concrete = (path) => path.replace('{rev}', '1').replace(/\{\w+\}/g, () => randomUUID());
const documented = (o) => Object.keys(o.op.responses).map(Number);

let server;
let user;
let admin;
before(async () => {
  server = await startServer({ jobHandlers: { echo: async () => ({}) } });
  user = await server.signup('user');
  admin = await server.signup('admin');
});
after(async () => {
  await server.close();
});

const expectError = (res, status, code) => {
  assert.equal(res.status, status, res.text);
  assert.equal(typeof res.body?.error?.code, 'string', res.text);
  assert.equal(typeof res.body.error.message, 'string');
  assert.deepEqual(Object.keys(res.body), ['error']);
  if (code) assert.equal(res.body.error.code, code);
};

test('every operation answers a bare request with a status that openapi.json lists, and errors have the documented shape', async () => {
  for (const o of OPS) {
    const init = o.op.requestBody ? { body: {} } : {};
    const res = await server.api(o.method, concrete(o.path), init);
    assert.ok(documented(o).includes(res.status), `${o.key}: got ${res.status}, documented ${documented(o)}`);
    if (res.status >= 400) expectError(res, res.status);
    assert.ok(res.headers.get('x-request-id'), o.key);
  }
});

test('operations with bearerAuth answer 401 without a token, with a junk token and with a wrong scheme', async () => {
  for (const o of OPS.filter((x) => x.op.security)) {
    for (const headers of [
      {},
      { authorization: 'Bearer not-a-token' },
      { authorization: `Basic ${user.token}` },
      { authorization: `Bearer ${user.token} extra` },
    ]) {
      const res = await server.api(o.method, concrete(o.path), { headers, body: o.op.requestBody ? {} : undefined });
      expectError(res, 401, 'unauthorized');
    }
  }
});

test('every response carries the security headers and an X-Request-Id, also an error and an unknown path', async () => {
  const cases = [
    await server.api('GET', '/api/health'),
    await server.api('GET', '/api/me', { token: user.token }),
    await server.api('GET', '/api/me'),
    await server.api('GET', '/api/no/such/route'),
    await server.api('POST', '/api/projects', { token: user.token, raw: '{', headers: { 'content-type': 'application/json' } }),
  ];
  for (const res of cases) {
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.match(res.headers.get('content-type'), /^application\/json/);
    assert.ok(res.headers.get('x-request-id'));
  }
});

test('X-Request-Id: a plain caller id is echoed, a junk one is replaced', async () => {
  const good = await server.api('GET', '/api/health', { headers: { 'x-request-id': 'contract-test-1234' } });
  assert.equal(good.headers.get('x-request-id'), 'contract-test-1234');
  for (const junk of ['short', 'has space in it!', 'x'.repeat(65)]) {
    const res = await server.api('GET', '/api/health', { headers: { 'x-request-id': junk } });
    assert.notEqual(res.headers.get('x-request-id'), junk);
    assert.ok(res.headers.get('x-request-id'));
  }
});

test('unknown paths answer 404 not_found in the error shape, for every method', async () => {
  for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) {
    const res = await server.api(method, '/api/does-not-exist', { token: user.token, body: method === 'GET' || method === 'DELETE' ? undefined : {} });
    expectError(res, 404, 'not_found');
  }
});

test('health and readiness have the documented bodies', async () => {
  const health = await server.api('GET', '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.status, 'ok');
  assert.equal(typeof health.body.mail, 'boolean');
  const ready = await server.api('GET', '/api/ready');
  assert.equal(ready.status, 200);
  assert.deepEqual(ready.body, { status: 'ready', database: 'ok' });
});

test('a body with a Content-Type other than JSON is 415 on every operation that takes a body', async () => {
  for (const o of BODY_OPS) {
    for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x']) {
      const res = await server.api(o.method, concrete(o.path), { token: user.token, raw: 'a=b', headers: { 'content-type': type } });
      expectError(res, 415, 'unsupported_media_type');
    }
  }
});

test('an unsupported charset is 415, a declared utf-8 charset is accepted', async () => {
  const bad = await server.api('POST', '/api/projects', {
    token: user.token,
    raw: JSON.stringify(validProject()),
    headers: { 'content-type': 'application/json; charset=utf-16' },
  });
  expectError(bad, 415, 'unsupported_media_type');
  const ok = await server.api('POST', '/api/projects', {
    token: user.token,
    raw: JSON.stringify(validProject({ title: 'charset ok' })),
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
  assert.equal(ok.status, 201, ok.text);
});

test('a request without a body needs no Content-Type: action routes work with an empty POST', async () => {
  const created = await server.api('POST', '/api/projects', { token: user.token, body: validProject({ title: 'no body action' }) });
  const res = await server.api('POST', `/api/projects/${created.body.project.id}/trash`, { token: user.token });
  assert.equal(res.status, 200, res.text);
});

test('broken JSON is 400 invalid_json on every body operation, whatever the shape of the breakage', async () => {
  for (const o of BODY_OPS) {
    for (const raw of ['{', '{"a":', 'not json', '"just a string"', '42', '\u0000']) {
      const res = await server.api(o.method, concrete(o.path), { token: user.token, raw, headers: { 'content-type': 'application/json' } });
      expectError(res, 400, 'invalid_json');
    }
  }
});

test('an empty JSON body is a validation error, not a crash', async () => {
  for (const [method, path] of [
    ['POST', '/api/projects'],
    ['POST', '/api/auth/login'],
    ['POST', '/api/auth/register'],
    ['POST', '/api/feedback'],
    ['PUT', '/api/lessons/progress'],
  ]) {
    const empty = await server.api(method, path, { token: user.token, raw: '', headers: { 'content-type': 'application/json' } });
    expectError(empty, 400);
    const object = await server.api(method, path, { token: user.token, body: {} });
    expectError(object, 400);
    const array = await server.api(method, path, { token: user.token, body: [] });
    expectError(array, 400);
  }
  const mine = await server.api('POST', '/api/projects', { token: user.token, body: validProject() });
  const patch = await server.api('PATCH', `/api/projects/${mine.body.project.id}`, { token: user.token, body: {} });
  expectError(patch, 400);
});

test('a JSON null or a wrong type of field is 400, never 500', async () => {
  for (const body of [null, { title: null }, { title: 5 }, { title: ['x'] }, { title: {} }]) {
    const res = await server.api('POST', '/api/projects', { token: user.token, body });
    expectError(res, 400);
  }
  const jobs = await server.api('POST', '/api/jobs', { token: user.token, body: null });
  expectError(jobs, 400);
});

test('unicode text comes back byte for byte: cyrillic, CJK, emoji, right-to-left, combining marks', async () => {
  const samples = ['Диаграмма процесса', '日本語のタイトル', 'rocket 🚀 and 👩‍💻', 'عنوان بالعربية', 'e\u0301 combining', 'ß ǅ İ ﬃ'];
  for (const title of samples) {
    const created = await server.api('POST', '/api/projects', {
      token: user.token,
      body: validProject({ title, description: `описание ${title}`, source: `a -> b // ${title}\n` }),
    });
    assert.equal(created.status, 201, `${title}: ${created.text}`);
    assert.match(created.headers.get('content-type'), /charset=utf-8/i);
    const got = await server.api('GET', `/api/projects/${created.body.project.id}`, { token: user.token });
    assert.equal(got.body.project.title, title);
    assert.equal(got.body.project.description, `описание ${title}`);
    assert.equal(got.body.project.source, `a -> b // ${title}\n`);
    const listed = await server.api('GET', `/api/projects?mine=true&full=true&pageSize=50&q=${encodeURIComponent(title.slice(0, 6))}`, { token: user.token });
    assert.equal(listed.status, 200, listed.text);
  }
});

test('unicode in other inputs: the waitlist takes letters of any script, the lessons progress takes only plain ids', async () => {
  const wait = await server.api('POST', '/api/waitlist', {
    body: { name: 'Ксения Ханьжинова', email: uniqueEmail('wait'), notation: 'bpmn', team: 3, comment: 'привет 🚀 世界', consent: true, language: 'ru' },
  });
  assert.equal(wait.status, 202, wait.text);
  assert.deepEqual(wait.body, { status: 'received' });
  const lessons = await server.api('PUT', '/api/lessons/progress', { token: user.token, body: { progress: { урок: ['шаг'] } } });
  expectError(lessons, 400, 'validation_failed');
});

test('a percent-encoded path that is not valid UTF-8 or not an id is a 404, not a 500', async () => {
  for (const id of ['%FF', '%00', '..%2F..%2Fetc', '%E4%B8%AD', 'not-a-uuid']) {
    const res = await server.api('GET', `/api/projects/${id}`, { token: user.token });
    assert.ok([400, 404].includes(res.status), `${id}: ${res.status}`);
    assert.equal(res.body.error.code === undefined, false);
  }
  const bad = await server.api('GET', `/api/projects/${randomUUID()}/versions/abc`, { token: user.token });
  expectError(bad, 404);
});

test('statuses 200, 201, 400, 401, 403, 404, 409 of the project routes', async () => {
  const a = await server.signup('user');
  const b = await server.signup('user');
  const created = await server.api('POST', '/api/projects', { token: a.token, body: validProject({ visibility: 'shared' }) });
  assert.equal(created.status, 201);
  const project = (await server.api('GET', `/api/projects/${created.body.project.id}`, { token: a.token })).body.project;
  assert.deepEqual(Object.keys(project).sort(), [
    'access',
    'clientId',
    'createdAt',
    'description',
    'id',
    'kind',
    'mode',
    'notation',
    'owner',
    'rev',
    'source',
    'textStyle',
    'title',
    'trashedAt',
    'updatedAt',
    'visibility',
  ]);
  assert.equal(project.access, 'owner');
  assert.deepEqual(Object.keys(project.owner).sort(), ['displayName', 'id']);
  assert.equal(project.rev, 1);

  const got = await server.api('GET', `/api/projects/${project.id}`, { token: a.token });
  assert.equal(got.status, 200);
  // A reader of a shared project may look, not write or delete.
  const seen = await server.api('GET', `/api/projects/${project.id}`, { token: b.token });
  assert.equal(seen.status, 200);
  expectError(await server.api('PATCH', `/api/projects/${project.id}`, { token: b.token, body: { title: 'mine now' } }), 403, 'forbidden');
  expectError(await server.api('DELETE', `/api/projects/${project.id}`, { token: b.token }), 403, 'forbidden');
  expectError(await server.api('POST', `/api/projects/${project.id}/trash`, { token: b.token }), 403, 'forbidden');
  // A private project of another account does not exist for the caller.
  const secret = await server.api('POST', '/api/projects', { token: a.token, body: validProject({ visibility: 'private' }) });
  expectError(await server.api('GET', `/api/projects/${secret.body.project.id}`, { token: b.token }), 404, 'not_found');
  // 409 rev_conflict carries the current project so the client can merge.
  const stale = await server.api('PATCH', `/api/projects/${project.id}`, { token: a.token, body: { title: 'x', baseRev: 99 } });
  expectError(stale, 409, 'rev_conflict');
  assert.equal(stale.body.error.current.id, project.id);
  // 409 project_trashed.
  await server.api('POST', `/api/projects/${project.id}/trash`, { token: a.token });
  expectError(await server.api('PATCH', `/api/projects/${project.id}`, { token: a.token, body: { title: 'x' } }), 409, 'project_trashed');
  // 400 details name the field.
  const bad = await server.api('POST', '/api/projects', { token: a.token, body: validProject({ notation: 5 }) });
  expectError(bad, 400, 'validation_failed');
  assert.ok(Array.isArray(bad.body.error.details) && bad.body.error.details.every((d) => typeof d.field === 'string' && typeof d.message === 'string'));
});

test('statuses 403 and 404 of the admin routes, and 409 when an admin changes their own role', async () => {
  const plain = await server.signup('user');
  for (const [method, path] of [
    ['GET', '/api/users'],
    ['GET', '/api/logs'],
    ['GET', '/api/waitlist'],
    ['PATCH', `/api/users/${plain.id}`],
    ['POST', `/api/users/${plain.id}/unlock`],
  ]) {
    expectError(await server.api(method, path, { token: plain.token, body: method === 'PATCH' ? { role: 'admin' } : undefined }), 403, 'forbidden');
  }
  expectError(await server.api('PATCH', `/api/users/${randomUUID()}`, { token: admin.token, body: { role: 'user' } }), 404, 'not_found');
  expectError(await server.api('POST', `/api/users/${randomUUID()}/unlock`, { token: admin.token }), 404, 'not_found');
  expectError(await server.api('PATCH', `/api/users/not-a-uuid`, { token: admin.token, body: { role: 'user' } }), 404, 'not_found');
  expectError(await server.api('PATCH', `/api/users/${admin.id}`, { token: admin.token, body: { role: 'user' } }), 409, 'own_role_locked');
  expectError(await server.api('PATCH', `/api/users/${plain.id}`, { token: admin.token, body: { role: 'emperor' } }), 400, 'validation_failed');
  const view = await server.api('PATCH', `/api/users/${plain.id}`, { token: admin.token, body: { role: 'user' } });
  assert.equal(view.status, 200);
  assert.deepEqual(Object.keys(view.body.user).sort(), ['createdAt', 'displayName', 'email', 'id', 'locked', 'role']);
});

test('lists share one envelope {items, page, pageSize, total} and one paging contract', async () => {
  const owner = await server.signup('user');
  for (const title of ['list b', 'list a', 'list c', 'list d', 'list e'])
    await server.api('POST', '/api/projects', { token: owner.token, body: validProject({ title }) });
  const query = (s) => server.api('GET', `/api/projects?mine=true&${s}`, { token: owner.token });
  const first = await query('pageSize=2&page=1&sort=title&order=asc');
  assert.equal(first.status, 200);
  assert.deepEqual(Object.keys(first.body).sort(), ['items', 'page', 'pageSize', 'total']);
  assert.equal(first.body.total, 5);
  assert.equal(first.body.page, 1);
  assert.equal(first.body.pageSize, 2);
  assert.deepEqual(
    first.body.items.map((p) => p.title),
    ['list a', 'list b'],
  );
  assert.ok(
    first.body.items.every((p) => !('source' in p)),
    'the list leaves the source out unless full=true',
  );
  const second = await query('pageSize=2&page=2&sort=title&order=asc');
  assert.deepEqual(
    second.body.items.map((p) => p.title),
    ['list c', 'list d'],
  );
  const third = await query('pageSize=2&page=3&sort=title&order=asc');
  assert.deepEqual(
    third.body.items.map((p) => p.title),
    ['list e'],
  );
  const past = await query('pageSize=2&page=99&sort=title&order=asc');
  assert.equal(past.status, 200);
  assert.deepEqual(past.body.items, []);
  assert.equal(past.body.total, 5);
  const desc = await query('sort=title&order=desc');
  assert.deepEqual(
    desc.body.items.map((p) => p.title),
    ['list e', 'list d', 'list c', 'list b', 'list a'],
  );
  assert.equal((await query('full=true&pageSize=1')).body.items[0].source.length > 0, true);
  const defaults = await query('');
  assert.equal(defaults.body.page, 1);
  assert.equal(defaults.body.pageSize, 20);
  const max = await query('pageSize=50');
  assert.equal(max.body.pageSize, 50);
});

test('bad paging and filter parameters are 400 validation_failed with the field named', async () => {
  const bads = [
    'page=0',
    'page=-1',
    'page=1.5',
    'page=abc',
    'page=1000001',
    'page=1&page=2',
    'pageSize=0',
    'pageSize=51',
    'pageSize=',
    'sort=password',
    'order=sideways',
    'q=' + 'x'.repeat(81),
    'unknown=1',
    'trashed=maybe',
    'mine=1',
    'visibility=public',
    'full=false',
    'updatedSince=yesterday',
  ];
  for (const s of bads) {
    const res = await server.api('GET', `/api/projects?${s}`, { token: user.token });
    expectError(res, 400, 'validation_failed');
    assert.ok(Array.isArray(res.body.error.details) && res.body.error.details.length > 0, s);
  }
  for (const path of ['/api/users', '/api/logs', '/api/waitlist']) {
    for (const s of ['page=0', 'pageSize=0', 'pageSize=100000', 'unknown=1']) {
      expectError(await server.api('GET', `${path}?${s}`, { token: admin.token }), 400, 'validation_failed');
    }
    const ok = await server.api('GET', path, { token: admin.token });
    assert.equal(ok.status, 200);
    assert.deepEqual(Object.keys(ok.body).sort(), ['items', 'page', 'pageSize', 'total']);
  }
});

test('the other lists: users by name with unicode search, logs newest first', async () => {
  const users = await server.api('GET', `/api/users?q=${encodeURIComponent('Test')}&pageSize=2`, { token: admin.token });
  assert.equal(users.status, 200);
  assert.ok(users.body.items.length <= 2);
  assert.ok(users.body.items.every((u) => !('passwordHash' in u) && !('password' in u)));
  const logs = await server.api('GET', '/api/logs?pageSize=5', { token: admin.token });
  assert.equal(logs.status, 200);
  const ids = logs.body.items.map((l) => l.id);
  assert.deepEqual(
    ids,
    [...ids].sort((x, y) => y - x),
  );
});

test('idempotency: the same clientId gives 201 then 200 with the same project', async () => {
  const clientId = randomUUID();
  const first = await server.api('POST', '/api/projects', { token: user.token, body: validProject({ clientId }) });
  const again = await server.api('POST', '/api/projects', { token: user.token, body: validProject({ clientId, title: 'other title' }) });
  assert.equal(first.status, 201, first.text);
  assert.equal(again.status, 200, again.text);
  assert.equal(again.body.existing, true);
  assert.equal(again.body.project.id, first.body.project.id);
  assert.equal(again.body.project.title, first.body.project.title, 'the replay does not overwrite');
});

test('idempotency: trash and restore repeat safely, a repeated DELETE is 404, a save that changes nothing keeps the revision', async () => {
  const made = await server.api('POST', '/api/projects', { token: user.token, body: validProject({ title: 'idem' }) });
  const url = `/api/projects/${made.body.project.id}`;
  const t1 = await server.api('POST', `${url}/trash`, { token: user.token });
  const t2 = await server.api('POST', `${url}/trash`, { token: user.token });
  assert.equal(t1.status, 200);
  assert.equal(t2.status, 200);
  assert.equal(t2.body.project.trashedAt, t1.body.project.trashedAt);
  const r1 = await server.api('POST', `${url}/restore`, { token: user.token });
  const r2 = await server.api('POST', `${url}/restore`, { token: user.token });
  assert.equal(r1.status, 200);
  assert.equal(r2.status, 200);
  assert.equal(r2.body.project.trashedAt, null);
  const p1 = await server.api('PATCH', `${url}`, { token: user.token, body: { title: 'idem 2' } });
  const p2 = await server.api('PATCH', `${url}`, { token: user.token, body: { title: 'idem 2' } });
  assert.equal(p1.body.project.rev, 2);
  assert.equal(p2.body.project.rev, 2);
  const d1 = await server.api('DELETE', url, { token: user.token });
  assert.equal(d1.status, 204);
  assert.equal(d1.text, '');
  expectError(await server.api('DELETE', url, { token: user.token }), 404, 'not_found');
  expectError(await server.api('GET', url, { token: user.token }), 404, 'not_found');
});

test('idempotency: PUT lessons progress adds steps once and repeats give the same whole progress', async () => {
  const one = await server.signup('user');
  const body = { progress: { 'intro-1': ['s1', 's2', 's1'] } };
  const a = await server.api('PUT', '/api/lessons/progress', { token: one.token, body });
  const b = await server.api('PUT', '/api/lessons/progress', { token: one.token, body });
  assert.equal(a.status, 200);
  assert.deepEqual(a.body, { progress: { 'intro-1': ['s1', 's2'] } });
  assert.deepEqual(b.body, a.body);
  const read = await server.api('GET', '/api/lessons/progress', { token: one.token });
  assert.deepEqual(read.body, a.body);
  for (const progress of [[], null, 'x', { 'Bad Id': [] }, { a: 'x' }, { a: [1] }, { a: Array(101).fill('s') }]) {
    expectError(await server.api('PUT', '/api/lessons/progress', { token: one.token, body: { progress } }), 400, 'validation_failed');
  }
});

test('idempotency: a job with the same idempotencyKey is 202 then 200 with the same job; a job is visible to its owner only', async () => {
  const idempotencyKey = `key-${randomUUID()}`;
  const first = await server.api('POST', '/api/jobs', { token: user.token, body: { kind: 'echo', payload: { n: 1 }, idempotencyKey } });
  const again = await server.api('POST', '/api/jobs', { token: user.token, body: { kind: 'echo', payload: { n: 2 }, idempotencyKey } });
  assert.equal(first.status, 202, first.text);
  assert.equal(again.status, 200, again.text);
  assert.equal(again.body.job.id, first.body.job.id);
  const read = await server.api('GET', `/api/jobs/${first.body.job.id}`, { token: user.token });
  assert.equal(read.status, 200);
  expectError(await server.api('GET', `/api/jobs/${first.body.job.id}`, { token: admin.token }), 404, 'not_found');
  expectError(await server.api('GET', '/api/jobs/not-a-uuid', { token: user.token }), 400, 'validation_failed');
  expectError(await server.api('POST', '/api/jobs', { token: user.token, body: { kind: 'no-such-kind' } }), 400, 'unsupported_kind');
  expectError(await server.api('POST', '/api/jobs', { token: user.token, body: { kind: 'echo', payload: [] } }), 400, 'validation_failed');
  expectError(await server.api('POST', '/api/jobs', { token: user.token, body: { kind: 'echo', idempotencyKey: 5 } }), 400, 'validation_failed');
});

test('the waitlist: a repeated application is accepted the same way, a honeypot is answered like a real one', async () => {
  const body = { name: 'Anna Test', email: uniqueEmail('twice'), notation: 'erd', team: 1, comment: '', consent: true, language: 'en' };
  const a = await server.api('POST', '/api/waitlist', { body });
  const b = await server.api('POST', '/api/waitlist', { body: { ...body, website: 'http://spam.test' } });
  assert.equal(a.status, 202, a.text);
  assert.deepEqual(a.body, b.body);
  expectError(await server.api('POST', '/api/waitlist', { body: { ...body, consent: false } }), 400, 'validation_failed');
});

test('429 carries the error shape and a numeric Retry-After, and the next window lets requests through again', async () => {
  const limited = await startServer({ limits: { generalRateMax: 3 } });
  try {
    const seen = [];
    for (let i = 0; i < 6; i += 1) seen.push(await limited.api('GET', '/api/me'));
    const refused = seen.find((r) => r.status === 429);
    assert.ok(refused, seen.map((r) => r.status).join());
    expectError(refused, 429, 'rate_limited');
    assert.match(refused.headers.get('retry-after'), /^\d+$/);
    assert.ok(Number(refused.headers.get('retry-after')) >= 1);
    // The readiness probe is outside the limit so the host still sees the service.
    assert.equal((await limited.api('GET', '/api/ready')).status, 200);
    limited.clock.advance(5 * 60_000);
    assert.notEqual((await limited.api('GET', '/api/health')).status, 429);
  } finally {
    await limited.close();
  }
});

test('CORS: an allowed origin is echoed with credentials, a foreign one gets no CORS headers, preflight is 204', async () => {
  const ok = await server.api('GET', '/api/health', { headers: { origin: 'http://localhost:5173' } });
  assert.equal(ok.headers.get('access-control-allow-origin'), 'http://localhost:5173');
  assert.equal(ok.headers.get('access-control-allow-credentials'), 'true');
  assert.match(ok.headers.get('vary'), /Origin/i);
  const foreign = await server.api('GET', '/api/health', { headers: { origin: 'https://evil.test' } });
  assert.equal(foreign.headers.get('access-control-allow-origin'), null);
  const pre = await server.api('OPTIONS', '/api/projects', {
    headers: { origin: 'http://localhost:5173', 'access-control-request-method': 'PATCH' },
  });
  assert.equal(pre.status, 204);
  assert.match(pre.headers.get('access-control-allow-methods'), /PATCH/);
  const preForeign = await server.api('OPTIONS', '/api/projects', { headers: { origin: 'https://evil.test', 'access-control-request-method': 'PATCH' } });
  assert.equal(preForeign.status, 204);
  assert.equal(preForeign.headers.get('access-control-allow-methods'), null);
});

test('every operation of openapi.json was exercised by the sweep above and all of them are under /api', () => {
  assert.ok(OPS.length >= 40);
  for (const o of OPS) assert.ok(o.path.startsWith('/api/'), o.key);
  // Each operation states at least one success status, and the codes are real HTTP statuses.
  for (const o of OPS) {
    const codes = documented(o);
    assert.ok(
      codes.some((c) => c >= 200 && c < 300),
      o.key,
    );
    assert.ok(
      codes.every((c) => Number.isInteger(c) && c >= 200 && c < 600),
      o.key,
    );
  }
});
