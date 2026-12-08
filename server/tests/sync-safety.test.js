'use strict';
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { UniqueConstraintError } = require('sequelize');
const { startServer, validProject } = require('./helpers');

describe('sync safety', () => {
  let s;
  let owner;
  before(async () => {
    s = await startServer();
    owner = await s.signup('user', 'Olga');
  });
  after(() => s.close());

  const create = (body) => s.api('POST', '/api/projects', { token: owner.token, body });

  test('parallel uploads of the same client id make one project and none fails', async () => {
    const body = validProject({ clientId: 'parallel-1', title: 'Once' });
    const results = await Promise.all(Array.from({ length: 6 }, () => create(body)));
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 200, 200, 200, 200, 201]);
    const ids = new Set(results.map((r) => r.body.project.id));
    assert.equal(ids.size, 1);
    assert.equal(results.filter((r) => r.body.existing === true).length, 5);
    assert.equal(await s.db.Project.count({ where: { ownerId: owner.id, clientId: 'parallel-1' } }), 1);
    assert.equal(await s.db.ProjectVersion.count({ where: { projectId: [...ids][0] } }), 1);
  });

  test('a unique violation that is not a client id duplicate is not hidden', async () => {
    const original = s.db.Project.create;
    s.db.Project.create = async () => {
      throw new UniqueConstraintError({ message: 'other' });
    };
    try {
      assert.equal((await create(validProject({ title: 'No client id' }))).status, 500);
      assert.equal((await create(validProject({ clientId: 'ghost-1' }))).status, 500);
    } finally {
      s.db.Project.create = original;
    }
  });

  test('a failed history write on create leaves no project behind', async () => {
    const original = s.db.ProjectVersion.create;
    s.db.ProjectVersion.create = async () => {
      throw new Error('history down');
    };
    try {
      const count = await s.db.Project.count();
      const res = await create(validProject({ title: 'Atomic create' }));
      assert.equal(res.status, 500);
      assert.equal(await s.db.Project.count(), count);
    } finally {
      s.db.ProjectVersion.create = original;
    }
  });

  test('a failed history write on save rolls the save back', async () => {
    const made = (await create(validProject({ title: 'Atomic save', source: 'one' }))).body.project;
    const original = s.db.ProjectVersion.create;
    s.db.ProjectVersion.create = async () => {
      throw new Error('history down');
    };
    try {
      const res = await s.api('PATCH', `/api/projects/${made.id}`, { token: owner.token, body: { source: 'two' } });
      assert.equal(res.status, 500);
    } finally {
      s.db.ProjectVersion.create = original;
    }
    const kept = (await s.api('GET', `/api/projects/${made.id}`, { token: owner.token })).body.project;
    assert.equal(kept.rev, 1);
    assert.equal(kept.source, 'one');
    assert.equal(await s.db.ProjectVersion.count({ where: { projectId: made.id } }), 1);
    const ok = await s.api('PATCH', `/api/projects/${made.id}`, { token: owner.token, body: { source: 'three' } });
    assert.equal(ok.body.project.rev, 2);
  });

  test('parallel saves of one revision: one wins, history has one entry per revision', async () => {
    const made = (await create(validProject({ title: 'Race', source: 'zero' }))).body.project;
    const saves = await Promise.all(
      ['a', 'b', 'c'].map((source) => s.api('PATCH', `/api/projects/${made.id}`, { token: owner.token, body: { source, baseRev: 1 } })),
    );
    assert.equal(saves.filter((r) => r.status === 200).length, 1);
    assert.equal(saves.filter((r) => r.status === 409).length, 2);
    const revs = (await s.db.ProjectVersion.findAll({ where: { projectId: made.id }, order: [['rev', 'ASC']] })).map((v) => v.rev);
    assert.deepEqual(revs, [1, 2]);
  });
});
