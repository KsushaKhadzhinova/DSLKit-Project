// The journal is mandatory: when it cannot be written the answer is 5xx and the journaled action does not happen.
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, PASSWORD } = require('./harness');
const { describe, errorPage } = require('../src/error-info');

let app;
let admin;
test.before(async () => {
  app = await startServer();
  admin = await app.tokenFor('boss@example.test', 'admin');
});
test.after(() => app.close());

// Breaks one journal table for the time of the work, the way a full disk or a denied INSERT would.
const broken = async (t, model, work) => {
  t.mock.method(console, 'error', () => {});
  const mock = t.mock.method(app.models[model], 'create', async () => {
    throw new Error(`INSERT denied for table ${model}`);
  });
  try {
    await work();
  } finally {
    mock.mock.restore();
  }
};

const expect500 = ({ res, body }) => {
  assert.equal(res.status, 500);
  assert.equal(body.code, 'internal_error');
  assert.ok(body.requestId);
  assert.doesNotMatch(JSON.stringify(body), /INSERT|AuditEvent|RequestLog|node_modules/);
};

test('audit failure: registration answers 500 and no user is created', async (t) => {
  await broken(t, 'AuditEvent', async () => expect500(await app.call('POST', '/auth/register', { body: { email: 'new@example.test', password: PASSWORD } })));
  assert.equal(await app.models.User.count({ where: { email: 'new@example.test' } }), 0);
});

test('audit failure: login answers 500 and no session is opened', async (t) => {
  await app.tokenFor('li@example.test');
  const before = await app.models.RefreshToken.count();
  await broken(t, 'AuditEvent', async () => expect500(await app.call('POST', '/auth/login', { body: { email: 'li@example.test', password: PASSWORD } })));
  assert.equal(await app.models.RefreshToken.count(), before);
});

test('audit failure: role change, role creation and user deletion are rolled back', async (t) => {
  await app.tokenFor('role@example.test');
  const user = await app.models.User.findOne({ where: { email: 'role@example.test' } });
  await broken(t, 'AuditEvent', async () => {
    expect500(await app.call('PATCH', `/users/${user.id}/role`, { token: admin, body: { role: 'admin' } }));
    expect500(await app.call('POST', '/admin/roles', { token: admin, body: { name: 'ghost', permissions: [] } }));
    expect500(await app.call('DELETE', `/users/${user.id}`, { token: admin }));
    expect500(await app.call('POST', `/users/${user.id}/unlock`, { token: admin }));
  });
  const after = await app.models.User.findByPk(user.id);
  assert.equal(after.roleId, user.roleId);
  assert.equal(await app.models.Role.count({ where: { name: 'ghost' } }), 0);
});

test('request journal failure: 500 and the route does not run', async (t) => {
  await broken(t, 'RequestLog', async () => expect500(await app.call('POST', '/auth/register', { body: { email: 'nolog@example.test', password: PASSWORD } })));
  assert.equal(await app.models.User.count({ where: { email: 'nolog@example.test' } }), 0);
});

test('a browser gets a described HTML page with the number of the journal row, without internals', async (t) => {
  const url = `http://localhost:${app.port}/no-such-page`;
  const res = await fetch(url, { headers: { Accept: 'text/html' } });
  const html = await res.text();
  assert.equal(res.status, 404);
  assert.match(res.headers.get('content-security-policy'), /style-src 'unsafe-inline'/);
  assert.match(html, /<h1>404 Not found<\/h1>/);
  assert.match(html, /Route GET \/no-such-page not found/);
  const row = await app.models.RequestLog.findOne({ where: { path: '/no-such-page' } });
  assert.ok(html.includes(`<code>${row.id}</code>`));
  await broken(t, 'RequestLog', async () => {
    const failed = await fetch(url, { headers: { Accept: 'text/html' } });
    const page = await failed.text();
    assert.equal(failed.status, 500);
    assert.match(page, /500 Internal server error/);
    assert.doesNotMatch(page, /INSERT|at .*\.js/);
  });
});

test('every status has a description, unknown ones fall back to their class, and the page escapes text', () => {
  assert.equal(describe(418).code, 'bad_request');
  assert.equal(describe(599).code, 'internal_error');
  assert.match(errorPage(400, '<script>"\'&', 'x'), /&#60;script&#62;&#34;&#39;&#38;/);
});
