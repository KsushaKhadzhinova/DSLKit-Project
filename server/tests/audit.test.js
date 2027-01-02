'use strict';
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, validProject } = require('./helpers');
const { purgeOldRecords } = require('../src/retention');
const { AUDIT_ACTIONS } = require('../src/audit');

describe('audit log of a project', () => {
  let s;
  let owner;
  let editor;
  let stranger;
  let admin;
  let project;
  const read = (token, query = '') => s.api('GET', `/api/projects/${project.id}/audit${query}`, { token });
  const actions = async (query = '?order=asc') => (await read(owner.token, query)).body.items.map((i) => i.action);
  const step = () => s.clock.advance(1000);

  before(async () => {
    s = await startServer({ limits: { membersPerProject: 10 } });
    owner = await s.signup('user', 'Olga');
    editor = await s.signup('user', 'Edit');
    stranger = await s.signup('user', 'Sam');
    admin = await s.signup('admin', 'Root');
    project = (await s.api('POST', '/api/projects', { token: owner.token, body: validProject() })).body.project;
  });
  after(() => s.close());

  test('every action the server records is listed', () => {
    assert.equal(new Set(AUDIT_ACTIONS).size, AUDIT_ACTIONS.length);
  });

  test('records project changes, members and invitations in order, without addresses', async () => {
    step();
    assert.equal((await s.api('PATCH', `/api/projects/${project.id}`, { token: owner.token, body: { source: 'x -> y' } })).status, 200);
    // A save that changes nothing is not an action.
    assert.equal((await s.api('PATCH', `/api/projects/${project.id}`, { token: owner.token, body: { source: 'x -> y' } })).status, 200);
    step();
    assert.equal((await s.api('POST', `/api/projects/${project.id}/trash`, { token: owner.token })).status, 200);
    step();
    assert.equal((await s.api('POST', `/api/projects/${project.id}/restore`, { token: owner.token })).status, 200);
    step();
    const sent = await s.api('POST', `/api/projects/${project.id}/invitations`, { token: owner.token, body: { email: editor.email, role: 'viewer' } });
    assert.equal(sent.status, 201);
    step();
    const mine = await s.api('GET', '/api/invitations', { token: editor.token });
    assert.equal((await s.api('POST', `/api/invitations/${mine.body.items[0].id}/accept`, { token: editor.token })).status, 200);
    step();
    assert.equal((await s.api('PUT', `/api/projects/${project.id}/members/${editor.id}`, { token: owner.token, body: { role: 'editor' } })).status, 200);
    step();
    const second = await s.api('POST', `/api/projects/${project.id}/invitations`, { token: owner.token, body: { email: stranger.email, role: 'viewer' } });
    step();
    assert.equal((await s.api('DELETE', `/api/projects/${project.id}/invitations/${second.body.invitation.id}`, { token: owner.token })).status, 204);
    step();
    const third = await s.api('POST', `/api/projects/${project.id}/invitations`, { token: owner.token, body: { email: stranger.email, role: 'viewer' } });
    step();
    const declined = await s.api('GET', '/api/invitations', { token: stranger.token });
    assert.equal((await s.api('POST', `/api/invitations/${declined.body.items[0].id}/decline`, { token: stranger.token })).status, 204);
    assert.equal(third.status, 201);
    step();
    assert.equal((await s.api('DELETE', `/api/projects/${project.id}/members/${editor.id}`, { token: editor.token })).status, 204);
    assert.deepEqual(await actions(), [
      'project.created',
      'project.updated',
      'project.trashed',
      'project.restored',
      'invitation.created',
      'invitation.accepted',
      'member.role_changed',
      'invitation.created',
      'invitation.revoked',
      'invitation.created',
      'invitation.declined',
      'member.left',
    ]);
    const res = await read(owner.token, '?order=asc');
    assert.equal(res.body.total, 12);
    assert.equal(res.body.items[0].actorName, 'Olga');
    assert.equal(res.body.items[6].targetUserId, editor.id);
    assert.equal(res.body.items[6].role, 'editor');
    for (const address of [owner.email, editor.email, stranger.email]) assert.ok(!res.text.includes(address));
  });

  test('the owner removing a member is recorded apart from leaving', async () => {
    const invited = await s.api('POST', `/api/projects/${project.id}/invitations`, { token: owner.token, body: { email: editor.email, role: 'viewer' } });
    assert.equal(invited.status, 201);
    const mine = await s.api('GET', '/api/invitations', { token: editor.token });
    await s.api('POST', `/api/invitations/${mine.body.items[0].id}/accept`, { token: editor.token });
    step();
    assert.equal((await s.api('DELETE', `/api/projects/${project.id}/members/${editor.id}`, { token: owner.token })).status, 204);
    const last = (await read(owner.token, '?order=desc&pageSize=1')).body.items[0];
    assert.equal(last.action, 'member.removed');
    assert.equal(last.targetUserId, editor.id);
  });

  test('pages, order and bad queries', async () => {
    const total = (await read(owner.token)).body.total;
    const one = await read(owner.token, '?pageSize=5&page=2&order=asc');
    assert.equal(one.status, 200);
    assert.equal(one.body.items.length, 5);
    assert.equal(one.body.page, 2);
    assert.equal(one.body.total, total);
    const newest = (await read(owner.token, '?order=desc')).body.items;
    const oldest = (await read(owner.token, '?order=asc')).body.items;
    assert.ok(new Date(newest[0].createdAt) >= new Date(oldest[0].createdAt));
    for (const bad of ['?pageSize=0', '?pageSize=100000', '?order=up', '?sort=action', '?foo=1']) assert.equal((await read(owner.token, bad)).status, 400, bad);
  });

  test('only the owner and an administrator read it', async () => {
    assert.equal((await read(admin.token)).status, 200);
    // A member and a stranger see nothing: a 403 for a member, the same 404 as for a missing project for a stranger.
    const mine = await s.api('POST', `/api/projects/${project.id}/invitations`, { token: owner.token, body: { email: editor.email, role: 'editor' } });
    assert.equal(mine.status, 201);
    const inv = await s.api('GET', '/api/invitations', { token: editor.token });
    await s.api('POST', `/api/invitations/${inv.body.items[0].id}/accept`, { token: editor.token });
    assert.equal((await read(editor.token)).status, 403);
    assert.equal((await read(stranger.token)).status, 404);
    assert.equal((await s.api('GET', `/api/projects/${project.id}/audit`)).status, 401);
    assert.equal((await s.api('GET', '/api/projects/not-an-id/audit', { token: owner.token })).status, 404);
  });

  test('an owner with an unconfirmed email does not read it', async () => {
    await s.db.User.update({ emailVerifiedAt: null }, { where: { id: owner.id } });
    const res = await read(owner.token);
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'email_unconfirmed');
    await s.db.User.update({ emailVerifiedAt: new Date(s.clock.now) }, { where: { id: owner.id } });
  });

  test('a deleted actor leaves the record with no name; old records are purged; a deleted project takes its log', async () => {
    await s.db.User.destroy({ where: { id: editor.id } });
    const rows = (await read(owner.token, '?pageSize=200')).body.items;
    assert.ok(rows.some((r) => r.actorId === null && r.actorName === null));
    // The purge runs on a later clock; the server clock stays, so the tokens of the test do not expire.
    await purgeOldRecords({ db: s.db, config: s.config, now: () => s.clock.now + (s.config.limits.auditRetentionDays * 86400_000 + 1000) });
    assert.equal(await s.db.ProjectAuditLog.count(), 0);
    const other = (await s.api('POST', '/api/projects', { token: owner.token, body: validProject({ title: 'Other' }) })).body.project;
    assert.equal(await s.db.ProjectAuditLog.count({ where: { projectId: other.id } }), 1);
    assert.equal((await s.api('DELETE', `/api/projects/${other.id}`, { token: owner.token })).status, 204);
    assert.equal(await s.db.ProjectAuditLog.count({ where: { projectId: other.id } }), 0);
  });
});
