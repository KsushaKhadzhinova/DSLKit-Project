'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, validProject } = require('./helpers');

test('the text style of a project is empty by default, can be set and changed, and nothing else is accepted', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const user = await s.signup();
  const create = (body) => s.api('POST', '/api/projects', { token: user.token, body: validProject(body) });
  const update = (id, body) => s.api('PATCH', `/api/projects/${id}`, { token: user.token, body });
  const plain = (await create({})).body.project;
  assert.equal(plain.textStyle, '');
  const styled = (await create({ textStyle: 'jetbrains-mono|115|blue' })).body.project;
  assert.equal(styled.textStyle, 'jetbrains-mono|115|blue');
  assert.equal((await update(plain.id, { textStyle: 'inter|90|default' })).body.project.textStyle, 'inter|90|default');
  assert.equal((await create({ textStyle: 'inter;130;red' })).status, 400);
  assert.equal((await update(styled.id, { textStyle: '<b>' })).status, 400);
});
