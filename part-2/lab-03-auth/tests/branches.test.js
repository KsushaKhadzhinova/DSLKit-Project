// Rare paths: lost races, missing values, defensive checks. Each one is reached with the real code and a narrow fake.
const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { startServer, SECRET, PASSWORD } = require('./harness');
const { createModels } = require('../src/models');
const { createAtomic } = require('../src/transaction');
const { createTokenService } = require('../src/services/tokens');
const { createRateLimiter } = require('../src/middleware/rate-limit');
const { createRequestLogger } = require('../src/middleware/request-log');
const { errorHandler } = require('../src/middleware/error-handler');
const { securityHeaders } = require('../src/middleware/http');
const { CHALLENGE_AUDIENCE, ISSUER } = require('../src/settings');
const validators = require('../src/middleware/validate-auth');

let app;
let admin;
let user;
let record;
test.before(async () => {
  app = await startServer({ loginMaxAttempts: 2 });
  admin = await app.tokenFor('boss@example.test', 'admin');
  user = await app.tokenFor('edge@example.test');
  record = await app.models.User.findOne({ where: { email: 'edge@example.test' } });
});
test.after(() => app.close());

const status = async (...args) => (await app.call(...args)).res.status;

test('validators refuse a request without a JSON object', () => {
  for (const name of ['validateResetRequest', 'validateResetConfirm', 'validateCode', 'validatePasswordField', 'validateChallenge', 'validateChangePassword']) {
    let error;
    validators[name]({ body: undefined }, {}, (e) => (error = e));
    assert.equal(error.status, 400, name);
  }
});

test('unlock, a missing user, the last administrator and a delete that lost the race', async (t) => {
  assert.equal((await app.call('POST', `/users/${record.id}/unlock`, { token: admin })).body.unlocked, true);
  assert.equal(await status('POST', '/users/99999/unlock', { token: admin }), 404);
  // A custom role that may manage users but holds fewer rights than the administrator it acts on.
  await app.call('POST', '/admin/roles', { token: admin, body: { name: 'deleter', permissions: ['user:delete', 'user:role'] } });
  const deleter = await app.tokenFor('deleter@example.test', 'deleter');
  const boss = await app.models.User.findOne({ where: { email: 'boss@example.test' } });
  assert.equal(await status('PATCH', `/users/${boss.id}/role`, { token: deleter, body: { role: 'user' } }), 403);
  const second = await app.tokenFor('second@example.test', 'admin');
  assert.ok(second);
  assert.equal(await status('PATCH', `/users/${boss.id}/role`, { token: second, body: { role: 'admin' } }), 200);
  const other = await app.models.User.findOne({ where: { email: 'second@example.test' } });
  await app.call('PATCH', `/users/${other.id}/role`, { token: admin, body: { role: 'user' } });
  assert.equal(await status('PATCH', `/users/${boss.id}/role`, { token: deleter, body: { role: 'admin' } }), 403);
  // Only one administrator is left now.
  assert.equal(await status('DELETE', `/users/${boss.id}`, { token: deleter }), 409);
  t.mock.method(app.models.User, 'destroy', async () => 0);
  assert.equal(await status('DELETE', `/users/${record.id}`, { token: admin }), 404);
});

test('two-factor: locked password and code checks, a challenge of an account without 2FA or with a wrong purpose', async () => {
  const sign = (payload, sub) => jwt.sign(payload, SECRET, { issuer: ISSUER, audience: CHALLENGE_AUDIENCE, subject: sub, expiresIn: 60 });
  const verify = (challengeToken) => status('POST', '/auth/2fa/verify', { body: { challengeToken, code: '123456' } });
  assert.equal(await verify(sign({ purpose: '2fa' }, String(record.id))), 401);
  assert.equal(await verify(sign({ purpose: 'other' }, String(record.id))), 401);
  assert.equal(await verify(sign({ purpose: '2fa' }, 'abc')), 401);
  const token = await app.tokenFor('lock@example.test');
  const setup = (password) => status('POST', '/auth/2fa/setup', { token, body: { password } });
  await setup('wrong wrong 1');
  await setup('wrong wrong 1');
  assert.equal(await setup(PASSWORD), 429);
  const codes = await app.tokenFor('code@example.test');
  assert.equal((await app.call('POST', '/auth/2fa/setup', { token: codes, body: { password: PASSWORD } })).res.status, 201);
  const enable = () => status('POST', '/auth/2fa/enable', { token: codes, body: { code: 'nope' } });
  await enable();
  await enable();
  assert.equal(await enable(), 429);
  // A fresh account for the disable checks, so no earlier lock is involved.
  const off = await app.tokenFor('off@example.test');
  await app.models.User.update({ twoFactorEnabled: true }, { where: { email: 'off@example.test' } });
  const disable = () => status('POST', '/auth/2fa/disable', { token: off, body: { password: PASSWORD, code: 'aaaaa-bbbbb' } });
  assert.equal(await disable(), 401);
  assert.equal(await disable(), 401);
  assert.equal(await disable(), 429);
  assert.equal(await app.models.AuditEvent.count({ where: { type: 'account_locked', detail: 'disable' } }), 1);
});

test('two-factor: a secret removed or a code step claimed meanwhile is refused', async (t) => {
  const { createSecondFactor } = require('../src/services/second-factor');
  const service = createSecondFactor(app.models, { jwtSecret: SECRET });
  assert.equal(service.pendingSecret({}), undefined);
  assert.equal(await service.check({}, '123456'), undefined);
  const { totp } = require('../src/security/totp');
  const secret = await service.startSetup(record);
  t.mock.method(app.models.User, 'update', async () => [0]);
  assert.equal(await service.check(record, totp(secret)), undefined);
});

test('password reset: the token claimed by a parallel request is refused', async (t) => {
  await app.call('POST', '/auth/password-reset/request', { body: { email: 'edge@example.test' } });
  const token = app.outbox.at(-1).text.match(/: ([\w-]{43})/)[1];
  t.mock.method(app.models.PasswordReset, 'update', async () => [0]);
  assert.equal(await status('POST', '/auth/password-reset/confirm', { body: { token, newPassword: 'another long 42!' } }), 400);
});

test('tokens: missing values and a user deleted between the claim and the answer', async () => {
  const rows = [];
  const service = createTokenService(
    {
      User: { findByPk: async () => null },
      RefreshToken: {
        findOne: async () => ({ id: 1, expiresAt: new Date(Date.now() + 10000) }),
        update: async () => [1],
        findAll: async () => [],
        create: async (row) => rows.push(row),
      },
    },
    { jwtSecret: SECRET, jwtExpiresIn: '1m', refreshTtlMs: 1000, sessionMaxMs: 1000, maxSessions: 1 },
  );
  await assert.rejects(service.rotate('x'.repeat(30), {}), { status: 401 });
  await service.startSession({ id: 1, email: 'a@b.c', role: 'user' }, {});
  assert.deepEqual([rows[0].label, rows[0].ip], ['unknown device', '']);
  assert.equal(await service.familyOf(5), null);
  assert.equal(await service.familyOf('x'.repeat(201)), null);
});

test('model helpers: static update without options, unknown role, a non-text email, no loaded role', async () => {
  await assert.rejects(app.models.User.update({ role: 'nobody' }), /unknown role/);
  assert.equal(app.models.User.build({ email: 5 }).email, 5);
  assert.deepEqual(app.models.User.build({}).permissionList(), []);
});

test('middleware without a client address, on a secure request and after the headers are sent', async () => {
  createRateLimiter({ windowMs: 1000, max: 1 })({}, {}, () => {});
  let written;
  const logger = createRequestLogger({ RequestLog: { create: async (row) => ((written = row), { id: 1, update: async () => Promise.reject(new Error('gone')) }) } });
  let finish;
  await logger({ method: 'GET', path: '/' }, { locals: {}, on: (_event, listener) => (finish = listener) }, () => {});
  assert.equal(written.ip, 'unknown');
  finish();
  const headers = {};
  securityHeaders({ secure: true }, { set: (key, value) => Object.assign(headers, typeof key === 'object' ? key : { [key]: value }) }, () => {});
  assert.ok(headers['Strict-Transport-Security']);
  const error = new Error('late');
  let passed;
  errorHandler(error, {}, { headersSent: true }, (e) => (passed = e));
  assert.equal(passed, error);
});

test('createModels without arguments takes the block of NODE_ENV', async () => {
  const before = { url: process.env.DATABASE_URL, env: process.env.NODE_ENV };
  process.env.DATABASE_URL = 'postgres://u:p@127.0.0.1:1/none';
  delete process.env.NODE_ENV;
  try {
    const models = createModels();
    assert.equal(models.sequelize.getDialect(), 'postgres');
    await models.sequelize.close();
  } finally {
    process.env.DATABASE_URL = before.url ?? '';
    if (before.env !== undefined) process.env.NODE_ENV = before.env;
  }
});

test('transactions: PostgreSQL runs them at once, a bound callback keeps its context, a failure does not block the next', async () => {
  const { Sequelize } = require('sequelize');
  const options = [];
  const atomic = createAtomic({ getDialect: () => 'postgres', transaction: async (given, work) => (options.push(given), work()) });
  assert.equal(await atomic(async () => 7), 7);
  assert.deepEqual(options, [{}]);
  assert.equal(Sequelize._cls.bind(() => 3)(), 3);
  const queued = createAtomic(app.models.sequelize);
  await assert.rejects(queued(async () => Promise.reject(new Error('no'))), /no/);
  assert.equal(await queued(async () => 1), 1);
});

test('an ordinary user cannot reach the administrator routes', async () => {
  assert.equal(await status('POST', `/users/${record.id}/unlock`, { token: user }), 403);
});

test('a device name is stored, and a mail server that fails does not change the neutral answer', async (t) => {
  const login = await app.call('POST', '/auth/login', { body: { email: 'edge@example.test', password: PASSWORD, deviceName: 'phone' } });
  const sessions = await app.call('GET', '/auth/sessions', { token: login.body.token });
  assert.ok(sessions.body.some((s) => s.device === 'phone'));
  const broken = await startServer({ mailer: async () => Promise.reject(new Error('smtp down')) });
  try {
    const said = t.mock.method(console, 'error', () => {});
    await broken.tokenFor('m@example.test');
    assert.equal((await broken.call('POST', '/auth/password-reset/request', { body: { email: 'm@example.test' } })).res.status, 202);
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.ok(said.mock.calls.some((c) => c.arguments[1] === 'smtp down'));
  } finally {
    await broken.close();
  }
});

test('even a role with every permission cannot demote the only administrator', async () => {
  const fresh = await startServer();
  try {
    const boss = await fresh.tokenFor('boss@example.test', 'admin');
    const { body: permissions } = await fresh.call('GET', '/admin/permissions', { token: boss });
    await fresh.call('POST', '/admin/roles', { token: boss, body: { name: 'deputy', permissions: permissions.map((p) => p.name) } });
    const deputy = await fresh.tokenFor('deputy@example.test', 'deputy');
    const { id } = await fresh.models.User.findOne({ where: { email: 'boss@example.test' } });
    const answer = await fresh.call('PATCH', `/users/${id}/role`, { token: deputy, body: { role: 'user' } });
    assert.equal(answer.res.status, 409);
  } finally {
    await fresh.close();
  }
});

test('an unlock removes the counters of the failed logins of that account', async () => {
  await app.call('POST', '/auth/login', { body: { email: 'edge@example.test', password: 'wrong wrong 1' } });
  const answer = await app.call('POST', `/users/${record.id}/unlock`, { token: admin });
  assert.ok(answer.body.cleared >= 1);
});

// The PUT/DELETE race test reaches these branches only when the timing allows it, so they are pinned here without any timing.
test('diagram controller: a diagram that is gone between the route check and the handler answers 404 for every method', async () => {
  const { createDiagramsController } = require('../src/controllers/diagrams.controller');
  const controller = createDiagramsController({ Diagram: { findByPk: async () => null } });
  for (const name of ['get', 'replace', 'update', 'remove']) {
    let error;
    await controller[name]({ diagramId: 7, user: { id: 1, role: 'admin' } }, {}, (e) => (error = e));
    assert.equal(error.status, 404, name);
  }
});
