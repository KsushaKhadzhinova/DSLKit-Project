'use strict';
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { startServer, validProject } = require('./helpers');
const { purgeOldRecords } = require('../src/retention');

const DAY = 86400_000;
const missingId = '00000000-0000-4000-8000-000000000000';

describe('public read-only links', () => {
  let s;
  let owner;
  let stranger;
  let viewer;
  let project;
  const create = (body = {}, token = owner.token, id = project.id) => s.api('POST', `/api/projects/${id}/share-links`, { token, body });
  const read = (token) => s.api('POST', '/api/shared/view', { body: { token } });

  before(async () => {
    s = await startServer({ limits: { shareLinksPerProject: 3, shareViewRateMax: 1000 } });
    owner = await s.signup('user', 'Olga');
    stranger = await s.signup('user', 'Sam');
    viewer = await s.signup('user', 'Vera');
    project = (await s.api('POST', '/api/projects', { token: owner.token, body: validProject() })).body.project;
    const sent = await s.api('POST', `/api/projects/${project.id}/invitations`, { token: owner.token, body: { email: viewer.email, role: 'viewer' } });
    assert.equal(sent.status, 201);
    const mine = await s.api('GET', '/api/invitations', { token: viewer.token });
    await s.api('POST', `/api/invitations/${mine.body.items[0].id}/accept`, { token: viewer.token });
  });
  after(() => s.close());

  test('the link shows the diagram without an account and is read-only', async () => {
    const made = await create({ days: 3 });
    assert.equal(made.status, 201);
    const { token, id, expiresAt } = made.body.link;
    assert.ok(token.length >= 40);
    assert.equal(new Date(expiresAt).getTime(), s.clock.now + 3 * DAY);
    const seen = await read(token);
    assert.equal(seen.status, 200);
    assert.equal(seen.body.readOnly, true);
    assert.equal(seen.body.project.title, project.title);
    assert.equal(seen.body.project.source, project.source);
    assert.equal(seen.headers.get('cache-control'), 'no-store');
    // Nothing that identifies or lets one reach the project is in the answer.
    const text = JSON.stringify(seen.body);
    for (const secret of [project.id, owner.id, owner.email, id]) assert.ok(!text.includes(secret));
    // The token opens nothing else: it is not an access token, and the project routes stay closed.
    assert.equal((await s.api('GET', `/api/projects/${project.id}`, { token })).status, 401);
    assert.equal((await s.api('PATCH', `/api/projects/${project.id}`, { token, body: { title: 'x' } })).status, 401);
    // There is no way to write through the public route.
    assert.equal((await s.api('PATCH', '/api/shared/view', { body: { token } })).status, 404);
    assert.equal((await s.api('PUT', '/api/shared/view', { body: { token } })).status, 404);
    assert.equal((await s.api('DELETE', '/api/shared/view', { body: { token } })).status, 404);
  });

  test('only the hash of the token is stored', async () => {
    const { token } = (await create()).body.link;
    const rows = await s.db.ShareLink.findAll();
    const hash = crypto.createHash('sha256').update(token).digest('hex');
    assert.ok(rows.some((r) => r.tokenHash === hash));
    assert.ok(rows.every((r) => r.tokenHash !== token));
    const [dump] = await s.db.sequelize.query('SELECT * FROM share_links');
    assert.ok(!JSON.stringify(dump).includes(token));
    // The list never shows a token.
    const list = await s.api('GET', `/api/projects/${project.id}/share-links`, { token: owner.token });
    assert.ok(!JSON.stringify(list.body).includes(token));
    assert.ok(!Object.hasOwn(list.body.items[0], 'token'));
  });

  test('guessing does not work: unknown, malformed and foreign tokens are the same 404', async () => {
    const real = (await create()).body.link.token;
    const guesses = [
      crypto.randomBytes(32).toString('base64url'),
      real.slice(0, -1) + (real.endsWith('A') ? 'B' : 'A'),
      real.toUpperCase(),
      real.slice(1),
      `${real}x`,
      project.id,
      'a'.repeat(43),
      "' OR '1'='1",
    ];
    const answers = [];
    for (const guess of guesses) {
      const r = await read(guess);
      answers.push(JSON.stringify(r.body.error));
      assert.equal(r.status, 404, guess);
    }
    assert.equal(new Set(answers).size, 1);
    assert.equal((await read('')).status, 400);
    assert.equal((await s.api('POST', '/api/shared/view', { body: {} })).status, 400);
    assert.equal((await s.api('POST', '/api/shared/view', { body: { token: { $ne: 1 } } })).status, 400);
    assert.equal((await s.api('POST', '/api/shared/view', { body: { token: real, extra: 1 } })).status, 400);
    // The token is not accepted in the URL, so it never reaches the request log.
    assert.equal((await s.api('GET', `/api/shared/${real}`)).status, 404);
    assert.equal((await s.api('GET', `/api/shared/view?token=${real}`)).status, 404);
  });

  test('a link of one project does not open another project of the same owner', async () => {
    const other = (await s.api('POST', '/api/projects', { token: owner.token, body: validProject({ title: 'Secret other' }) })).body.project;
    const { token } = (await create()).body.link;
    const seen = await read(token);
    assert.notEqual(seen.body.project.title, other.title);
  });

  test('only who manages the project creates, lists and revokes links', async () => {
    const { id } = (await create()).body.link;
    const url = `/api/projects/${project.id}/share-links`;
    assert.equal((await s.api('POST', url, { body: {} })).status, 401);
    assert.equal((await s.api('GET', url)).status, 401);
    assert.equal((await create({}, stranger.token)).status, 404);
    assert.equal((await s.api('GET', url, { token: stranger.token })).status, 404);
    assert.equal((await s.api('DELETE', `${url}/${id}`, { token: stranger.token })).status, 404);
    assert.equal((await create({}, viewer.token)).status, 403);
    assert.equal((await s.api('GET', url, { token: viewer.token })).status, 403);
    assert.equal((await s.api('DELETE', `${url}/${id}`, { token: viewer.token })).status, 403);
    // A link id of another project cannot be revoked through one's own project.
    const mine = (await s.api('POST', '/api/projects', { token: stranger.token, body: validProject() })).body.project;
    assert.equal((await s.api('DELETE', `/api/projects/${mine.id}/share-links/${id}`, { token: stranger.token })).status, 404);
    assert.equal((await s.api('GET', url, { token: owner.token })).status, 200);
  });

  test('revoking works at once; bad ids are 404', async () => {
    const { token, id } = (await create()).body.link;
    assert.equal((await read(token)).status, 200);
    const url = `/api/projects/${project.id}/share-links`;
    assert.equal((await s.api('DELETE', `${url}/${id}`, { token: owner.token })).status, 204);
    assert.equal((await read(token)).status, 404);
    assert.equal((await s.api('DELETE', `${url}/${id}`, { token: owner.token })).status, 404);
    assert.equal((await s.api('DELETE', `${url}/not-an-id`, { token: owner.token })).status, 404);
    assert.equal((await s.api('DELETE', `${url}/${missingId}`, { token: owner.token })).status, 404);
  });

  test('a link expires on time and retention removes it', async () => {
    const { token } = (await create({ days: 1 })).body.link;
    assert.equal((await read(token)).status, 200);
    s.clock.advance(DAY - 1);
    assert.equal((await read(token)).status, 200);
    s.clock.advance(1);
    assert.equal((await read(token)).status, 404);
    const listed = await s.api('GET', `/api/projects/${project.id}/share-links`, { token: owner.token });
    assert.ok(listed.body.items.every((l) => new Date(l.expiresAt).getTime() > s.clock.now));
    const before = await s.db.ShareLink.count();
    await purgeOldRecords({ db: s.db, config: s.config, now: () => s.clock.now });
    assert.ok((await s.db.ShareLink.count()) < before);
  });

  test('lifetime and count are limited', async () => {
    for (const days of [0, 91, -1, 1.5, '3']) assert.equal((await create({ days })).status, 400, String(days));
    assert.equal((await create({ unknown: 1 })).status, 400);
    assert.equal((await create({ days: 90 })).status, 201);
    const p = (await s.api('POST', '/api/projects', { token: owner.token, body: validProject() })).body.project;
    for (let i = 0; i < 3; i += 1) assert.equal((await create({}, owner.token, p.id)).status, 201);
    const over = await create({}, owner.token, p.id);
    assert.equal(over.status, 409);
    assert.equal(over.body.error.code, 'share_limit');
    // Expired links do not count against the limit.
    s.clock.advance(8 * DAY);
    assert.equal((await create({}, owner.token, p.id)).status, 201);
  });

  test('a trashed project is not readable through its link, and comes back when restored', async () => {
    const p = (await s.api('POST', '/api/projects', { token: owner.token, body: validProject() })).body.project;
    const { token } = (await create({}, owner.token, p.id)).body.link;
    assert.equal((await read(token)).status, 200);
    assert.equal((await s.api('POST', `/api/projects/${p.id}/trash`, { token: owner.token })).status, 200);
    assert.equal((await read(token)).status, 404);
    assert.equal((await create({}, owner.token, p.id)).status, 409);
    assert.equal((await s.api('POST', `/api/projects/${p.id}/restore`, { token: owner.token })).status, 200);
    assert.equal((await read(token)).status, 200);
  });

  test('the reader sees the current text, and a deleted project takes its links along', async () => {
    const p = (await s.api('POST', '/api/projects', { token: owner.token, body: validProject() })).body.project;
    const { token } = (await create({}, owner.token, p.id)).body.link;
    const changed = await s.api('PATCH', `/api/projects/${p.id}`, { token: owner.token, body: { title: 'Changed title', baseRev: p.rev } });
    assert.equal(changed.status, 200);
    assert.equal((await read(token)).body.project.title, 'Changed title');
    await s.db.Project.destroy({ where: { id: p.id } });
    assert.equal((await read(token)).status, 404);
    assert.equal(await s.db.ShareLink.count({ where: { projectId: p.id } }), 0);
  });

  test('an unconfirmed email cannot create a link', async () => {
    await s.db.User.update({ emailVerifiedAt: null }, { where: { id: owner.id } });
    const refused = await create();
    assert.equal(refused.status, 403);
    assert.equal(refused.body.error.code, 'email_unconfirmed');
    await s.db.User.update({ emailVerifiedAt: new Date() }, { where: { id: owner.id } });
  });
});

describe('public link rate limit', () => {
  test('the reader is rate limited per client address', async () => {
    const s = await startServer({ limits: { shareViewRateMax: 3 } });
    try {
      const codes = [];
      for (let i = 0; i < 5; i += 1)
        codes.push((await s.api('POST', '/api/shared/view', { body: { token: crypto.randomBytes(32).toString('base64url') } })).status);
      assert.deepEqual(codes, [404, 404, 404, 429, 429]);
    } finally {
      await s.close();
    }
  });
});
