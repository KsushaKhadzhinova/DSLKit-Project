// Custom roles, the permission list and the audit trail for the administrator.
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer } = require('./harness');

let app;
let admin;
let user;
let manager;
test.before(async () => {
  app = await startServer();
  admin = await app.tokenFor('boss@example.test', 'admin');
  user = await app.tokenFor('plain@example.test');
  // Holds role management only, so it cannot grant rights it does not have.
  const made = await app.call('POST', '/admin/roles', { token: admin, body: { name: 'keeper', permissions: ['role:manage', 'role:read'] } });
  assert.equal(made.res.status, 201);
  manager = await app.tokenFor('keeper@example.test', 'keeper');
});
test.after(() => app.close());

const post = (body, token = admin) => app.call('POST', '/admin/roles', { token, body });

test('list, permissions, create and delete a role, with the audit events', async () => {
  const created = await post({ name: 'reader', description: 'reads', permissions: ['diagram:read'] });
  assert.equal(created.res.status, 201);
  assert.equal(created.res.headers.get('location'), `/admin/roles/${created.body.id}`);
  const list = await app.call('GET', '/admin/roles', { token: admin });
  assert.equal(list.body.find((r) => r.name === 'reader').users, 0);
  assert.equal(list.body.find((r) => r.name === 'keeper').users, 1);
  const permissions = await app.call('GET', '/admin/permissions', { token: admin });
  assert.ok(permissions.body.some((p) => p.name === 'audit:read' && p.description));
  assert.equal((await app.call('DELETE', `/admin/roles/${created.body.id}`, { token: admin })).res.status, 204);
  const events = await app.call('GET', '/admin/audit?type=role_deleted', { token: admin });
  assert.equal(events.body[0].detail, 'reader');
});

test('role errors: taken name, foreign permission, missing, built in, in use, no right', async () => {
  assert.equal((await post({ name: 'keeper', permissions: [] })).res.status, 409);
  assert.equal((await post({ name: 'thief', permissions: ['user:delete'] }, manager)).res.status, 403);
  assert.equal((await post({ name: 'x', permissions: [] }, user)).res.status, 403);
  assert.equal((await app.call('DELETE', '/admin/roles/99999', { token: admin })).res.status, 404);
  const { body } = await app.call('GET', '/admin/roles', { token: admin });
  assert.equal((await app.call('DELETE', `/admin/roles/${body.find((r) => r.name === 'user').id}`, { token: admin })).res.status, 409);
  assert.equal((await app.call('DELETE', `/admin/roles/${body.find((r) => r.name === 'keeper').id}`, { token: admin })).res.status, 409);
});

test('role data is validated', async () => {
  const bad = [
    [{ name: 'Bad Name', permissions: [] }, 'name'],
    [{ name: 5, permissions: [] }, 'name'],
    [{ name: 'ok', description: 'x'.repeat(201), permissions: [] }, 'description'],
    [{ name: 'ok', description: 'a\u0000', permissions: [] }, 'description'],
    [{ name: 'ok', description: 7, permissions: [] }, 'description'],
    [{ name: 'ok' }, 'permissions'],
    [{ name: 'ok', permissions: Array(50).fill('diagram:read') }, 'permissions'],
    [{ name: 'ok', permissions: ['nope'] }, 'permissions'],
    [{ name: 'ok', permissions: [1] }, 'permissions'],
    [{ name: 'ok', permissions: ['diagram:read', 'diagram:read'] }, 'permissions'],
  ];
  for (const [body, field] of bad) {
    const answer = await post(body);
    assert.equal(answer.res.status, 400, JSON.stringify(body));
    assert.equal(answer.body.details[0].field, field);
  }
  assert.equal((await post(['x'])).res.status, 400);
});

test('audit trail: paging, filters and bad parameters', async () => {
  const get = (query) => app.call('GET', `/admin/audit${query}`, { token: admin });
  const page = await get('?limit=1&offset=1');
  assert.equal(page.body.length, 1);
  assert.ok(Number(page.res.headers.get('x-total-count')) > 1);
  const mine = await app.models.User.findOne({ where: { email: 'plain@example.test' } });
  assert.ok((await get(`?userId=${mine.id}`)).body.every((event) => event.userId === mine.id));
  for (const query of ['?limit=0', '?limit=-1', '?limit=abc', '?offset=1.5', '?type=BAD', '?type=a&type=b', '?userId=x']) {
    assert.equal((await get(query)).res.status, 400, query);
  }
});
