'use strict';
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, validProject } = require('./helpers');
const { purgeOldRecords } = require('../src/retention');
const { accountMailer, inviteLetter } = require('../src/mail-text');
const { MEMBER_ROLES, PROJECT_RIGHTS, legacyAccess, projectAccess } = require('../src/permissions');

const missingId = '00000000-0000-4000-8000-000000000000';

describe('project roles: every role against every action', () => {
  let s;
  let people;
  let project;
  before(async () => {
    s = await startServer({ limits: { membersPerProject: 10 } });
    const make = (role, name) => s.signup(role, name);
    people = { owner: await make('user', 'Olga'), stranger: await make('user', 'Sam') };
    for (const role of MEMBER_ROLES) people[role] = await make('user', role);
    project = (await s.api('POST', '/api/projects', { token: people.owner.token, body: validProject() })).body.project;
    for (const role of MEMBER_ROLES) {
      const sent = await s.api('POST', `/api/projects/${project.id}/invitations`, { token: people.owner.token, body: { email: people[role].email, role } });
      assert.equal(sent.status, 201);
      const mine = await s.api('GET', '/api/invitations', { token: people[role].token });
      assert.equal((await s.api('POST', `/api/invitations/${mine.body.items[0].id}/accept`, { token: people[role].token })).status, 200);
    }
  });
  after(() => s.close());

  const ROLES = ['owner', 'editor', 'commenter', 'viewer', 'stranger'];
  // Expected status per role: 2xx success code, or 403 (visible but not allowed), or 404 (hidden).
  const ACTIONS = [
    ['read the project', (p) => ['GET', `/api/projects/${p}`], undefined, { owner: 200, editor: 200, commenter: 200, viewer: 200, stranger: 404 }],
    ['read the versions', (p) => ['GET', `/api/projects/${p}/versions`], undefined, { owner: 200, editor: 200, commenter: 200, viewer: 200, stranger: 404 }],
    ['read one version', (p) => ['GET', `/api/projects/${p}/versions/1`], undefined, { owner: 200, editor: 200, commenter: 200, viewer: 200, stranger: 404 }],
    [
      'change the diagram',
      (p) => ['PATCH', `/api/projects/${p}`],
      { source: 'x -> y' },
      { owner: 200, editor: 200, commenter: 403, viewer: 403, stranger: 404 },
    ],
    [
      'change the visibility',
      (p) => ['PATCH', `/api/projects/${p}`],
      { visibility: 'private' },
      { owner: 200, editor: 403, commenter: 403, viewer: 403, stranger: 404 },
    ],
    ['list the members', (p) => ['GET', `/api/projects/${p}/members`], undefined, { owner: 200, editor: 403, commenter: 403, viewer: 403, stranger: 404 }],
    [
      'list the invitations',
      (p) => ['GET', `/api/projects/${p}/invitations`],
      undefined,
      { owner: 200, editor: 403, commenter: 403, viewer: 403, stranger: 404 },
    ],
    [
      'invite',
      (p) => ['POST', `/api/projects/${p}/invitations`],
      { email: 'nobody@example.test', role: 'viewer' },
      { owner: 201, editor: 403, commenter: 403, viewer: 403, stranger: 404 },
    ],
    [
      'change a role',
      (p, who) => ['PUT', `/api/projects/${p}/members/${who.viewer.id}`],
      { role: 'viewer' },
      { owner: 200, editor: 403, commenter: 403, viewer: 403, stranger: 404 },
    ],
    [
      'revoke an invitation',
      (p) => ['DELETE', `/api/projects/${p}/invitations/${missingId}`],
      undefined,
      { owner: 404, editor: 403, commenter: 403, viewer: 403, stranger: 404 },
    ],
    [
      'remove another member',
      (p) => ['DELETE', `/api/projects/${p}/members/${missingId}`],
      undefined,
      { owner: 404, editor: 403, commenter: 403, viewer: 403, stranger: 404 },
    ],
    ['trash', (p) => ['POST', `/api/projects/${p}/trash`], undefined, { owner: 200, editor: 403, commenter: 403, viewer: 403, stranger: 404 }],
    ['restore', (p) => ['POST', `/api/projects/${p}/restore`], undefined, { owner: 200, editor: 403, commenter: 403, viewer: 403, stranger: 404 }],
    ['delete', (p) => ['DELETE', `/api/projects/${p}`], undefined, { owner: 204, editor: 403, commenter: 403, viewer: 403, stranger: 404 }],
  ];
  const names = Object.fromEntries(ROLES.map((r) => [r, r]));
  for (const [label, route, body, expected] of ACTIONS) {
    for (const role of ROLES) {
      test(`${role} tries to ${label}: ${expected[role]}`, async () => {
        // The destructive steps of the owner run on their own copy, the others on the shared project.
        const target =
          role === 'owner' && ['trash', 'restore', 'delete'].includes(label)
            ? (await s.api('POST', '/api/projects', { token: people.owner.token, body: validProject() })).body.project
            : project;
        const [method, path] = route(target.id, people);
        const res = await s.api(method, path, { token: people[role].token, body });
        assert.equal(res.status, expected[role], `${role} ${label}: ${res.text}`);
        assert.ok(names[role]);
      });
    }
  }

  test('a member sees the project in the list and the level of their role', async () => {
    for (const role of MEMBER_ROLES) {
      const list = await s.api('GET', '/api/projects?pageSize=50', { token: people[role].token });
      assert.equal(list.body.items.find((p) => p.id === project.id).access, role);
      assert.equal((await s.api('GET', `/api/projects/${project.id}`, { token: people[role].token })).body.project.access, role);
    }
    assert.equal((await s.api('GET', '/api/projects?pageSize=50', { token: people.stranger.token })).body.items.length, 0);
  });

  test('a member may leave; the member list shows roles and no emails', async () => {
    const list = await s.api('GET', `/api/projects/${project.id}/members`, { token: people.owner.token });
    assert.deepEqual(list.body.items.map((m) => m.role).sort(), [...MEMBER_ROLES].sort());
    assert.equal(list.text.includes('@'), false);
    assert.equal((await s.api('DELETE', `/api/projects/${project.id}/members/${people.viewer.id}`, { token: people.viewer.token })).status, 204);
    assert.equal((await s.api('GET', `/api/projects/${project.id}`, { token: people.viewer.token })).status, 404);
    assert.equal((await s.api('DELETE', `/api/projects/${project.id}/members/${people.viewer.id}`, { token: people.viewer.token })).status, 404);
    assert.equal((await s.api('DELETE', `/api/projects/${project.id}/members/nope`, { token: people.owner.token })).status, 404);
  });
});

describe('permission rules', () => {
  const project = (over = {}) => ({ ownerId: 'owner', visibility: 'private', ...over });
  test('the table of rights', () => {
    assert.deepEqual(Object.keys(PROJECT_RIGHTS), ['owner', ...MEMBER_ROLES]);
    assert.deepEqual(projectAccess({ id: 'owner', role: 'user' }, project(), null), { ...PROJECT_RIGHTS.owner, level: 'owner' });
    assert.deepEqual(projectAccess({ id: 'a', role: 'admin' }, project(), null), { ...PROJECT_RIGHTS.owner, level: 'admin' });
    assert.deepEqual(projectAccess({ id: 'a', role: 'user' }, project(), null), {
      read: false,
      comment: false,
      write: false,
      delete: false,
      manage: false,
      level: null,
    });
  });
  test('each member role gives exactly its rights', () => {
    for (const role of MEMBER_ROLES) assert.deepEqual(projectAccess({ id: 'a', role: 'user' }, project(), { role }), { ...PROJECT_RIGHTS[role], level: role });
  });
  test('a shared project: readers see it, a server editor writes; a member keeps exactly the role the owner gave (B-01)', () => {
    const shared = project({ visibility: 'shared' });
    assert.equal(projectAccess({ id: 'a', role: 'user' }, shared, null).level, 'viewer');
    assert.equal(projectAccess({ id: 'a', role: 'editor' }, shared, null).level, 'editor');
    assert.equal(projectAccess({ id: 'a', role: 'editor' }, shared, { role: 'viewer' }).write, false);
    assert.equal(projectAccess({ id: 'a', role: 'user' }, shared, { role: 'editor' }).write, true);
    assert.equal(projectAccess({ id: 'a', role: 'user' }, shared, { role: 'commenter' }).level, 'commenter');
  });
  test('the older access form follows the role', () => {
    assert.equal(legacyAccess('editor'), 'write');
    assert.equal(legacyAccess('viewer'), 'read');
    assert.equal(legacyAccess('commenter'), 'read');
  });
});

describe('invitations', () => {
  let s;
  let owner;
  let guest;
  let project;
  before(async () => {
    s = await startServer({ limits: { membersPerProject: 2 } });
    owner = await s.signup('user', 'Olga');
    guest = await s.signup('user', 'Guest');
    project = (await s.api('POST', '/api/projects', { token: owner.token, body: validProject({ title: 'Plan' }) })).body.project;
  });
  after(() => s.close());
  const invite = (body, who = owner, id = project.id) => s.api('POST', `/api/projects/${id}/invitations`, { token: who.token, body });
  const pending = (who) => s.api('GET', '/api/invitations', { token: who.token });

  test('an invitation sends a letter in the language of the inviter and waits for the address', async () => {
    const sent = await invite({ email: ` ${guest.email.toUpperCase()} `, role: 'commenter', language: 'en' });
    assert.equal(sent.status, 201);
    assert.equal(sent.body.invitation.email, guest.email);
    await new Promise((resolve) => setImmediate(resolve));
    const letter = s.letters.findLast((l) => l.kind === 'invite');
    assert.equal(letter.to, guest.email);
    assert.equal(letter.role, 'commenter');
    assert.equal(letter.projectTitle, 'Plan');
    assert.match(letter.link, /\/en\/app\/dashboard\.html#invitations$/);
    const list = await s.api('GET', `/api/projects/${project.id}/invitations`, { token: owner.token });
    assert.equal(list.body.items[0].email, guest.email);
    const mine = await pending(guest);
    assert.equal(mine.body.items[0].project.title, 'Plan');
    assert.equal(mine.body.items[0].invitedBy, 'Olga');
    assert.equal(mine.body.items[0].role, 'commenter');
    assert.equal((await pending(owner)).body.items.length, 0);
  });

  test('the same address twice, the owner, a bad body, and a trashed project are refused', async () => {
    assert.equal((await invite({ email: guest.email, role: 'viewer' })).body.error.code, 'already_invited');
    assert.equal((await invite({ email: owner.email, role: 'viewer' })).status, 400);
    assert.equal((await invite({ email: 'nope', role: 'viewer' })).status, 400);
    assert.equal((await invite({ email: 'a@example.test', role: 'owner' })).status, 400);
    assert.equal((await invite({ email: 'a@example.test', role: 'viewer', extra: 1 })).status, 400);
    const other = (await s.api('POST', '/api/projects', { token: owner.token, body: validProject() })).body.project;
    await s.api('POST', `/api/projects/${other.id}/trash`, { token: owner.token });
    assert.equal((await invite({ email: 'a@example.test', role: 'viewer' }, owner, other.id)).body.error.code, 'project_trashed');
  });

  test('only an invited address accepts; accepting makes a member and removes the invitation', async () => {
    const mine = (await pending(guest)).body.items[0];
    assert.equal((await s.api('POST', `/api/invitations/${mine.id}/accept`, { token: owner.token })).status, 404);
    assert.equal((await s.api('POST', `/api/invitations/nope/accept`, { token: guest.token })).status, 404);
    assert.equal((await s.api('POST', `/api/invitations/${mine.id}/decline`, { token: owner.token })).status, 404);
    const accepted = await s.api('POST', `/api/invitations/${mine.id}/accept`, { token: guest.token });
    assert.equal(accepted.status, 200);
    assert.deepEqual(accepted.body.member, { projectId: project.id, role: 'commenter' });
    assert.equal((await pending(guest)).body.items.length, 0);
    assert.equal((await s.api('POST', `/api/invitations/${mine.id}/accept`, { token: guest.token })).status, 404);
    assert.equal((await s.api('GET', `/api/projects/${project.id}`, { token: guest.token })).body.project.access, 'commenter');
    assert.equal((await invite({ email: guest.email, role: 'viewer' })).body.error.code, 'already_member');
  });

  test('the owner changes a role of a member; a role of a stranger or a bad id is 404, a bad role 400', async () => {
    const put = (userId, body) => s.api('PUT', `/api/projects/${project.id}/members/${userId}`, { token: owner.token, body });
    assert.equal((await put(guest.id, { role: 'editor' })).body.member.role, 'editor');
    assert.equal((await s.api('GET', `/api/projects/${project.id}`, { token: guest.token })).body.project.access, 'editor');
    assert.equal((await put(guest.id, { role: 'admin' })).status, 400);
    assert.equal((await put(guest.id, { access: 'read' })).status, 400);
    assert.equal((await put(missingId, { role: 'viewer' })).status, 404);
    assert.equal((await put('nope', { role: 'viewer' })).status, 404);
    assert.equal((await put(owner.id, { role: 'viewer' })).status, 400);
  });

  test('the limit of participants counts members and waiting invitations, and follows the plan of the owner', async () => {
    const p = (await s.api('POST', '/api/projects', { token: owner.token, body: validProject() })).body.project;
    assert.equal((await invite({ email: 'one@example.test', role: 'viewer' }, owner, p.id)).status, 201);
    assert.equal((await invite({ email: 'two@example.test', role: 'viewer' }, owner, p.id)).status, 201);
    const full = await invite({ email: 'three@example.test', role: 'viewer' }, owner, p.id);
    assert.equal(full.status, 409);
    assert.equal(full.body.error.code, 'members_limit');
    await s.db.User.update({ plan: 'pro', planStatus: 'active', planUntil: new Date(s.clock.now + 86400_000) }, { where: { id: owner.id } });
    assert.equal((await invite({ email: 'three@example.test', role: 'viewer' }, owner, p.id)).status, 201);
  });

  test('parallel invitations cannot pass the limit: exactly the limit is accepted', async () => {
    const p = (await s.api('POST', '/api/projects', { token: owner.token, body: validProject() })).body.project;
    const results = await Promise.all(Array.from({ length: 10 }, (_, i) => invite({ email: `par${i}@example.test`, role: 'viewer' }, owner, p.id)));
    const codes = results.map((r) => r.status);
    assert.equal(codes.filter((c) => c === 201).length, 2);
    assert.equal(codes.filter((c) => c === 409).length, 8);
    assert.equal((await s.api('GET', `/api/projects/${p.id}/invitations`, { token: owner.token })).body.items.length, 2);
  });

  test('revoking removes the invitation; a missing or foreign id is 404', async () => {
    const p = (await s.api('POST', '/api/projects', { token: owner.token, body: validProject() })).body.project;
    const sent = (await invite({ email: 'rev@example.test', role: 'viewer' }, owner, p.id)).body.invitation;
    assert.equal((await s.api('DELETE', `/api/projects/${project.id}/invitations/${sent.id}`, { token: owner.token })).status, 404);
    assert.equal((await s.api('DELETE', `/api/projects/${p.id}/invitations/nope`, { token: owner.token })).status, 404);
    assert.equal((await s.api('DELETE', `/api/projects/${p.id}/invitations/${sent.id}`, { token: owner.token })).status, 204);
    assert.equal((await s.api('GET', `/api/projects/${p.id}/invitations`, { token: owner.token })).body.items.length, 0);
  });

  test('an invitation that is declined, expired, or for a trashed project is gone', async () => {
    const p = (await s.api('POST', '/api/projects', { token: owner.token, body: validProject({ title: 'Gone' }) })).body.project;
    const late = await s.signup('user', 'Late');
    await s.db.User.update({ plan: 'pro', planStatus: 'active', planUntil: new Date(s.clock.now + 86400_000) }, { where: { id: owner.id } });
    await invite({ email: late.email, role: 'viewer' }, owner, p.id);
    const first = (await pending(late)).body.items[0];
    assert.equal((await s.api('POST', `/api/invitations/${first.id}/decline`, { token: late.token })).status, 204);
    assert.equal((await pending(late)).body.items.length, 0);
    // Expired.
    await invite({ email: late.email, role: 'viewer' }, owner, p.id);
    const second = (await pending(late)).body.items[0];
    await s.db.ProjectInvitation.update({ expiresAt: new Date(s.clock.now - 1000) }, { where: { id: second.id } });
    assert.equal((await pending(late)).body.items.length, 0);
    assert.equal((await s.api('POST', `/api/invitations/${second.id}/accept`, { token: late.token })).status, 404);
    assert.equal(await s.db.ProjectInvitation.count({ where: { id: second.id } }), 0);
    // A trashed project hides the invitation and cannot be joined.
    await s.db.User.update({ planUntil: new Date(s.clock.now + 86400_000) }, { where: { id: owner.id } });
    await invite({ email: late.email, role: 'viewer' }, owner, p.id);
    const third = (await pending(late)).body.items[0];
    await s.api('POST', `/api/projects/${p.id}/trash`, { token: owner.token });
    assert.equal((await pending(late)).body.items.length, 0);
    assert.equal((await s.api('POST', `/api/invitations/${third.id}/accept`, { token: late.token })).status, 404);
  });

  test('an expired invitation is replaced by a new one for the same address', async () => {
    const p = (await s.api('POST', '/api/projects', { token: owner.token, body: validProject() })).body.project;
    await invite({ email: 'again@example.test', role: 'viewer' }, owner, p.id);
    await s.db.ProjectInvitation.update({ expiresAt: new Date(s.clock.now - 1000) }, { where: { projectId: p.id } });
    assert.equal((await invite({ email: 'again@example.test', role: 'editor' }, owner, p.id)).status, 201);
  });

  test('the owner themself cannot accept an invitation to their own project', async () => {
    const p = (await s.api('POST', '/api/projects', { token: owner.token, body: validProject() })).body.project;
    const row = await s.db.ProjectInvitation.create({
      projectId: p.id,
      invitedById: guest.id,
      email: owner.email,
      role: 'viewer',
      expiresAt: new Date(s.clock.now + 1e6),
    });
    assert.equal((await s.api('POST', `/api/invitations/${row.id}/accept`, { token: owner.token })).body.error.code, 'already_member');
  });

  test('invitations need a confirmed email, both to send and to accept or list', async () => {
    const p = (await s.api('POST', '/api/projects', { token: owner.token, body: validProject() })).body.project;
    await s.db.User.update({ emailVerifiedAt: null }, { where: { id: owner.id } });
    const refused = await invite({ email: 'x@example.test', role: 'viewer' }, owner, p.id);
    assert.equal(refused.status, 403);
    assert.equal(refused.body.error.code, 'email_unconfirmed');
    await s.db.User.update({ emailVerifiedAt: new Date() }, { where: { id: owner.id } });
    const row = await s.db.ProjectInvitation.create({
      projectId: p.id,
      invitedById: owner.id,
      email: guest.email,
      role: 'viewer',
      expiresAt: new Date(s.clock.now + 1e6),
    });
    await s.db.User.update({ emailVerifiedAt: null }, { where: { id: guest.id } });
    assert.deepEqual((await pending(guest)).body.items, []);
    assert.equal((await s.api('POST', `/api/invitations/${row.id}/accept`, { token: guest.token })).body.error.code, 'email_unconfirmed');
    await s.db.User.update({ emailVerifiedAt: new Date() }, { where: { id: guest.id } });
  });

  test('an unexpected database failure while inviting is an internal error and leaves nothing', async () => {
    const p = (await s.api('POST', '/api/projects', { token: owner.token, body: validProject() })).body.project;
    const create = s.db.ProjectInvitation.create;
    s.db.ProjectInvitation.create = async () => Promise.reject(new Error('db down'));
    const res = await invite({ email: 'db@example.test', role: 'viewer' }, owner, p.id);
    s.db.ProjectInvitation.create = create;
    assert.equal(res.status, 500);
    assert.equal(await s.db.ProjectInvitation.count({ where: { projectId: p.id } }), 0);
  });

  test('a failing mail does not fail the invitation, it is logged', async () => {
    const lines = [];
    const t = await startServer({
      logger: { error: (m) => lines.push(m), info() {} },
      failInvitations: true,
    });
    const o = await t.signup('user', 'Olga');
    const p = (await t.api('POST', '/api/projects', { token: o.token, body: validProject() })).body.project;
    const sent = await t.api('POST', `/api/projects/${p.id}/invitations`, { token: o.token, body: { email: 'z@example.test', role: 'viewer' } });
    assert.equal(sent.status, 201);
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.ok(lines.some((l) => l.includes('Invitation letter failed for z***@example.test: down')));
    assert.ok(!lines.some((l) => l.includes('z@example.test')));
    await t.close();
  });

  test('the purge removes expired invitations only', async () => {
    const p = (await s.api('POST', '/api/projects', { token: owner.token, body: validProject() })).body.project;
    const old = await s.db.ProjectInvitation.create({
      projectId: p.id,
      invitedById: owner.id,
      email: 'old@example.test',
      role: 'viewer',
      expiresAt: new Date(s.clock.now - 1000),
    });
    const live = await s.db.ProjectInvitation.create({
      projectId: p.id,
      invitedById: owner.id,
      email: 'live@example.test',
      role: 'viewer',
      expiresAt: new Date(s.clock.now + 1e6),
    });
    await purgeOldRecords({ db: s.db, config: s.config, now: () => s.clock.now });
    assert.equal(await s.db.ProjectInvitation.count({ where: { id: old.id } }), 0);
    assert.equal(await s.db.ProjectInvitation.count({ where: { id: live.id } }), 1);
  });

  test('the sending of invitations is rate limited', async () => {
    const t = await startServer({ limits: { invitationRateMax: 1 } });
    const o = await t.signup('user', 'Olga');
    const p = (await t.api('POST', '/api/projects', { token: o.token, body: validProject() })).body.project;
    const go = (email) => t.api('POST', `/api/projects/${p.id}/invitations`, { token: o.token, body: { email, role: 'viewer' } });
    assert.equal((await go('a@example.test')).status, 201);
    assert.equal((await go('b@example.test')).status, 429);
    await t.close();
  });
});

describe('the invitation letter', () => {
  const base = { link: 'https://dslkit.app/app/dashboard.html#invitations', expiresAt: new Date(0), projectTitle: 'Plan', inviterName: 'Olga', role: 'editor' };
  test('is written in the language asked, Russian by default', () => {
    const ru = inviteLetter({ ...base, language: 'ru' });
    assert.match(ru.subject, /приглашение в проект «Plan»/);
    assert.match(ru.text, /Olga приглашает вас в проект «Plan» как редактора/);
    assert.deepEqual(inviteLetter({ ...base, language: 'xx' }), ru);
    const en = inviteLetter({ ...base, language: 'en', role: 'commenter' });
    assert.match(en.subject, /invitation to the project "Plan"/);
    assert.match(en.text, /invites you to the project "Plan" as a commenter/);
    assert.ok(en.text.includes(base.link));
  });
  test('goes out through the plain transport', async () => {
    const sent = [];
    await accountMailer({ send: async (mail) => void sent.push(mail) }).sendProjectInvitation({ ...base, to: 'a@example.test', language: 'en' });
    assert.equal(sent[0].to, 'a@example.test');
    assert.match(sent[0].subject, /DSLKit/);
  });
  test('the log mailer of a server without mail only notes it, without the link in production', async () => {
    const { createLogMailer } = require('../src/mailer');
    const lines = [];
    const logger = { info: (line) => lines.push(line) };
    await createLogMailer({ logger, production: false }).sendProjectInvitation({ ...base, to: 'a@example.test' });
    await createLogMailer({ logger, production: true }).sendProjectInvitation({ ...base, to: 'a@example.test' });
    assert.ok(lines[0].includes(base.link));
    assert.equal(lines[1].includes(base.link), false);
  });
});
