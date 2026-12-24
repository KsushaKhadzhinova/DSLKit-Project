'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, validProject } = require('./helpers');

test('the mode of a project is strict by default, can be set to free, changed back, and nothing else is accepted', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const user = await s.signup();
  const create = (body) => s.api('POST', '/api/projects', { token: user.token, body: validProject(body) });
  const plain = (await create({})).body.project;
  assert.equal(plain.mode, 'strict');
  const free = (await create({ mode: 'free' })).body.project;
  assert.equal(free.mode, 'free');
  const update = (id, body) => s.api('PATCH', `/api/projects/${id}`, { token: user.token, body });
  assert.equal((await update(plain.id, { mode: 'free' })).body.project.mode, 'free');
  assert.equal((await update(plain.id, { mode: 'strict' })).body.project.mode, 'strict');
  assert.equal((await create({ mode: 'loose' })).status, 400);
  assert.equal((await update(free.id, { mode: 'loose' })).status, 400);
});
