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
