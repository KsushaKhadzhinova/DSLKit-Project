'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { startServer } = require('./helpers');

test('lesson progress needs an account, is merged and never shrinks', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  assert.equal((await server.api('GET', '/api/lessons/progress')).status, 401);
  assert.equal((await server.api('PUT', '/api/lessons/progress', { body: { progress: {} } })).status, 401);
  const ann = await server.signup();
  const bob = await server.signup();
  const get = (user) => server.api('GET', '/api/lessons/progress', { token: user.token });
  const put = (user, progress) => server.api('PUT', '/api/lessons/progress', { token: user.token, body: { progress } });
  assert.deepEqual((await get(ann)).body, { progress: {} });
  assert.deepEqual((await put(ann, { idef0: ['a', 'b', 'a'] })).body, { progress: { idef0: ['a', 'b'] } });
  assert.deepEqual((await put(ann, { idef0: ['c'], bpmn: ['x'] })).body, { progress: { bpmn: ['x'], idef0: ['a', 'b', 'c'] } });
  assert.deepEqual((await put(ann, {})).body, { progress: { bpmn: ['x'], idef0: ['a', 'b', 'c'] } });
  assert.deepEqual((await get(ann)).body.progress.idef0, ['a', 'b', 'c']);
  assert.deepEqual((await get(bob)).body, { progress: {} });
});

test('lesson progress refuses a malformed body', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const user = await server.signup();
  const put = (body) => server.api('PUT', '/api/lessons/progress', { token: user.token, body });
  const many = Object.fromEntries(Array.from({ length: 51 }, (_, i) => [`l${i}`, []]));
  const bad = [
    {},
    { progress: null },
    { progress: [] },
    { progress: 'x' },
    { progress: { 'Bad Id': ['a'] } },
    { progress: { a: 'b' } },
    { progress: { a: [1] } },
    { progress: { a: ['x y'] } },
    { progress: { a: Array.from({ length: 101 }, (_, i) => `s${i}`) } },
    { progress: many },
  ];
  for (const body of bad) assert.equal((await put(body)).status, 400, JSON.stringify(body).slice(0, 40));
  assert.equal((await server.api('GET', '/api/lessons/progress', { token: user.token })).body.progress.a, undefined);
});

test('lesson progress has a ceiling per account: steps and size', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const put = (user, progress) => server.api('PUT', '/api/lessons/progress', { token: user.token, body: { progress } });
  const rowsUser = await server.signup();
  const block = (from, count) =>
    Object.fromEntries(Array.from({ length: count / 100 }, (_, i) => [`l${from + i}`, Array.from({ length: 100 }, (_, k) => `s${k}`)]));
  assert.equal((await put(rowsUser, block(0, 2000))).status, 200);
  // a step already saved costs nothing, a new one is over the ceiling
  assert.equal((await put(rowsUser, block(0, 100))).status, 200);
  const over = await put(rowsUser, { extra: ['one'] });
  assert.equal(over.status, 413);
  assert.equal(over.body.error.code, 'lesson_progress_quota');
  assert.equal((await server.api('GET', '/api/lessons/progress', { token: rowsUser.token })).body.progress.extra, undefined);

  const bytesUser = await server.signup();
  // ids of 40 characters: 80 bytes a step, so 60000 bytes hold 750 steps, fewer than the step ceiling
  const ids = (prefix, n) => Array.from({ length: n }, (_, k) => prefix + String(k).padStart(40 - prefix.length, '0'));
  const lessons = (n) => Object.fromEntries(ids('lesson', n).map((id) => [id, ids('step', 100)]));
  assert.equal((await put(bytesUser, lessons(7))).status, 200);
  const status = (await put(bytesUser, { ...lessons(7), [ids('other', 1)[0]]: ids('step', 100) })).status;
  assert.equal(status, 413);
});
