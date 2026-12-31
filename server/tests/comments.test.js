'use strict';
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, validProject } = require('./helpers');
const { MEMBER_ROLES } = require('../src/permissions');
const { commentLetter } = require('../src/mail-text');
const { createLogMailer } = require('../src/mailer');

const missingId = '00000000-0000-4000-8000-000000000000';
const wait = () => new Promise((resolve) => setTimeout(resolve, 50));

describe('comments on the canvas', () => {
  let s;
  let people;
  let project;
  const url = (suffix = '') => `/api/projects/${project.id}/comments${suffix}`;
  const post = (who, body) => s.api('POST', url(), { token: people[who].token, body });

  before(async () => {
    s = await startServer({ limits: { membersPerProject: 10, commentsPerProject: 12 } });
    people = { owner: await s.signup('user', 'Olga'), stranger: await s.signup('user', 'Sam') };
    for (const role of MEMBER_ROLES) people[role] = await s.signup('user', role);
    project = (await s.api('POST', '/api/projects', { token: people.owner.token, body: validProject() })).body.project;
    for (const role of MEMBER_ROLES) {
      await s.api('POST', `/api/projects/${project.id}/invitations`, { token: people.owner.token, body: { email: people[role].email, role } });
      const mine = await s.api('GET', '/api/invitations', { token: people[role].token });
      await s.api('POST', `/api/invitations/${mine.body.items[0].id}/accept`, { token: people[role].token });
    }
  });
  after(() => s.close());

  test('owner, editor and commenter write; viewer is refused; a stranger sees nothing', async () => {
    for (const who of ['owner', 'editor', 'commenter']) {
      const res = await post(who, { body: `from ${who}`, elementId: 'node-1' });
      assert.equal(res.status, 201, res.text);
      assert.equal(res.body.comment.author.displayName, who === 'owner' ? 'Olga' : who);
      assert.equal(res.body.comment.elementId, 'node-1');
      assert.equal(res.body.comment.resolved, false);
    }
    assert.equal((await post('viewer', { body: 'hi' })).status, 403);
    assert.equal((await post('stranger', { body: 'hi' })).status, 404);
    assert.equal((await s.api('GET', url(), { token: people.stranger.token })).status, 404);
  });

  test('everyone with access reads the list, oldest first', async () => {
    const res = await s.api('GET', url(), { token: people.viewer.token });
    assert.equal(res.status, 200);
    assert.deepEqual([res.body.canComment, res.body.canManage], [false, false]);
    assert.deepEqual(
      [(await s.api('GET', url(), { token: people.owner.token })).body.canComment, (await s.api('GET', url(), { token: people.owner.token })).body.canManage],
      [true, true],
    );
    assert.deepEqual(
      res.body.items.slice(0, 3).map((c) => c.body),
      ['from owner', 'from editor', 'from commenter'],
    );
  });

  test('a letter goes to the owner and the members, not to the author', async () => {
    s.letters.length = 0;
    const res = await post('commenter', { body: 'x'.repeat(250), language: 'en' });
    assert.equal(res.status, 201);
    await wait();
    const sent = s.letters.filter((l) => l.kind === 'comment');
    assert.deepEqual(sent.map((l) => l.to).sort(), [people.owner.email, people.editor.email, people.viewer.email].sort());
    assert.equal(sent[0].authorName, 'commenter');
    assert.ok(sent[0].excerpt.endsWith('…') && sent[0].excerpt.length === 201);
    assert.equal(sent[0].language, 'en');
  });

  test('replies form a thread, and resolving belongs to the first comment', async () => {
    const root = (await post('editor', { body: 'root', elementId: 'edge-2' })).body.comment;
    const reply = await post('commenter', { body: 'reply', parentId: root.id });
    assert.equal(reply.status, 201);
    assert.equal(reply.body.comment.parentId, root.id);
    assert.equal(reply.body.comment.elementId, null);
    const nested = await post('editor', { body: 'nested', parentId: reply.body.comment.id });
    assert.equal(nested.status, 400);
    const withElement = await post('editor', { body: 'x', parentId: root.id, elementId: 'n' });
    assert.equal(withElement.status, 400);
    assert.equal((await post('editor', { body: 'x', parentId: missingId })).status, 400);
    assert.equal((await post('editor', { body: 'x', parentId: 'nope' })).status, 400);
    const patch = (who, id, body) => s.api('PATCH', url(`/${id}`), { token: people[who].token, body });
    assert.equal((await patch('commenter', reply.body.comment.id, { resolved: true })).status, 400);
    const done = await patch('commenter', root.id, { resolved: true });
    assert.equal(done.status, 200);
    assert.equal(done.body.comment.resolved, true);
    assert.ok(done.body.comment.resolvedAt);
    assert.equal((await patch('viewer', root.id, { resolved: false })).status, 403);
    const again = await patch('owner', root.id, { resolved: false });
    assert.equal(again.body.comment.resolved, false);
    assert.equal(again.body.comment.resolvedAt, null);
  });

  test('only the author edits the text', async () => {
    const mine = (await post('commenter', { body: 'old' })).body.comment;
    const patch = (who, body) => s.api('PATCH', url(`/${mine.id}`), { token: people[who].token, body });
    assert.equal((await patch('owner', { body: 'new' })).status, 403);
    const res = await patch('commenter', { body: ' new ' });
    assert.equal(res.status, 200);
    assert.equal(res.body.comment.body, 'new');
    assert.equal((await patch('commenter', {})).status, 400);
    assert.equal((await patch('commenter', { resolved: 'yes' })).status, 400);
    assert.equal((await s.api('PATCH', url(`/${missingId}`), { token: people.owner.token, body: { resolved: true } })).status, 404);
    assert.equal((await s.api('PATCH', url('/bad'), { token: people.owner.token, body: { resolved: true } })).status, 404);
  });

  test('validation of a new comment', async () => {
    for (const body of [
      {},
      { body: '   ' },
      { body: 'x'.repeat(2001) },
      { body: 'a', extra: 1 },
      { body: 'a', elementId: '' },
      { body: 'a', language: 'de' },
    ]) {
      assert.equal((await post('owner', body)).status, 400, JSON.stringify(body).slice(0, 40));
    }
  });

  test('delete: author, owner; not another member; replies go with the first comment', async () => {
    const root = (await post('editor', { body: 'to delete' })).body.comment;
    await post('commenter', { body: 'reply', parentId: root.id });
    const del = (who, id) => s.api('DELETE', url(`/${id}`), { token: people[who].token });
    assert.equal((await del('commenter', root.id)).status, 403);
    assert.equal((await del('viewer', root.id)).status, 403);
    assert.equal((await del('editor', root.id)).status, 204);
    assert.equal(await s.db.ProjectComment.count({ where: { parentId: root.id } }), 0);
    assert.equal((await del('editor', root.id)).status, 404);
    const other = (await post('commenter', { body: 'mine' })).body.comment;
    assert.equal((await del('owner', other.id)).status, 204);
  });

  test('the limit of comments of a project', async () => {
    let last;
    for (let i = 0; i < 12; i += 1) last = await post('owner', { body: `c${i}` });
    assert.equal(last.status, 409);
    assert.equal(last.body.error.code, 'comments_limit');
  });

  test('a trashed project takes no comments', async () => {
    const mine = (await s.api('POST', '/api/projects', { token: people.owner.token, body: validProject() })).body.project;
    const first = await s.api('POST', `/api/projects/${mine.id}/comments`, { token: people.owner.token, body: { body: 'a' } });
    await s.api('POST', `/api/projects/${mine.id}/trash`, { token: people.owner.token });
    const res = await s.api('POST', `/api/projects/${mine.id}/comments`, { token: people.owner.token, body: { body: 'b' } });
    assert.equal(res.status, 409);
    const edit = await s.api('PATCH', `/api/projects/${mine.id}/comments/${first.body.comment.id}`, { token: people.owner.token, body: { resolved: true } });
    assert.equal(edit.status, 409);
  });

  test('an admin has the rights of the owner', async () => {
    const admin = await s.signup('admin', 'Root');
    const res = await s.api('POST', url(), { token: admin.token, body: { body: 'admin' } });
    assert.equal(res.status, 409, 'the limit of the project was reached by the earlier test');
    const own = await s.api('GET', url(), { token: admin.token });
    assert.equal(own.status, 200);
  });
});

test('a failed letter is logged and the comment stays', async () => {
  const errors = [];
  const s = await startServer({ logger: { error: (m) => errors.push(m), info() {} } });
  try {
    const owner = await s.signup('user', 'Olga');
    const other = await s.signup('user', 'Ann');
    const project = (await s.api('POST', '/api/projects', { token: owner.token, body: validProject() })).body.project;
    await s.api('POST', `/api/projects/${project.id}/invitations`, { token: owner.token, body: { email: other.email, role: 'commenter' } });
    const inv = await s.api('GET', '/api/invitations', { token: other.token });
    await s.api('POST', `/api/invitations/${inv.body.items[0].id}/accept`, { token: other.token });
    // Break the letter: the helper mailer is replaced through the database lookup failing is not needed, a missing recipient list is enough.
    const original = s.db.ProjectMember.findAll;
    // The project lookup reads members with findOne; only the list of recipients (with the account included) fails.
    s.db.ProjectMember.findAll = async (options) => (options?.include ? Promise.reject(new Error('db down')) : original.call(s.db.ProjectMember, options));
    const res = await s.api('POST', `/api/projects/${project.id}/comments`, { token: owner.token, body: { body: 'hello' } });
    s.db.ProjectMember.findAll = original;
    assert.equal(res.status, 201);
    await wait();
    assert.ok(errors.some((e) => /Comment letter failed: db down/.test(e)));
  } finally {
    await s.close();
  }
});

test('the letter text and the log mailer', async () => {
  const mail = { link: 'http://x', projectTitle: 'P', authorName: 'A', excerpt: 'e' };
  assert.match(commentLetter({ ...mail, language: 'ru' }).subject, /комментарий/);
  assert.match(commentLetter({ ...mail, language: 'en' }).text, /commented/);
  assert.match(commentLetter({ ...mail, language: 'xx' }).subject, /комментарий/);
  const lines = [];
  await createLogMailer({ logger: { info: (m) => lines.push(m) }, production: false }).sendCommentNotice({ to: 'a@example.test', projectTitle: 'P' });
  assert.match(lines[0], /comment in "P"/);
});
