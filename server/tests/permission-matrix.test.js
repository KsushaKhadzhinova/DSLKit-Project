'use strict';
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, validProject } = require('./helpers');

const missingId = '00000000-0000-4000-8000-000000000000';

// Roles x actions x routes for one project, in both visibilities.
// Comments have no server route yet (the right lives in PROJECT_RIGHTS and is mirrored in ROLES.md), sharing is the change of visibility,
// the audit is the request log of the administrator. The expected codes are written out by hand, not derived from src/permissions.js.
const FULL = {
  read: 200,
  versions: 200,
  version: 200,
  write: 200,
  share: 200,
  members: 200,
  invitations: 200,
  invite: 201,
  role: 200,
  revoke: 404,
  remove: 404,
};
const none = (code) => Object.fromEntries(Object.keys(FULL).map((k) => [k, code]));
const forbiddenRest = { write: 403, share: 403, members: 403, invitations: 403, invite: 403, role: 403, revoke: 403, remove: 403 };
const reader = { read: 200, versions: 200, version: 200, ...forbiddenRest };
const DESTRUCTIVE = { trash: 200, restore: 200, delete: 204 };
const noDestruction = (code) => ({ trash: code, restore: code, delete: code });

const EXPECT = {
  private: {
    guest: { ...none(401), ...noDestruction(401) },
    stranger: { ...none(404), ...noDestruction(404) },
    accountEditor: { ...none(404), ...noDestruction(404) },
    viewer: { ...reader, ...noDestruction(403) },
    commenter: { ...reader, ...noDestruction(403) },
    editor: { ...reader, write: 200, ...noDestruction(403) },
    owner: { ...FULL, ...DESTRUCTIVE },
    admin: { ...FULL, ...DESTRUCTIVE },
  },
  shared: {
    guest: { ...none(401), ...noDestruction(401) },
    stranger: { ...reader, ...noDestruction(403) },
    accountEditor: { ...reader, write: 200, ...noDestruction(403) },
    viewer: { ...reader, ...noDestruction(403) },
    commenter: { ...reader, ...noDestruction(403) },
    // A member keeps the role the owner gave: the account role does not raise it.
    editor: { ...reader, write: 200, ...noDestruction(403) },
    owner: { ...FULL, ...DESTRUCTIVE },
    admin: { ...FULL, ...DESTRUCTIVE },
  },
};

const ROUTES = {
  read: (p) => ['GET', `/api/projects/${p.id}`],
  versions: (p) => ['GET', `/api/projects/${p.id}/versions`],
  version: (p) => ['GET', `/api/projects/${p.id}/versions/1`],
  write: (p) => ['PATCH', `/api/projects/${p.id}`, { source: 'x -> y' }],
  share: (p) => ['PATCH', `/api/projects/${p.id}`, { visibility: p.visibility }],
  members: (p) => ['GET', `/api/projects/${p.id}/members`],
  invitations: (p) => ['GET', `/api/projects/${p.id}/invitations`],
  invite: (p, ctx) => ['POST', `/api/projects/${p.id}/invitations`, { email: ctx.nextEmail(), role: 'viewer' }],
  role: (p, ctx) => ['PUT', `/api/projects/${p.id}/members/${ctx.people.viewer.id}`, { role: 'viewer' }],
  revoke: (p) => ['DELETE', `/api/projects/${p.id}/invitations/${missingId}`],
  remove: (p) => ['DELETE', `/api/projects/${p.id}/members/${missingId}`],
  trash: (p) => ['POST', `/api/projects/${p.id}/trash`],
  restore: (p) => ['POST', `/api/projects/${p.id}/restore`],
  delete: (p) => ['DELETE', `/api/projects/${p.id}`],
};

describe('permission matrix: role x action x route', () => {
  let s;
  const ctx = { people: {}, projects: {}, nextEmail: () => '' };
  before(async () => {
    s = await startServer({ limits: { membersPerProject: 10 } });
    let n = 0;
    ctx.nextEmail = () => `nobody${++n}@example.test`;
    const p = ctx.people;
    p.owner = await s.signup('user', 'Olga');
    p.stranger = await s.signup('user', 'Sam');
    p.accountEditor = await s.signup('editor', 'Eva');
    p.admin = await s.signup('admin', 'Root');
    for (const role of ['editor', 'commenter', 'viewer']) p[role] = await s.signup('user', role);
    p.guest = { token: undefined };
    for (const visibility of ['private', 'shared']) {
      const project = (await s.api('POST', '/api/projects', { token: p.owner.token, body: validProject({ visibility }) })).body.project;
      ctx.projects[visibility] = project;
      for (const role of ['editor', 'commenter', 'viewer']) {
        const sent = await s.api('POST', `/api/projects/${project.id}/invitations`, { token: p.owner.token, body: { email: p[role].email, role } });
        assert.equal(sent.status, 201);
        const mine = await s.api('GET', '/api/invitations', { token: p[role].token });
        const invitation = mine.body.items.find((i) => i.project.id === project.id);
        assert.equal((await s.api('POST', `/api/invitations/${invitation.id}/accept`, { token: p[role].token })).status, 200);
      }
    }
  });
  after(() => s.close());

  // Reads first, then the changes that leave the project as it was, then the destructive steps on a copy.
  const ORDER = ['read', 'versions', 'version', 'write', 'share', 'members', 'invitations', 'invite', 'role', 'revoke', 'remove', 'trash', 'restore', 'delete'];
  for (const visibility of ['private', 'shared']) {
    for (const action of ORDER) {
      for (const [who, table] of Object.entries(EXPECT[visibility])) {
        const want = table[action];
        test(`${visibility}: ${who} -> ${action}: ${want}`, async () => {
          let project = ctx.projects[visibility];
          if (want === DESTRUCTIVE[action] && ['trash', 'restore', 'delete'].includes(action)) {
            project = (await s.api('POST', '/api/projects', { token: ctx.people.owner.token, body: validProject({ visibility }) })).body.project;
          }
          const [method, path, body] = ROUTES[action](project, ctx);
          const res = await s.api(method, path, { token: ctx.people[who].token, body });
          assert.equal(res.status, want, res.text);
        });
      }
    }
  }

  describe('account-level actions', () => {
    const ACCOUNT = [
      ['users.list', 'GET', '/api/users'],
      ['log.read (audit)', 'GET', '/api/logs'],
      ['waitlist.read', 'GET', '/api/waitlist'],
    ];
    for (const [label, method, path] of ACCOUNT) {
      const want = { guest: 401, stranger: 403, accountEditor: 403, owner: 403, admin: 200 };
      for (const [who, code] of Object.entries(want)) {
        test(`${label}: ${who} -> ${code}`, async () => {
          const res = await s.api(method, path, { token: ctx.people[who].token });
          assert.equal(res.status, code, res.text);
        });
      }
    }
    test('the project list shows a private project only to its people and the shared one to every account', async () => {
      const ids = async (who) => (await s.api('GET', '/api/projects?pageSize=100', { token: ctx.people[who].token })).body.items.map((i) => i.id);
      const { private: priv, shared } = ctx.projects;
      assert.equal((await s.api('GET', '/api/projects')).status, 401);
      const strangerIds = await ids('stranger');
      assert.equal(strangerIds.includes(priv.id), false);
      assert.equal(strangerIds.includes(shared.id), true);
      assert.equal((await ids('viewer')).includes(priv.id), true);
      assert.equal((await ids('owner')).includes(priv.id), true);
    });
  });
});
