'use strict';
// Contest D, round 4: API defects found by reading the server code. Optional suite, not part of `npm test`.
// Run (PostgreSQL needed): TEST_PG_URL=postgres://... node --test tests/contest-d4/   from the server folder.
// `test.fail` marks a defect that exists today: the test asserts the SAFE behaviour, so it passes while the defect is open
// and turns red ("unexpectedly passed") once the defect is fixed, which is the signal to drop the `.fail`.
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, strongPassword, uniqueEmail, validProject } = require('../helpers');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const NUL = String.fromCharCode(0);

// A user created through a mailer of the test itself (the harness helpers read letters only from their own mailer).
async function userVia(s, letters, name = 'Test User') {
  const email = uniqueEmail('d4');
  const password = strongPassword();
  const reg = await s.api('POST', '/api/auth/register', { body: { email, displayName: name } });
  assert.equal(reg.status, 202);
  const letter = letters.findLast((l) => l.to === email);
  const token = new URL(letter.link).hash.replace('#token=', '');
  const res = await s.api('POST', '/api/auth/confirm-email', { body: { token, password } });
  assert.equal(res.status, 200);
  return { id: res.body.user.id, email, password, token: res.body.accessToken };
}
const recordingMailer = (letters, overrides = {}) => ({
  sendPasswordReset: async () => {},
  sendEmailConfirmation: async (m) => void letters.push(m),
  sendRegistrationNotice: async () => {},
  sendProjectInvitation: async () => {},
  ...overrides,
});

test.describe('D4 defects (test.fail while open)', () => {
  let s;
  test.before(async () => {
    s = await startServer({ env: { TRUST_PROXY: '1' } });
  });
  test.after(() => s.close());

  test.fail('D4-01 a NUL character in a project title is a 400, not an internal error', async () => {
    const u = await s.signup();
    const res = await s.api('POST', '/api/projects', { token: u.token, body: validProject({ title: `a${NUL}b` }) });
    assert.ok(res.status >= 400 && res.status < 500, `got ${res.status}`);
  });

  test.fail('D4-02 a NUL character in the source text is a 400, not an internal error', async () => {
    const u = await s.signup();
    const res = await s.api('POST', '/api/projects', { token: u.token, body: validProject({ source: `a${NUL}b` }) });
    assert.ok(res.status >= 400 && res.status < 500, `got ${res.status}`);
  });

  test.fail('D4-03 a NUL character in the login email is answered like a wrong password, not with an internal error', async () => {
    const res = await s.api('POST', '/api/auth/login', { body: { email: `a${NUL}@example.test`, password: 'Whatever1' } });
    assert.ok(res.status >= 400 && res.status < 500, `got ${res.status}`);
  });

  test.fail('D4-04 an unauthenticated request body is capped far below the 6 MB of the project routes', async () => {
    const pad = 'A'.repeat(1_000_000);
    const res = await s.api('POST', '/api/auth/login', {
      headers: { 'content-type': 'application/json' },
      raw: JSON.stringify({ email: 'x@example.test', password: 'Whatever1', pad }),
    });
    assert.equal(res.status, 413);
  });

  test.fail('D4-05 parallel invitations cannot pass the participant limit of the project', async () => {
    const owner = await s.signup();
    const made = await s.api('POST', '/api/projects', { token: owner.token, body: validProject() });
    const id = made.body.project.id;
    await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        s.api('POST', `/api/projects/${id}/invitations`, { token: owner.token, body: { email: `race${i}-${Date.now()}@example.test`, role: 'viewer' } }),
      ),
    );
    const total = await s.db.ProjectInvitation.count({ where: { projectId: id } });
    assert.ok(total <= s.config.limits.membersPerProject, `${total} invitations on a Free project`);
  });

  test.fail('D4-06 the progress of lessons of one account is bounded in total, not only per request', async () => {
    const u = await s.signup();
    for (let batch = 0; batch < 3; batch += 1) {
      const progress = {};
      for (let i = 0; i < 50; i += 1) progress[`l${batch}-${i}`] = ['s1'];
      const res = await s.api('PUT', '/api/lessons/progress', { token: u.token, body: { progress } });
      assert.equal(res.status, 200);
    }
    const all = await s.api('GET', '/api/lessons/progress', { token: u.token });
    assert.ok(Object.keys(all.body.progress).length <= 50, `${Object.keys(all.body.progress).length} lessons stored`);
  });

  test.fail('D4-07 a browser of the allowed origin can read Retry-After of a 429 (Access-Control-Expose-Headers)', async () => {
    const res = await s.api('GET', '/api/health', { headers: { origin: 'http://localhost:5173' } });
    const exposed = (res.headers.get('access-control-expose-headers') ?? '').toLowerCase();
    assert.ok(exposed.includes('retry-after') && exposed.includes('x-request-id'), `exposed: "${exposed}"`);
  });

  test.fail('D4-08 failed sign-ins from many addresses slow down guessing of one account', async () => {
    const u = await s.signup();
    for (let i = 0; i < 25; i += 1) {
      const res = await s.api('POST', '/api/auth/login', {
        headers: { 'x-forwarded-for': `203.0.113.${i + 1}` },
        body: { email: u.email, password: `Wrong${i}x9` },
      });
      assert.equal(res.status, 401);
    }
    const next = await s.api('POST', '/api/auth/login', { headers: { 'x-forwarded-for': '198.51.100.7' }, body: { email: u.email, password: u.password } });
    assert.notEqual(next.status, 200, 'the 26th address still signs in at once after 25 failures from other addresses');
  });

  test.fail('D4-09 a save of a project without baseRev is refused, so a blind overwrite cannot lose another edit', async () => {
    const u = await s.signup();
    const made = await s.api('POST', '/api/projects', { token: u.token, body: validProject() });
    const id = made.body.project.id;
    await s.api('PATCH', `/api/projects/${id}`, { token: u.token, body: { source: 'first', baseRev: made.body.project.rev } });
    const blind = await s.api('PATCH', `/api/projects/${id}`, { token: u.token, body: { source: 'second' } });
    assert.ok(blind.status >= 400, `got ${blind.status}`);
  });
});

test.describe('D4 defects that need their own server (test.fail while open)', () => {
  test.fail('D4-10 one letter the provider rejects does not switch e-mail off for every other address', async () => {
    const letters = [];
    const s = await startServer({
      mailer: recordingMailer(letters, {
        sendEmailConfirmation: async (m) => {
          letters.push(m);
          if (m.to.startsWith('bounce')) throw Object.assign(new Error('recipient rejected'), { status: 422 });
        },
      }),
    });
    try {
      const first = await s.api('POST', '/api/auth/register', { body: { email: uniqueEmail('bounce'), displayName: 'Bounce' } });
      assert.equal(first.status, 202);
      await sleep(300);
      const other = await s.api('POST', '/api/auth/register', { body: { email: uniqueEmail('honest'), displayName: 'Honest' } });
      assert.equal(other.status, 202, 'every visitor now gets 503 for five minutes');
    } finally {
      await s.close();
    }
  });

  test.fail('D4-11 the log line of a failed invitation letter holds no e-mail address', async () => {
    const letters = [];
    const lines = [];
    const target = uniqueEmail('guest');
    const s = await startServer({
      logger: { error: (m) => lines.push(String(m)), info() {} },
      mailer: recordingMailer(letters, {
        sendProjectInvitation: async ({ to }) => {
          throw new Error(`provider refused ${to}`);
        },
      }),
    });
    try {
      const owner = await userVia(s, letters);
      const made = await s.api('POST', '/api/projects', { token: owner.token, body: validProject() });
      const res = await s.api('POST', `/api/projects/${made.body.project.id}/invitations`, { token: owner.token, body: { email: target, role: 'viewer' } });
      assert.equal(res.status, 201);
      await sleep(300);
      assert.ok(
        lines.some((l) => l.includes('Invitation letter failed')),
        'the failure is logged',
      );
      assert.ok(!lines.some((l) => l.includes(target)), 'the address reached the log');
    } finally {
      await s.close();
    }
  });
});

test.describe('D4 guards that hold today (regression tests)', () => {
  let s;
  test.before(async () => {
    s = await startServer();
  });
  test.after(() => s.close());

  test('a stranger gets 404, never 403, on every read of a private project', async () => {
    const owner = await s.signup();
    const stranger = await s.signup();
    const made = await s.api('POST', '/api/projects', { token: owner.token, body: validProject() });
    const id = made.body.project.id;
    for (const path of [
      `/api/projects/${id}`,
      `/api/projects/${id}/versions`,
      `/api/projects/${id}/versions/1`,
      `/api/projects/${id}/members`,
      `/api/projects/${id}/invitations`,
    ]) {
      const res = await s.api('GET', path, { token: stranger.token });
      assert.equal(res.status, 404, path);
    }
    for (const [method, path, body] of [
      ['PATCH', `/api/projects/${id}`, { title: 'x' }],
      ['DELETE', `/api/projects/${id}`],
      ['POST', `/api/projects/${id}/trash`],
      ['POST', `/api/projects/${id}/invitations`, { email: uniqueEmail(), role: 'viewer' }],
    ]) {
      const res = await s.api(method, path, { token: stranger.token, body });
      assert.equal(res.status, 404, `${method} ${path}`);
    }
  });

  test('the list of projects never shows a private project of another account', async () => {
    const owner = await s.signup();
    const other = await s.signup();
    const made = await s.api('POST', '/api/projects', { token: owner.token, body: validProject({ title: 'Secret plan' }) });
    const list = await s.api('GET', '/api/projects?full=true&pageSize=50&q=Secret', { token: other.token });
    assert.equal(list.status, 200);
    assert.ok(!list.body.items.some((p) => p.id === made.body.project.id));
  });

  test('a viewer and a commenter cannot write, delete, trash or manage', async () => {
    const owner = await s.signup();
    const made = await s.api('POST', '/api/projects', { token: owner.token, body: validProject() });
    const id = made.body.project.id;
    for (const role of ['viewer', 'commenter']) {
      const guest = await s.signup();
      const inv = await s.api('POST', `/api/projects/${id}/invitations`, { token: owner.token, body: { email: guest.email, role } });
      assert.equal(inv.status, 201);
      assert.equal((await s.api('POST', `/api/invitations/${inv.body.invitation.id}/accept`, { token: guest.token })).status, 200);
      assert.equal((await s.api('PATCH', `/api/projects/${id}`, { token: guest.token, body: { title: 'x' } })).status, 403, role);
      assert.equal((await s.api('DELETE', `/api/projects/${id}`, { token: guest.token })).status, 403, role);
      assert.equal((await s.api('POST', `/api/projects/${id}/trash`, { token: guest.token })).status, 403, role);
      assert.equal((await s.api('GET', `/api/projects/${id}/members`, { token: guest.token })).status, 403, role);
      assert.equal((await s.api('PUT', `/api/projects/${id}/members/${guest.id}`, { token: guest.token, body: { role: 'editor' } })).status, 403, role);
    }
  });

  test('an editor member edits but cannot change visibility, and a removed member loses access at once', async () => {
    const owner = await s.signup();
    const made = await s.api('POST', '/api/projects', { token: owner.token, body: validProject() });
    const id = made.body.project.id;
    const guest = await s.signup();
    const inv = await s.api('POST', `/api/projects/${id}/invitations`, { token: owner.token, body: { email: guest.email, role: 'editor' } });
    await s.api('POST', `/api/invitations/${inv.body.invitation.id}/accept`, { token: guest.token });
    assert.equal((await s.api('PATCH', `/api/projects/${id}`, { token: guest.token, body: { title: 'edited' } })).status, 200);
    assert.equal((await s.api('PATCH', `/api/projects/${id}`, { token: guest.token, body: { visibility: 'shared' } })).status, 403);
    assert.equal((await s.api('DELETE', `/api/projects/${id}/members/${guest.id}`, { token: owner.token })).status, 204);
    assert.equal((await s.api('GET', `/api/projects/${id}`, { token: guest.token })).status, 404);
  });

  test('an invitation belongs to its address: another account gets 404 on accept, decline and in the list', async () => {
    const owner = await s.signup();
    const invitee = await s.signup();
    const thief = await s.signup();
    const made = await s.api('POST', '/api/projects', { token: owner.token, body: validProject() });
    const inv = await s.api('POST', `/api/projects/${made.body.project.id}/invitations`, {
      token: owner.token,
      body: { email: invitee.email, role: 'editor' },
    });
    const invId = inv.body.invitation.id;
    assert.equal((await s.api('POST', `/api/invitations/${invId}/accept`, { token: thief.token })).status, 404);
    assert.equal((await s.api('POST', `/api/invitations/${invId}/decline`, { token: thief.token })).status, 404);
    assert.deepEqual((await s.api('GET', '/api/invitations', { token: thief.token })).body.items, []);
    assert.equal((await s.api('DELETE', `/api/projects/${made.body.project.id}/invitations/${invId}`, { token: thief.token })).status, 404);
  });

  test('the trash is private: a shared project in the trash is hidden from readers and editors', async () => {
    const owner = await s.signup();
    const reader = await s.signup('editor');
    const made = await s.api('POST', '/api/projects', { token: owner.token, body: validProject({ visibility: 'shared' }) });
    const id = made.body.project.id;
    assert.equal((await s.api('GET', `/api/projects/${id}`, { token: reader.token })).status, 200);
    await s.api('POST', `/api/projects/${id}/trash`, { token: owner.token });
    assert.equal((await s.api('GET', `/api/projects/${id}`, { token: reader.token })).status, 404);
    assert.equal((await s.api('PATCH', `/api/projects/${id}`, { token: reader.token, body: { title: 'x' } })).status, 404);
  });

  test('a body over the limit and a body that is not JSON are refused before any route', async () => {
    const u = await s.signup();
    const big = await s.api('POST', '/api/projects', {
      token: u.token,
      headers: { 'content-type': 'application/json' },
      raw: JSON.stringify({ title: 'x', pad: 'A'.repeat(7_000_000) }),
    });
    assert.equal(big.status, 413);
    const form = await s.api('POST', '/api/auth/refresh', { headers: { 'content-type': 'text/plain' }, raw: '{}' });
    assert.equal(form.status, 415);
  });

  test('the refresh cookie alone does not refresh: the X-Requested-With header is required (CSRF)', async () => {
    const u = await s.signup();
    const login = await s.api('POST', '/api/auth/login', { headers: { 'x-requested-with': 'dslkit' }, body: { email: u.email, password: u.password } });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const bare = await s.api('POST', '/api/auth/refresh', { headers: { cookie }, body: {} });
    assert.equal(bare.status, 403);
    const marked = await s.api('POST', '/api/auth/refresh', { headers: { cookie, 'x-requested-with': 'dslkit' }, body: {} });
    assert.equal(marked.status, 200);
  });

  test('a foreign origin never gets credentials headers, also on a preflight', async () => {
    const res = await s.api('OPTIONS', '/api/projects', { headers: { origin: 'http://evil.test', 'access-control-request-method': 'PATCH' } });
    assert.equal(res.headers.get('access-control-allow-origin'), null);
    assert.equal(res.headers.get('access-control-allow-credentials'), null);
  });

  test('errors carry no stack, SQL or internal text', async () => {
    const u = await s.signup();
    const res = await s.api('GET', '/api/projects/not-a-uuid', { token: u.token });
    assert.equal(res.status, 404);
    assert.ok(!/at .*\.js|SELECT|sequelize|node_modules/i.test(res.text));
    const bad = await s.api('POST', '/api/projects', { token: u.token, raw: '{"title":', headers: { 'content-type': 'application/json' } });
    assert.equal(bad.status, 400);
    assert.ok(!/at .*\.js|SyntaxError|node_modules/i.test(bad.text));
  });

  test('the users, logs and waitlist lists are for an administrator only', async () => {
    const u = await s.signup('editor');
    for (const path of ['/api/users', '/api/logs', '/api/waitlist']) assert.equal((await s.api('GET', path, { token: u.token })).status, 403, path);
    assert.equal((await s.api('PATCH', `/api/users/${u.id}`, { token: u.token, body: { role: 'admin' } })).status, 403);
  });
});

test.describe('D4 password reset guards', () => {
  let s;
  test.before(async () => {
    s = await startServer();
  });
  test.after(() => s.close());
  const tokenOf = (mail) => new URL(mail.link).hash.replace('#token=', '');

  test('a reset link works once, ends every session and makes an older access token useless', async () => {
    const u = await s.signup();
    const login = await s.api('POST', '/api/auth/login', { body: { email: u.email, password: u.password } });
    await s.api('POST', '/api/auth/password-reset/request', { body: { email: u.email } });
    const token = tokenOf(s.mails.findLast((m) => m.to === u.email));
    s.clock.advance(5000);
    const fresh = strongPassword();
    assert.equal((await s.api('POST', '/api/auth/password-reset/confirm', { body: { token, password: fresh } })).status, 204);
    assert.equal((await s.api('POST', '/api/auth/password-reset/confirm', { body: { token, password: strongPassword() } })).status, 400);
    assert.equal((await s.api('GET', '/api/me', { token: login.body.accessToken })).status, 401);
    assert.equal((await s.api('POST', '/api/auth/refresh', { body: { refreshToken: login.body.refreshToken } })).status, 401);
    assert.equal((await s.api('POST', '/api/auth/login', { body: { email: u.email, password: u.password } })).status, 401);
    assert.equal((await s.api('POST', '/api/auth/login', { body: { email: u.email, password: fresh } })).status, 200);
  });

  test('the request answers alike for a known and an unknown address', async () => {
    const u = await s.signup();
    const known = await s.api('POST', '/api/auth/password-reset/request', { body: { email: u.email } });
    const unknown = await s.api('POST', '/api/auth/password-reset/request', { body: { email: uniqueEmail('nobody') } });
    assert.equal(known.status, unknown.status);
    assert.deepEqual(known.body, unknown.body);
  });

  test('an expired reset link and a made-up one are refused with the same answer', async () => {
    const u = await s.signup();
    await s.api('POST', '/api/auth/password-reset/request', { body: { email: u.email } });
    const token = tokenOf(s.mails.findLast((m) => m.to === u.email));
    s.clock.advance((s.config.limits.passwordResetTokenMinutes + 1) * 60_000);
    const old = await s.api('POST', '/api/auth/password-reset/confirm', { body: { token, password: strongPassword() } });
    const fake = await s.api('POST', '/api/auth/password-reset/confirm', { body: { token: 'x'.repeat(43), password: strongPassword() } });
    assert.equal(old.status, 400);
    assert.deepEqual(old.body, fake.body);
  });
});
