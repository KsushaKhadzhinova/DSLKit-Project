'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, strongPassword, validProject } = require('./helpers');
const { purgeOldRecords } = require('../src/retention');

const application = { name: 'Ann', notation: 'idef0', team: 1, comment: '', consent: true, language: 'en' };

test('DELETE /api/me removes the account and everything tied to it, only with the password', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const user = await s.signup();
  await s.api('POST', '/api/projects', { token: user.token, body: validProject() });
  await s.api('POST', '/api/waitlist', { body: { ...application, email: user.email } });
  const remove = (password) => s.api('DELETE', '/api/me', { token: user.token, body: { password } });
  assert.equal((await remove(strongPassword())).status, 403);
  assert.equal((await remove(user.password)).status, 204);
  for (const model of ['User', 'Project', 'ProjectVersion', 'RefreshToken', 'WaitlistRequest']) assert.equal(await s.db[model].count(), 0, model);
  assert.equal(await s.db.RequestLog.count({ where: { userId: user.id } }), 0);
  assert.equal((await s.api('GET', '/api/me', { token: user.token })).status, 401);
});

test('the last administrator stays, one of two may leave', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const admin = await s.signup('admin');
  const remove = (who) => s.api('DELETE', '/api/me', { token: who.token, body: { password: who.password } });
  assert.equal((await remove(admin)).body.error.code, 'last_admin');
  await s.signup('admin');
  assert.equal((await remove(admin)).status, 204);
});

test('applications are deleted after the retention period', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  await s.api('POST', '/api/waitlist', { body: { ...application, email: 'old@example.test' } });
  const purge = () => purgeOldRecords({ db: s.db, config: s.config, now: () => s.clock.now });
  assert.equal((await purge()).waitlist, 0);
  s.clock.advance((s.config.limits.waitlistRetentionDays + 1) * 86400_000);
  assert.equal((await purge()).waitlist, 1);
});

test('a source of the full length in Cyrillic is saved, and the number of projects is limited', async (t) => {
  const s = await startServer({ limits: { projectsPerUser: 2 } });
  t.after(() => s.close());
  const user = await s.signup();
  const create = (over) => s.api('POST', '/api/projects', { token: user.token, body: validProject(over) });
  assert.equal((await create({ source: 'я'.repeat(s.config.limits.sourceMax), clientId: 'a' })).status, 201);
  assert.equal((await create({})).status, 201);
  assert.equal((await create({})).body.error.code, 'project_limit');
  assert.equal((await create({ clientId: 'a' })).status, 200, 'a repeat of an upload is not a new project');
});

test('a shared project in the trash is gone for everybody but its owner and the admin', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const owner = await s.signup();
  const other = await s.signup();
  const admin = await s.signup('admin');
  const { project } = (await s.api('POST', '/api/projects', { token: owner.token, body: validProject({ visibility: 'shared' }) })).body;
  const path = `/api/projects/${project.id}`;
  await s.api('POST', `${path}/trash`, { token: owner.token });
  assert.equal((await s.api('GET', path, { token: other.token })).status, 404);
  assert.equal((await s.api('GET', `${path}/versions`, { token: other.token })).status, 404);
  assert.equal((await s.api('GET', '/api/projects?trashed=true', { token: other.token })).body.total, 0);
  assert.equal((await s.api('GET', '/api/projects?trashed=true', { token: admin.token })).body.total, 1);
  assert.equal((await s.api('GET', path, { token: owner.token })).status, 200);
});

test('the AI proxy learns the account from the same token as the API', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const user = await s.signup();
  const { createApp } = require('../src/app');
  const { identify } = createApp({ config: s.config, db: s.db, now: () => s.clock.now });
  assert.equal(await identify({ headers: { authorization: `Bearer ${user.token}` } }), user.id);
  assert.equal(await identify({ headers: {} }), null);
});
