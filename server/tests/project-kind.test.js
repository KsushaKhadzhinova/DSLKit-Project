'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, validProject } = require('./helpers');

test('the kind of a project is diagram by default, can be board, cannot change, and nothing else is accepted', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const user = await s.signup();
  const create = (body) => s.api('POST', '/api/projects', { token: user.token, body: validProject(body) });
  const update = (id, body) => s.api('PATCH', `/api/projects/${id}`, { token: user.token, body });
  const plain = (await create({})).body.project;
  assert.equal(plain.kind, 'diagram');
  const board = (await create({ kind: 'board', notation: 'board' })).body.project;
  assert.equal(board.kind, 'board');
  assert.equal((await s.api('GET', `/api/projects/${board.id}`, { token: user.token })).body.project.kind, 'board');
  assert.equal((await create({ kind: 'sheet' })).status, 400);
  assert.equal((await update(board.id, { kind: 'diagram' })).status, 400);
});

test('only a board may keep a source longer than the text of a diagram', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const user = await s.signup();
  const { sourceMax, boardSourceMax } = s.config.limits;
  const create = (body) => s.api('POST', '/api/projects', { token: user.token, body: validProject(body) });
  const update = (id, body) => s.api('PATCH', `/api/projects/${id}`, { token: user.token, body });
  const long = 'a'.repeat(sourceMax + 1);
  assert.equal((await create({ source: long })).status, 400);
  assert.equal((await create({ kind: 'board', notation: 'board', source: 'a'.repeat(boardSourceMax + 1) })).status, 400);
  const board = (await create({ kind: 'board', notation: 'board', source: long, clientId: 'b' })).body.project;
  assert.equal(board.source.length, sourceMax + 1);
  assert.equal((await update(board.id, { source: long + 'b' })).status, 200);
  const plain = (await create({ clientId: 'p' })).body.project;
  assert.equal((await update(plain.id, { source: long })).status, 400);
  assert.equal((await update(plain.id, { title: 'T' })).status, 200);
});
