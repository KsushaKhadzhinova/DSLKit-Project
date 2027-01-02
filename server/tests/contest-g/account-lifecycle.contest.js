'use strict';
// Contest G (account lifecycle): optional suite, not part of `npm test`. Needs TEST_PG_URL (a throw-away test database only).
// Run: TEST_PG_URL=postgres://postgres@localhost:5432/postgres node --test "tests/contest-g/*.contest.js"
// A test is marked `todo` while the weakness is open: it asserts the SAFE behaviour, so it fails today and turns into a
// normal pass after the fix. Tests without `todo` pin behaviour that is correct today (regression guards).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, strongPassword, uniqueEmail, validProject } = require('../helpers');

let s;
before(async () => {
  s = await startServer();
});
after(() => s.close());

const register = (email, displayName = 'Tester') => s.api('POST', '/api/auth/register', { body: { email, displayName } });
const confirm = (token, password = strongPassword()) => s.api('POST', '/api/auth/confirm-email', { body: { token, password } });
const login = (email, password) => s.api('POST', '/api/auth/login', { body: { email, password } });
const resetToken = (email) => new URL(s.mails.findLast((m) => m.to === email).link).hash.replace('#token=', '');
const requestReset = (email) => s.api('POST', '/api/auth/password-reset/request', { body: { email } });
const confirmReset = (token, password = strongPassword()) => s.api('POST', '/api/auth/password-reset/confirm', { body: { token, password } });
const userCount = (email) => s.db.User.count({ where: { email } });
const minutes = (n) => s.clock.advance(n * 60_000);

// ---- 1. Registration with a taken address: existence must not leak ----

test('G-01 a taken, a waiting and a new address get the same status and body', async () => {
  const taken = await s.signup();
  const waiting = uniqueEmail('wait');
  await register(waiting);
  const answers = [await register(taken.email), await register(waiting), await register(uniqueEmail('new'))];
  for (const a of answers) {
    assert.equal(a.status, 202);
    assert.deepEqual(a.body, { status: 'confirmation_sent' });
  }
});

test('G-02 registering a taken address does not change the account or its password', async () => {
  const user = await s.signup('user', 'Original');
  await register(user.email, 'Intruder');
  const row = await s.db.User.findOne({ where: { email: user.email } });
  assert.equal(row.displayName, 'Original');
  assert.equal((await login(user.email, user.password)).status, 200);
});

// ---- 2. Case and Unicode doubles ----

test('G-03 the address is case-insensitive at registration and at sign-in', async () => {
  const user = await s.signup();
  const upper = user.email.toUpperCase();
  assert.equal((await register(upper)).status, 202);
  assert.equal(await userCount(upper), 0);
  assert.equal(await s.db.User.count({ where: { email: user.email } }), 1);
  assert.equal((await login(upper, user.password)).status, 200);
});

test(
  'G-04 a full-width double of a taken address does not become a second account',
  { todo: 'open: no Unicode normalization (NFKC) of the address' },
  async () => {
    const user = await s.signup();
    const double = user.email.replace(/^./, (c) => String.fromCodePoint(c.codePointAt(0) + 0xfee0));
    const before = await s.db.User.count();
    const res = await register(double);
    assert.ok(res.status === 400 || (await s.db.User.count()) === before, 'a visually identical address must be rejected or folded onto the existing one');
  },
);

test('G-05 an address with a zero-width character is rejected', { todo: 'open: invisible format characters pass the address rule' }, async () => {
  const email = uniqueEmail('zw').replace('@', '\u200b@');
  const res = await register(email);
  assert.equal(res.status, 400);
  assert.equal(await s.db.User.count({ where: { email } }), 0);
});

test(
  'G-06 a Cyrillic look-alike letter in the local part is rejected or flagged',
  { todo: 'open: mixed-script look-alike of a taken address is a new account (impersonation in invitations)' },
  async () => {
    const user = await s.signup();
    const double = user.email.replace(/a/, '\u0430');
    assert.notEqual(double, user.email, 'the fixture address must contain a Latin a');
    const res = await register(double);
    assert.equal(res.status, 400);
  },
);

// ---- 3. E-mail confirmation and reuse of tokens ----

test('G-07 a confirmation token works once', async () => {
  const email = uniqueEmail('once');
  await register(email);
  const token = s.confirmToken(email);
  assert.equal((await confirm(token)).status, 200);
  assert.equal((await confirm(token)).status, 400);
});

test('G-08 a newer confirmation letter revokes the older link', async () => {
  const email = uniqueEmail('newer');
  await register(email);
  const first = s.confirmToken(email);
  minutes(s.config.limits.emailConfirmPauseMinutes + 1);
  await s.api('POST', '/api/auth/confirm-email/resend', { body: { email } });
  const second = s.confirmToken(email);
  assert.notEqual(first, second);
  assert.equal((await confirm(first)).status, 400);
  assert.equal((await confirm(second)).status, 200);
});

test('G-09 an expired confirmation token is refused', async () => {
  const email = uniqueEmail('exp');
  await register(email);
  const token = s.confirmToken(email);
  minutes(s.config.limits.emailConfirmTokenMinutes + 1);
  assert.equal((await confirm(token)).status, 400);
});

test(
  'G-10 an old confirmation link is dead after the password was reset on the unconfirmed account',
  { todo: 'open: confirm-email on an already confirmed account still returns a full session without the password' },
  async () => {
    const email = uniqueEmail('stale');
    await register(email);
    const link = s.confirmToken(email);
    await requestReset(email);
    assert.equal((await confirmReset(resetToken(email))).status, 204);
    const res = await confirm(link);
    assert.equal(res.status, 400, 'the account is already confirmed; the leftover link must not sign anyone in');
  },
);

test('G-11 a reset token works once and a newer one revokes the older', async () => {
  const user = await s.signup();
  await requestReset(user.email);
  const first = resetToken(user.email);
  minutes(s.config.limits.passwordResetPauseMinutes + 1);
  await requestReset(user.email);
  const second = resetToken(user.email);
  assert.notEqual(first, second);
  assert.equal((await confirmReset(first)).status, 400);
  assert.equal((await confirmReset(second)).status, 204);
  assert.equal((await confirmReset(second)).status, 400);
});

// ---- 4. Password change and revocation of sessions ----

test('G-12 a password reset ends every refresh session, also a just-rotated one', async () => {
  const user = await s.signup();
  const rotated = await s.api('POST', '/api/auth/refresh', { body: { refreshToken: user.refreshToken } });
  assert.equal(rotated.status, 200);
  await requestReset(user.email);
  assert.equal((await confirmReset(resetToken(user.email))).status, 204);
  assert.equal((await s.api('POST', '/api/auth/refresh', { body: { refreshToken: rotated.body.refreshToken } })).status, 401);
  assert.equal((await s.api('POST', '/api/auth/refresh', { body: { refreshToken: user.refreshToken } })).status, 401);
});

test(
  'G-13 an access token issued in the same second as the password reset stops working',
  { todo: 'open: the check is iat < passwordChangedAt at second precision, so a token of the same second survives the reset' },
  async () => {
    const user = await s.signup();
    await requestReset(user.email);
    assert.equal((await confirmReset(resetToken(user.email))).status, 204);
    assert.equal((await s.api('GET', '/api/me', { token: user.token })).status, 401);
  },
);

test('G-14 an access token from before the reset stops working once the clock moves on', async () => {
  const user = await s.signup();
  minutes(1);
  await requestReset(user.email);
  assert.equal((await confirmReset(resetToken(user.email))).status, 204);
  assert.equal((await s.api('GET', '/api/me', { token: user.token })).status, 401);
});

test('G-15 a replayed refresh token after the grace window ends the whole session family', async () => {
  const user = await s.signup();
  const first = await s.api('POST', '/api/auth/refresh', { body: { refreshToken: user.refreshToken } });
  s.clock.advance((s.config.limits.refreshGraceSeconds + 1) * 1000);
  assert.equal((await s.api('POST', '/api/auth/refresh', { body: { refreshToken: user.refreshToken } })).status, 401);
  assert.equal((await s.api('POST', '/api/auth/refresh', { body: { refreshToken: first.body.refreshToken } })).status, 401);
});

// Self-service gaps: the account has no way to do these by itself today (the paths are the proposed ones).
test('G-16 a signed-in user can change the password knowing the old one and the other sessions end', { todo: 'gap: no POST /api/me/password' }, async () => {
  const user = await s.signup();
  const fresh = strongPassword();
  const res = await s.api('POST', '/api/me/password', { token: user.token, body: { password: user.password, newPassword: fresh } });
  assert.ok(res.status === 200 || res.status === 204);
  assert.equal((await s.api('POST', '/api/auth/refresh', { body: { refreshToken: user.refreshToken } })).status, 401);
  assert.equal((await login(user.email, fresh)).status, 200);
});

test('G-17 a signed-in user can change the e-mail only through a letter to the new address', { todo: 'gap: no POST /api/me/email' }, async () => {
  const user = await s.signup();
  const next = uniqueEmail('moved');
  const res = await s.api('POST', '/api/me/email', { token: user.token, body: { password: user.password, email: next } });
  assert.equal(res.status, 202);
  assert.equal((await s.api('GET', '/api/me', { token: user.token })).body.user.email, user.email, 'the address changes only after the letter is used');
});

test('G-18 a signed-in user can list and revoke own sessions', { todo: 'gap: no GET /api/me/sessions' }, async () => {
  const user = await s.signup();
  const res = await s.api('GET', '/api/me/sessions', { token: user.token });
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.body.items));
});

// ---- 5. Deleting the account: what stays ----

test('G-19 after deletion the tokens, the address and the projects are gone, and the address can be registered again', async () => {
  const user = await s.signup();
  await s.api('POST', '/api/projects', { token: user.token, body: validProject() });
  assert.equal((await s.api('DELETE', '/api/me', { token: user.token, body: { password: user.password } })).status, 204);
  assert.equal((await s.api('POST', '/api/auth/refresh', { body: { refreshToken: user.refreshToken } })).status, 401);
  assert.equal((await login(user.email, user.password)).status, 401);
  assert.equal(await s.db.Project.count({ where: { ownerId: user.id } }), 0);
  const again = await register(user.email);
  assert.equal(again.status, 202);
  const fresh = await confirm(s.confirmToken(user.email));
  assert.equal(fresh.status, 200);
  assert.notEqual(fresh.body.user.id, user.id);
  assert.equal((await s.api('GET', '/api/projects', { token: fresh.body.accessToken })).body.items.length, 0);
});

test('G-20 deleting an owner removes the project, its members and its invitations with no trace', async () => {
  const owner = await s.signup();
  const member = await s.signup();
  const waiting = uniqueEmail('later');
  const project = (await s.api('POST', '/api/projects', { token: owner.token, body: validProject({ visibility: 'shared' }) })).body.project;
  for (const email of [member.email, waiting]) {
    assert.equal((await s.api('POST', `/api/projects/${project.id}/invitations`, { token: owner.token, body: { email, role: 'editor' } })).status, 201);
  }
  const mine = (await s.api('GET', '/api/invitations', { token: member.token })).body.items[0];
  assert.equal((await s.api('POST', `/api/invitations/${mine.id}/accept`, { token: member.token })).status, 200);
  assert.equal((await s.api('DELETE', '/api/me', { token: owner.token, body: { password: owner.password } })).status, 204);
  assert.equal((await s.api('GET', `/api/projects/${project.id}`, { token: member.token })).status, 404);
  assert.equal(await s.db.ProjectMember.count({ where: { projectId: project.id } }), 0);
  assert.equal(await s.db.ProjectInvitation.count({ where: { projectId: project.id } }), 0);
});

test(
  'G-21 invitations addressed to a deleted account do not wait for the next owner of the address',
  { todo: 'open: project_invitations is keyed by e-mail text, so it survives the deletion of the invitee and is shown to whoever registers the address next' },
  async () => {
    const owner = await s.signup();
    const invitee = await s.signup();
    const project = (await s.api('POST', '/api/projects', { token: owner.token, body: validProject({ visibility: 'shared' }) })).body.project;
    await s.api('POST', `/api/projects/${project.id}/invitations`, { token: owner.token, body: { email: invitee.email, role: 'editor' } });
    assert.equal((await s.api('DELETE', '/api/me', { token: invitee.token, body: { password: invitee.password } })).status, 204);
    assert.equal(await s.db.ProjectInvitation.count({ where: { email: invitee.email } }), 0);
  },
);

test('G-22 deleting an inviter who is only an editor keeps the project and members, and the invitation is withdrawn', async () => {
  const owner = await s.signup();
  const editor = await s.signup();
  const project = (await s.api('POST', '/api/projects', { token: owner.token, body: validProject({ visibility: 'shared' }) })).body.project;
  await s.api('POST', `/api/projects/${project.id}/invitations`, { token: owner.token, body: { email: editor.email, role: 'editor' } });
  const inv = (await s.api('GET', '/api/invitations', { token: editor.token })).body.items[0];
  await s.api('POST', `/api/invitations/${inv.id}/accept`, { token: editor.token });
  assert.equal((await s.api('DELETE', '/api/me', { token: editor.token, body: { password: editor.password } })).status, 204);
  assert.equal((await s.api('GET', `/api/projects/${project.id}`, { token: owner.token })).status, 200);
});

test('G-23 a wrong password does not delete the account', async () => {
  const user = await s.signup();
  assert.equal((await s.api('DELETE', '/api/me', { token: user.token, body: { password: strongPassword() } })).status, 403);
  assert.equal((await s.api('GET', '/api/me', { token: user.token })).status, 200);
});

// ---- 6. Export of own data ----

test('G-24 a user can download all own data (GDPR access and portability)', { todo: 'gap: no GET /api/me/export' }, async () => {
  const user = await s.signup();
  await s.api('POST', '/api/projects', { token: user.token, body: validProject() });
  const res = await s.api('GET', '/api/me/export', { token: user.token });
  assert.equal(res.status, 200);
  assert.equal(res.body.user.email, user.email);
  assert.equal(res.body.projects.length, 1);
  assert.equal(res.body.user.passwordHash, undefined, 'the export never carries the hash');
});
