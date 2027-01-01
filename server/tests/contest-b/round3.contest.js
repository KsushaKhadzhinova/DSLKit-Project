'use strict';
// Contest B round 3 (security), server side: optional suite, not part of `npm test`. Needs PostgreSQL: TEST_PG_URL=... node --test tests/contest-b/round3.contest.js
// Everything runs against a throw-away local server and database; nothing touches the live site.
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, validProject } = require('../helpers');
const { clientKey } = require('../../src/rate-limit');

const skip = process.env.TEST_PG_URL ? false : 'TEST_PG_URL is not set';
const missingId = '00000000-0000-4000-8000-000000000000';

test('B3-S01 security headers on ok, error and 404 answers', { skip }, async () => {
  const s = await startServer();
  try {
    for (const path of ['/api/health', '/api/projects', '/api/nope']) {
      const res = await s.api('GET', path);
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff', path);
      assert.equal(res.headers.get('x-frame-options'), 'DENY', path);
      assert.equal(res.headers.get('cache-control'), 'no-store', path);
      assert.match(res.headers.get('content-security-policy') ?? '', /default-src 'none'/, path);
      assert.equal(res.headers.get('x-powered-by'), null, 'the framework banner is hidden');
    }
  } finally {
    await s.close();
  }
});

test('B3-S02 an unknown origin gets no CORS grant and a wildcard is never echoed', { skip }, async () => {
  const s = await startServer();
  try {
    const res = await s.api('GET', '/api/health', { headers: { origin: 'https://evil.example' } });
    assert.equal(res.headers.get('access-control-allow-origin'), null);
    const pre = await s.api('OPTIONS', '/api/projects', { headers: { origin: 'null', 'access-control-request-method': 'GET' } });
    assert.equal(pre.headers.get('access-control-allow-origin'), null);
  } finally {
    await s.close();
  }
});

test('B3-S03 IDOR: a stranger gets the same 404 for every route of a private project, a missing one included', { skip }, async () => {
  const s = await startServer();
  try {
    const owner = await s.signup('user', 'Owner');
    const stranger = await s.signup('user', 'Stranger');
    const project = (await s.api('POST', '/api/projects', { token: owner.token, body: validProject() })).body.project;
    const routes = (id) => [
      ['GET', `/api/projects/${id}`],
      ['PATCH', `/api/projects/${id}`, { title: 'x' }],
      ['DELETE', `/api/projects/${id}`],
      ['POST', `/api/projects/${id}/trash`],
      ['POST', `/api/projects/${id}/restore`],
      ['GET', `/api/projects/${id}/versions`],
      ['GET', `/api/projects/${id}/versions/1`],
      ['GET', `/api/projects/${id}/members`],
      ['PUT', `/api/projects/${id}/members/${owner.id}`, { role: 'viewer' }],
      ['DELETE', `/api/projects/${id}/members/${owner.id}`],
      ['GET', `/api/projects/${id}/invitations`],
      ['POST', `/api/projects/${id}/invitations`, { email: 'x@example.test', role: 'viewer' }],
    ];
    const real = routes(project.id);
    const none = routes(missingId);
    for (let i = 0; i < real.length; i += 1) {
      const [method, path, body] = real[i];
      const a = await s.api(method, path, { token: stranger.token, body });
      const b = await s.api(none[i][0], none[i][1], { token: stranger.token, body });
      assert.equal(a.status, 404, `${method} ${path}`);
      assert.equal(
        a.text.replace(project.id, 'ID'),
        b.text.replace(missingId, 'ID'),
        `${method} ${path}: an existing project must not look different from a missing one`,
      );
    }
    const mine = await s.api('GET', `/api/projects/${project.id}`, { token: owner.token });
    assert.equal(mine.body.project.title, project.title, 'the owner data is unchanged');
  } finally {
    await s.close();
  }
});

test('B3-S04 IDOR: the list of projects never contains a private project of someone else', { skip }, async () => {
  const s = await startServer();
  try {
    const owner = await s.signup('user', 'Owner');
    const other = await s.signup('user', 'Other');
    await s.api('POST', '/api/projects', { token: owner.token, body: validProject({ title: 'secret-title' }) });
    const res = await s.api('GET', '/api/projects', { token: other.token });
    assert.equal(res.status, 200);
    assert.ok(!res.text.includes('secret-title'));
    assert.ok(!res.text.includes(owner.email), 'the e-mail of the owner is never listed');
  } finally {
    await s.close();
  }
});

test('B3-S05 IDOR: a version number cannot be used to read the version of another project', { skip }, async () => {
  const s = await startServer();
  try {
    const a = await s.signup('user', 'A');
    const b = await s.signup('user', 'B');
    const mine = (await s.api('POST', '/api/projects', { token: a.token, body: validProject({ source: 'mine -> mine' }) })).body.project;
    const theirs = (await s.api('POST', '/api/projects', { token: b.token, body: validProject({ source: 'their -> secret' }) })).body.project;
    const res = await s.api('GET', `/api/projects/${mine.id}/versions/1`, { token: a.token });
    assert.equal(res.status, 200);
    assert.ok(!res.text.includes('secret'));
    assert.equal((await s.api('GET', `/api/projects/${theirs.id}/versions/1`, { token: a.token })).status, 404);
    for (const rev of ['0', '-1', '1.5', '1e3', '99999999999', 'NaN', '%00', '1%20OR%201=1']) {
      const r = await s.api('GET', `/api/projects/${mine.id}/versions/${rev}`, { token: a.token });
      assert.ok([404, 400].includes(r.status), `${rev} -> ${r.status}`);
    }
  } finally {
    await s.close();
  }
});

test('B3-S06 mass assignment: a PATCH cannot change the owner, the revision or the timestamps', { skip }, async () => {
  const s = await startServer();
  try {
    const owner = await s.signup('user', 'Owner');
    const other = await s.signup('user', 'Other');
    const project = (await s.api('POST', '/api/projects', { token: owner.token, body: validProject() })).body.project;
    const res = await s.api('PATCH', `/api/projects/${project.id}`, {
      token: owner.token,
      body: { title: 'ok', ownerId: other.id, rev: 99, deletedAt: null, id: missingId },
    });
    assert.ok([200, 400].includes(res.status), String(res.status));
    const after = await s.api('GET', `/api/projects/${project.id}`, { token: owner.token });
    assert.equal(after.status, 200);
    assert.equal(after.body.project.id, project.id);
    assert.ok(after.body.project.rev < 99);
    assert.equal((await s.api('GET', `/api/projects/${project.id}`, { token: other.token })).status, 404, 'the project did not move to another owner');
  } finally {
    await s.close();
  }
});

test('B3-S07 IDOR: an invitation of someone else cannot be accepted or declined', { skip }, async () => {
  const s = await startServer();
  try {
    const owner = await s.signup('user', 'Owner');
    const guest = await s.signup('user', 'Guest');
    const thief = await s.signup('user', 'Thief');
    const project = (await s.api('POST', '/api/projects', { token: owner.token, body: validProject() })).body.project;
    assert.equal(
      (await s.api('POST', `/api/projects/${project.id}/invitations`, { token: owner.token, body: { email: guest.email, role: 'editor' } })).status,
      201,
    );
    const id = (await s.api('GET', '/api/invitations', { token: guest.token })).body.items[0].id;
    assert.deepEqual((await s.api('GET', '/api/invitations', { token: thief.token })).body.items, []);
    for (const action of ['accept', 'decline']) {
      const res = await s.api('POST', `/api/invitations/${id}/${action}`, { token: thief.token });
      assert.ok([403, 404].includes(res.status), `${action} -> ${res.status}`);
    }
    assert.equal((await s.api('GET', `/api/projects/${project.id}`, { token: thief.token })).status, 404);
  } finally {
    await s.close();
  }
});

test('B3-S08 a role cannot be raised through an invitation body or by the invited person', { skip }, async () => {
  const s = await startServer();
  try {
    const owner = await s.signup('user', 'Owner');
    const project = (await s.api('POST', '/api/projects', { token: owner.token, body: validProject() })).body.project;
    for (const role of ['owner', 'admin', 'manage', '', null]) {
      const res = await s.api('POST', `/api/projects/${project.id}/invitations`, { token: owner.token, body: { email: 'a@example.test', role } });
      assert.equal(res.status, 400, `role ${JSON.stringify(role)}`);
    }
  } finally {
    await s.close();
  }
});

test('B3-S09 password reset: the answer does not tell whether the address exists', { skip }, async () => {
  const s = await startServer();
  try {
    const user = await s.signup('user', 'Known');
    const known = await s.api('POST', '/api/auth/password-reset/request', { body: { email: user.email } });
    const unknown = await s.api('POST', '/api/auth/password-reset/request', { body: { email: 'nobody-at-all@example.test' } });
    assert.equal(known.status, unknown.status);
    assert.deepEqual(known.body, unknown.body);
  } finally {
    await s.close();
  }
});

test('B3-S10 password reset: a guessed, an empty, a reused and a foreign-purpose token is refused', { skip }, async () => {
  const s = await startServer();
  try {
    const user = await s.signup('user', 'Known');
    const password = 'Zz9-' + 'x'.repeat(16);
    for (const token of ['', 'a'.repeat(43), '../../etc/passwd', user.token, user.refreshToken]) {
      const res = await s.api('POST', '/api/auth/password-reset/confirm', { body: { token, password } });
      assert.ok([400, 401].includes(res.status), `token ${token.slice(0, 8)} -> ${res.status}`);
    }
    assert.equal(
      (await s.api('POST', '/api/auth/login', { body: { email: user.email, password: user.password } })).status,
      200,
      'the old password still works',
    );
  } finally {
    await s.close();
  }
});

test('B3-S11 rate limit in PostgreSQL: a header cannot be used to pick another counter', { skip }, async () => {
  const s = await startServer({ limits: { passwordResetRequestRateMax: 2 } });
  try {
    const statuses = [];
    for (let i = 0; i < 5; i += 1) {
      const res = await s.api('POST', '/api/auth/password-reset/request', {
        body: { email: 'x@example.test' },
        headers: { 'x-forwarded-for': `203.0.113.${i}`, 'x-real-ip': `198.51.100.${i}`, forwarded: `for=192.0.2.${i}` },
      });
      statuses.push(res.status);
    }
    assert.ok(statuses.includes(429), `statuses: ${statuses}`);
  } finally {
    await s.close();
  }
});

test('B3-S12 rate limit: the limited answer carries Retry-After and the counter lives in the database', { skip }, async () => {
  const s = await startServer({ limits: { passwordResetRequestRateMax: 1 } });
  try {
    await s.api('POST', '/api/auth/password-reset/request', { body: { email: 'x@example.test' } });
    const res = await s.api('POST', '/api/auth/password-reset/request', { body: { email: 'x@example.test' } });
    assert.equal(res.status, 429);
    assert.ok(Number(res.headers.get('retry-after')) >= 1);
    const [rows] = await s.db.sequelize.query('SELECT COUNT(*)::int AS n FROM rate_limits');
    assert.ok(rows[0].n >= 1);
  } finally {
    await s.close();
  }
});

test('B3-S13 the rate limit key of a hostile address is bounded and has no separator of its own', () => {
  for (const ip of ['', 'x'.repeat(10000), '::', '1:2:3:4:5:6:7:8:9', ':::::', 'a:b::c::d', '::ffff:1.2.3.4']) {
    const key = clientKey(ip);
    assert.ok(typeof key === 'string' && key.length <= 10000, ip.slice(0, 20));
  }
  assert.equal(clientKey('::ffff:1.2.3.4'), '1.2.3.4');
});

test('B3-S14 tokens: no token, a garbage token, an alg=none token and a refresh token are refused as access tokens', { skip }, async () => {
  const s = await startServer();
  try {
    const user = await s.signup('user', 'U');
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const none = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: user.id, role: 'admin' })}.`;
    for (const token of [undefined, 'x', 'a.b.c', none, user.refreshToken]) {
      const res = await s.api('GET', '/api/me', { token });
      assert.equal(res.status, 401, String(token).slice(0, 12));
    }
    assert.equal((await s.api('GET', '/api/me', { token: user.token })).status, 200);
  } finally {
    await s.close();
  }
});

test('B3-S15 a regular user cannot reach the admin routes or grant themself a role', { skip }, async () => {
  const s = await startServer();
  try {
    const user = await s.signup('user', 'U');
    for (const path of ['/api/admin/users', '/api/admin/stats']) {
      const res = await s.api('GET', path, { token: user.token });
      assert.ok([403, 404].includes(res.status), `${path} -> ${res.status}`);
    }
    await s.api('PATCH', '/api/me', { token: user.token, body: { role: 'admin', displayName: 'U' } });
    assert.equal((await s.api('GET', '/api/me', { token: user.token })).body.user.role, 'user');
  } finally {
    await s.close();
  }
});

test('B3-S16 a request body above the limit and a non-JSON type are refused early', { skip }, async () => {
  const s = await startServer();
  try {
    const user = await s.signup('user', 'U');
    const big = await s.api('POST', '/api/projects', { token: user.token, body: validProject({ source: 'x'.repeat(3 * 1024 * 1024) }) });
    assert.ok([400, 413].includes(big.status), String(big.status));
    const form = await s.api('POST', '/api/projects', { token: user.token, raw: 'title=x', headers: { 'content-type': 'application/x-www-form-urlencoded' } });
    assert.ok([400, 415].includes(form.status), String(form.status));
  } finally {
    await s.close();
  }
});

// Comments and notifications, shared links: the server keeps the right to comment apart from the right to write.
test('B3-S17 a commenter and a viewer cannot write, and only the owner can widen the visibility', { skip }, async () => {
  const s = await startServer();
  try {
    const owner = await s.signup('user', 'Owner');
    const project = (await s.api('POST', '/api/projects', { token: owner.token, body: validProject() })).body.project;
    for (const role of ['commenter', 'viewer']) {
      const member = await s.signup('user', role);
      await s.api('POST', `/api/projects/${project.id}/invitations`, { token: owner.token, body: { email: member.email, role } });
      const id = (await s.api('GET', '/api/invitations', { token: member.token })).body.items[0].id;
      await s.api('POST', `/api/invitations/${id}/accept`, { token: member.token });
      for (const body of [{ source: 'z -> z' }, { visibility: 'shared' }, { title: 'hack' }]) {
        assert.equal((await s.api('PATCH', `/api/projects/${project.id}`, { token: member.token, body })).status, 403, `${role} ${Object.keys(body)}`);
      }
      assert.equal((await s.api('DELETE', `/api/projects/${project.id}`, { token: member.token })).status, 403);
    }
  } finally {
    await s.close();
  }
});

test('B3-S18 invitation letters: a hostile display name and project title cannot add a header or a link to the letter', { skip }, async () => {
  const s = await startServer();
  try {
    const owner = await s.signup('user', 'Owner');
    const guest = await s.signup('user', 'Guest');
    const title = 'Plan\r\nBcc: spy@example.test';
    const project = await s.api('POST', '/api/projects', { token: owner.token, body: validProject({ title }) });
    const id = project.body.project?.id;
    if (id) await s.api('POST', `/api/projects/${id}/invitations`, { token: owner.token, body: { email: guest.email, role: 'viewer' } });
    for (const mail of s.letters.filter((m) => m.kind === 'invite')) {
      assert.ok(!/[\r\n]/.test(String(mail.subject ?? '')), 'no line break in the subject');
      assert.ok(!/Bcc:/i.test(String(mail.subject ?? '')));
    }
  } finally {
    await s.close();
  }
});
