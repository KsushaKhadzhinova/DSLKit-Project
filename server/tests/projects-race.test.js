'use strict';
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, validProject } = require('./helpers');

describe('projects: parallel deletes and bounded lists', () => {
  let s;
  let owner;
  before(async () => {
    s = await startServer({ limits: { membersMax: 2 } });
    owner = await s.signup('user', 'Olga');
  });
  after(() => s.close());

  const create = async () => (await s.api('POST', '/api/projects', { token: owner.token, body: validProject() })).body.project;
  const call = (method, path) => s.api(method, path, { token: owner.token });

  test('of parallel DELETEs exactly one answers 204, the rest 404', async () => {
    for (let round = 0; round < 5; round += 1) {
      const p = await create();
      const res = await Promise.all(Array.from({ length: 6 }, () => call('DELETE', `/api/projects/${p.id}`)));
      assert.equal(res.filter((r) => r.status === 204).length, 1, res.map((r) => r.status).join());
      assert.ok(res.every((r) => r.status === 204 || r.status === 404));
      assert.equal((await call('GET', `/api/projects/${p.id}`)).status, 404);
    }
  });

  test('trash or restore racing with DELETE never reports a gone project as 200 afterwards', async () => {
    for (let round = 0; round < 5; round += 1) {
      const p = await create();
      const res = await Promise.all([
        call('POST', `/api/projects/${p.id}/trash`),
        call('DELETE', `/api/projects/${p.id}`),
        call('POST', `/api/projects/${p.id}/trash`),
        call('POST', `/api/projects/${p.id}/restore`),
      ]);
      assert.ok(
        res.every((r) => [200, 204, 404].includes(r.status)),
        res.map((r) => r.status).join(),
      );
      assert.equal((await call('GET', `/api/projects/${p.id}`)).status, 404);
    }
  });

  test('trash and restore of a row that was deleted meanwhile end in 404', async () => {
    const p = await create();
    assert.equal((await call('DELETE', `/api/projects/${p.id}`)).status, 204);
    assert.equal((await call('POST', `/api/projects/${p.id}/trash`)).status, 404);
    assert.equal((await call('POST', `/api/projects/${p.id}/restore`)).status, 404);
  });

  test('the member list has a ceiling', async () => {
    const p = await create();
    for (const name of ['Ann', 'Bob', 'Cid']) {
      const u = await s.signup('user', name);
      assert.equal((await s.api('PUT', `/api/projects/${p.id}/members/${u.id}`, { token: owner.token, body: { access: 'read' } })).status, 200);
    }
    const list = await call('GET', `/api/projects/${p.id}/members`);
    assert.equal(list.body.items.length, 2);
  });

  test('the version list is not longer than the number of kept versions', async () => {
    const p = await create();
    for (let i = 0; i < 35; i += 1) await s.api('PATCH', `/api/projects/${p.id}`, { token: owner.token, body: { source: `a -> b${i}` } });
    const list = await call('GET', `/api/projects/${p.id}/versions`);
    assert.equal(list.body.items.length, 30);
    assert.equal(list.body.items[0].rev, 36);
  });
});
