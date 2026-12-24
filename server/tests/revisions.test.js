'use strict';
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, validProject } = require('./helpers');
const { purgeOldRecords } = require('../src/retention');

describe('revisions, trash, versions and client ids', () => {
  let s;
  let owner;
  let other;
  before(async () => {
    s = await startServer();
    owner = await s.signup('user', 'Olga');
    other = await s.signup('user', 'Oleg');
  });
  after(() => s.close());

  const make = async (over) => (await s.api('POST', '/api/projects', { token: owner.token, body: validProject(over) })).body.project;
  const patch = (id, body, who = owner) => s.api('PATCH', `/api/projects/${id}`, { token: who.token, body });

  test('a new project starts at revision 1 and every change raises it', async () => {
    const p = await make();
    assert.equal(p.rev, 1);
    assert.equal((await patch(p.id, { source: 'b -> c' })).body.project.rev, 2);
    assert.equal((await patch(p.id, { title: 'Two', baseRev: 2 })).body.project.rev, 3);
  });

  test('a save on an old revision answers 409 with the stored project and changes nothing', async () => {
    const p = await make();
    await patch(p.id, { source: 'first' });
    const stale = await patch(p.id, { source: 'mine', baseRev: 1 });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.error.code, 'rev_conflict');
    assert.equal(stale.body.error.current.source, 'first');
    assert.equal(stale.body.error.current.rev, 2);
    const kept = await s.api('GET', `/api/projects/${p.id}`, { token: owner.token });
    assert.equal(kept.body.project.source, 'first');
    assert.equal((await patch(p.id, { source: 'mine', baseRev: 2 })).body.project.rev, 3);
  });

  test('two saves of one revision at the same time: one wins, the other gets 409', async () => {
    const p = await make();
    const [a, b] = await Promise.all([patch(p.id, { source: 'a', baseRev: 1 }), patch(p.id, { source: 'b', baseRev: 1 })]);
    assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  });

  test('baseRev must be a non-negative integer', async () => {
    const p = await make();
    for (const baseRev of [-1, 1.5, '1', null]) assert.equal((await patch(p.id, { title: 'x', baseRev })).status, 400, String(baseRev));
  });

  test('upload with a client id is repeatable: the same project comes back and nothing is duplicated', async () => {
    const body = validProject({ clientId: 'plocal1', title: 'From the browser' });
    const first = await s.api('POST', '/api/projects', { token: owner.token, body });
    const again = await s.api('POST', '/api/projects', { token: owner.token, body: { ...body, source: 'changed later' } });
    assert.equal(first.status, 201);
    assert.equal(again.status, 200);
    assert.equal(again.body.existing, true);
    assert.equal(again.body.project.id, first.body.project.id);
    assert.equal(again.body.project.source, 'a -> b');
    const mine = await s.api('GET', '/api/projects?q=From the browser', { token: owner.token });
    assert.equal(mine.body.total, 1);
    const theirs = await s.api('POST', '/api/projects', { token: other.token, body });
    assert.equal(theirs.status, 201);
  });

  test('trash hides a project from the list, blocks edits, restore brings it back; both steps repeat safely', async () => {
    const p = await make({ title: 'Trashy' });
    const t = await s.api('POST', `/api/projects/${p.id}/trash`, { token: owner.token });
    assert.equal(t.status, 200);
    assert.ok(t.body.project.trashedAt);
    assert.equal((await s.api('POST', `/api/projects/${p.id}/trash`, { token: owner.token })).status, 200);
    const list = async (q) => (await s.api('GET', `/api/projects?q=Trashy${q}`, { token: owner.token })).body.total;
    assert.equal(await list(''), 0);
    assert.equal(await list('&trashed=true'), 1);
    const blocked = await patch(p.id, { title: 'No' });
    assert.equal(blocked.status, 409);
    assert.equal(blocked.body.error.code, 'project_trashed');
    const r = await s.api('POST', `/api/projects/${p.id}/restore`, { token: owner.token });
    assert.equal(r.body.project.trashedAt, null);
    assert.equal((await s.api('POST', `/api/projects/${p.id}/restore`, { token: owner.token })).status, 200);
    assert.equal(await list(''), 1);
    assert.equal((await patch(p.id, { title: 'Trashy again' })).status, 200);
  });

  test('trash and restore follow the delete right; an invalid trashed filter is rejected', async () => {
    const p = await make();
    assert.equal((await s.api('POST', `/api/projects/${p.id}/trash`, { token: other.token })).status, 404);
    await patch(p.id, { visibility: 'shared' });
    assert.equal((await s.api('POST', `/api/projects/${p.id}/trash`, { token: other.token })).status, 403);
    assert.equal((await s.api('GET', '/api/projects?trashed=maybe', { token: owner.token })).status, 400);
  });

  test('versions keep the states, newest first, and only the last ones', async () => {
    const p = await make({ source: 'v1' });
    for (let i = 2; i <= 34; i += 1) await patch(p.id, { source: `v${i}` });
    const list = await s.api('GET', `/api/projects/${p.id}/versions`, { token: owner.token });
    assert.equal(list.body.items.length, 30);
    assert.equal(list.body.items[0].rev, 34);
    assert.equal(list.body.items[29].rev, 5);
    assert.equal(list.body.items[0].source, undefined);
    const one = await s.api('GET', `/api/projects/${p.id}/versions/10`, { token: owner.token });
    assert.equal(one.body.version.source, 'v10');
    assert.equal((await s.api('GET', `/api/projects/${p.id}/versions/2`, { token: owner.token })).status, 404);
    assert.equal((await s.api('GET', `/api/projects/${p.id}/versions/abc`, { token: owner.token })).status, 404);
    assert.equal((await s.api('GET', `/api/projects/${p.id}/versions`, { token: other.token })).status, 404);
  });

  test('retention deletes projects that stayed in the trash longer than trashDays', async () => {
    const old = await make({ title: 'Old trash' });
    const fresh = await make({ title: 'Fresh trash' });
    const day = 86400_000;
    await s.db.Project.update({ deletedAt: new Date(s.clock.now - 31 * day) }, { where: { id: old.id } });
    await s.db.Project.update({ deletedAt: new Date(s.clock.now - 2 * day) }, { where: { id: fresh.id } });
    const done = await purgeOldRecords({ db: s.db, config: s.config, now: () => s.clock.now });
    assert.equal(done.trashed, 1);
    assert.equal(await s.db.Project.count({ where: { id: old.id } }), 0);
    assert.equal(await s.db.Project.count({ where: { id: fresh.id } }), 1);
  });

  test('the list carries the source only when full=true is asked', async () => {
    await make({ title: 'Listed', source: 'listed source' });
    const plain = await s.api('GET', '/api/projects?q=Listed', { token: owner.token });
    assert.equal(plain.body.items[0].source, undefined);
    const full = await s.api('GET', '/api/projects?q=Listed&full=true', { token: owner.token });
    assert.equal(full.body.items[0].source, 'listed source');
    assert.equal((await s.api('GET', '/api/projects?full=1', { token: owner.token })).status, 400);
  });

  test('CORS answers the site origin of the allow-list for a project request and refuses others', async () => {
    const ok = await s.api('OPTIONS', '/api/projects', { headers: { origin: 'http://localhost:5173', 'access-control-request-method': 'PATCH' } });
    assert.equal(ok.headers.get('access-control-allow-origin'), 'http://localhost:5173');
    const no = await s.api('OPTIONS', '/api/projects', { headers: { origin: 'http://evil.test', 'access-control-request-method': 'PATCH' } });
    assert.equal(no.headers.get('access-control-allow-origin'), null);
  });
});

test('a save that changes nothing keeps the revision and the older versions', async (t) => {
  const server = await startServer();
  t.after(server.close);
  const user = await server.signup();
  const body = validProject();
  const made = await server.api('POST', '/api/projects', { token: user.token, body });
  const path = `/api/projects/${made.body.project.id}`;
  for (const again of [body, { source: body.source, baseRev: 1 }, { baseRev: 1 }]) {
    const res = await server.api('PATCH', path, { token: user.token, body: again });
    assert.equal(res.status, 200);
    assert.equal(res.body.project.rev, 1);
  }
  const versions = await server.api('GET', `${path}/versions`, { token: user.token });
  assert.equal(versions.body.items.length, 1);
  const stale = await server.api('PATCH', path, { token: user.token, body: { source: body.source, baseRev: 9 } });
  assert.equal(stale.status, 409);
  const changed = await server.api('PATCH', path, { token: user.token, body: { source: 'b -> c', baseRev: 1 } });
  assert.equal(changed.body.project.rev, 2);
});
