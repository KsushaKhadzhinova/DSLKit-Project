'use strict';
// Contest D (sharing, reader mode, canvas comments, notices): integration tests on the real server with PostgreSQL.
// They are not matched by `npm test`; the optional workflow `contest-d-share-comments.yml` runs them.
// Tests marked DEFECT fail on the current code; the others guard behaviour that holds today.
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, validProject } = require('../../server/tests/helpers');

const DAY = 86400_000;
const wait = () => new Promise((resolve) => setTimeout(resolve, 80));

async function setup(limits = { membersPerProject: 10 }) {
  const s = await startServer({ limits });
  const owner = await s.signup('user', 'Olga');
  const project = (await s.api('POST', '/api/projects', { token: owner.token, body: validProject() })).body.project;
  const invite = (email, role) => s.api('POST', `/api/projects/${project.id}/invitations`, { token: owner.token, body: { email, role } });
  const join = async (role, name = role) => {
    const person = await s.signup('user', name);
    assert.equal((await invite(person.email, role)).status, 201);
    const mine = await s.api('GET', '/api/invitations', { token: person.token });
    const res = await s.api('POST', `/api/invitations/${mine.body.items[0].id}/accept`, { token: person.token });
    assert.equal(res.status, 200);
    return person;
  };
  return { s, owner, project, invite, join };
}

describe('sharing and revocation', () => {
  let ctx;
  before(async () => {
    ctx = await setup({ membersPerProject: 2 });
  });
  after(() => ctx.s.close());

  test('DEFECT S1: an expired invitation no longer takes a slot of the project', async () => {
    const { s, invite } = ctx;
    assert.equal((await invite('a-late@example.test', 'viewer')).status, 201);
    assert.equal((await invite('b-late@example.test', 'viewer')).status, 201);
    s.clock.advance(15 * DAY); // the invitation lives 14 days
    const third = await invite('c-late@example.test', 'viewer');
    assert.equal(third.status, 201, `expired invitations still count against the limit: ${third.status} ${third.text}`);
  });
});

describe('roles and revocation take effect at once', () => {
  let ctx;
  before(async () => {
    ctx = await setup();
  });
  after(() => ctx.s.close());
  const put = (token, body) => ctx.s.api('PATCH', `/api/projects/${ctx.project.id}`, { token, body });
  const comments = (token, body, method = 'POST', suffix = '') => ctx.s.api(method, `/api/projects/${ctx.project.id}/comments${suffix}`, { token, body });

  test('a demoted editor cannot save or comment any more', async () => {
    const who = await ctx.join('editor');
    const before = await ctx.s.api('GET', `/api/projects/${ctx.project.id}`, { token: who.token });
    const saved = await put(who.token, { source: 'x -> y', baseRev: before.body.project.rev });
    assert.equal(saved.status, 200, saved.text);
    const fresh = await ctx.s.api('GET', `/api/projects/${ctx.project.id}`, { token: who.token });
    const res = await ctx.s.api('PUT', `/api/projects/${ctx.project.id}/members/${who.id}`, { token: ctx.owner.token, body: { role: 'viewer' } });
    assert.equal(res.status, 200);
    const save = await put(who.token, { source: 'p -> q', baseRev: fresh.body.project.rev });
    assert.equal(save.status, 403, save.text);
    assert.equal((await comments(who.token, { body: 'hi' })).status, 403);
  });

  test('a removed member sees neither the project nor its comments', async () => {
    const who = await ctx.join('commenter');
    assert.equal((await comments(who.token, { body: 'mine' })).status, 201);
    assert.equal((await ctx.s.api('DELETE', `/api/projects/${ctx.project.id}/members/${who.id}`, { token: ctx.owner.token })).status, 204);
    assert.equal((await ctx.s.api('GET', `/api/projects/${ctx.project.id}`, { token: who.token })).status, 404);
    assert.equal((await comments(who.token, undefined, 'GET')).status, 404);
  });

  test('a revoked invitation cannot be accepted', async () => {
    const person = await ctx.s.signup('user', 'Late');
    const made = await ctx.invite(person.email, 'editor');
    await ctx.s.api('DELETE', `/api/projects/${ctx.project.id}/invitations/${made.body.invitation.id}`, { token: ctx.owner.token });
    const accept = await ctx.s.api('POST', `/api/invitations/${made.body.invitation.id}/accept`, { token: person.token });
    assert.equal(accept.status, 404);
  });

  test('taking a project back to private closes it to non-members, members stay', async () => {
    const member = await ctx.join('viewer');
    const stranger = await ctx.s.signup('user', 'Sam');
    await ctx.s.api('PATCH', `/api/projects/${ctx.project.id}`, { token: ctx.owner.token, body: { visibility: 'shared' } });
    assert.equal((await ctx.s.api('GET', `/api/projects/${ctx.project.id}`, { token: stranger.token })).status, 200);
    const read = await comments(stranger.token, undefined, 'GET');
    assert.equal(read.status, 200);
    assert.equal(read.body.canComment, false, 'a reader of a shared project must not be offered comments');
    assert.equal((await comments(stranger.token, { body: 'x' })).status, 403);
    await ctx.s.api('PATCH', `/api/projects/${ctx.project.id}`, { token: ctx.owner.token, body: { visibility: 'private' } });
    assert.equal((await ctx.s.api('GET', `/api/projects/${ctx.project.id}`, { token: stranger.token })).status, 404);
    assert.equal((await ctx.s.api('GET', `/api/projects/${ctx.project.id}`, { token: member.token })).status, 200);
  });

  test('an author demoted to viewer cannot edit their old comment', async () => {
    const who = await ctx.join('commenter');
    const made = await comments(who.token, { body: 'first' });
    await ctx.s.api('PUT', `/api/projects/${ctx.project.id}/members/${who.id}`, { token: ctx.owner.token, body: { role: 'viewer' } });
    const edit = await comments(who.token, { body: 'changed' }, 'PATCH', `/${made.body.comment.id}`);
    assert.equal(edit.status, 403);
  });
});

describe('canvas comments', () => {
  let ctx;
  before(async () => {
    ctx = await setup();
  });
  after(() => ctx.s.close());
  const post = (token, body) => ctx.s.api('POST', `/api/projects/${ctx.project.id}/comments`, { token, body });

  test('DEFECT C1: a NUL character in a comment is a 4xx answer, not a server error', async () => {
    const res = await post(ctx.owner.token, { body: 'a\u0000b' });
    assert.ok(res.status < 500, `status ${res.status}: ${res.text}`);
  });

  test('DEFECT C2: a comment made only of zero-width characters counts as empty', async () => {
    const res = await post(ctx.owner.token, { body: '\u200b\u200b\u200b' });
    assert.equal(res.status, 400, `stored an invisible comment: ${res.status} ${res.text}`);
  });

  test('DEFECT C3: an empty element id is refused or treated as the whole diagram', async () => {
    const res = await post(ctx.owner.token, { body: 'note', elementId: '   ' });
    if (res.status === 201) assert.equal(res.body.comment.elementId, null, 'a blank element id was stored as an element');
    else assert.equal(res.status, 400);
  });

  test('DEFECT C4: a comment cannot be deleted in a project that is in the trash (as it cannot be added or edited)', async () => {
    const made = await post(ctx.owner.token, { body: 'before trash' });
    await ctx.s.api('DELETE', `/api/projects/${ctx.project.id}`, { token: ctx.owner.token });
    const del = await ctx.s.api('DELETE', `/api/projects/${ctx.project.id}/comments/${made.body.comment.id}`, { token: ctx.owner.token });
    assert.equal(del.status, 409, `status ${del.status}`);
    await ctx.s.api('POST', `/api/projects/${ctx.project.id}/restore`, { token: ctx.owner.token });
  });
});

describe('comment notices', () => {
  let ctx;
  before(async () => {
    ctx = await setup();
  });
  after(() => ctx.s.close());
  const notices = () => ctx.s.letters.filter((l) => l.kind === 'comment');

  test('the author is not told of their own comment, the others are', async () => {
    const editor = await ctx.join('editor');
    const viewer = await ctx.join('viewer');
    const res = await ctx.s.api('POST', `/api/projects/${ctx.project.id}/comments`, { token: editor.token, body: { body: 'look here' } });
    assert.equal(res.status, 201);
    await wait();
    const to = notices()
      .map((l) => l.to)
      .sort();
    assert.deepEqual(to, [ctx.owner.email, viewer.email].sort());
  });

  test('a removed member gets no more notices', async () => {
    const gone = await ctx.join('commenter');
    await ctx.s.api('DELETE', `/api/projects/${ctx.project.id}/members/${gone.id}`, { token: ctx.owner.token });
    const before = notices().length;
    await ctx.s.api('POST', `/api/projects/${ctx.project.id}/comments`, { token: ctx.owner.token, body: { body: 'after removal' } });
    await wait();
    assert.equal(
      notices()
        .slice(before)
        .some((l) => l.to === gone.email),
      false,
    );
  });

  test('DEFECT N1 (hardening): a project title with a line break is refused, it goes into the subject of the letters', async () => {
    const res = await ctx.s.api('POST', '/api/projects', { token: ctx.owner.token, body: validProject({ title: 'A\nBcc: evil@example.test' }) });
    assert.equal(res.status, 400, `stored a title with a line break: ${res.status}`);
  });
});
