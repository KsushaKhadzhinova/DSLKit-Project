const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createTempDatabase } = require('./helpers');
const { createModels } = require('../src/models');
const { errorHandler } = require('../src/middleware/error-handler');
const migration = require('../migrations/20261205000009-add-integrity-constraints');

const db = createTempDatabase();
let sequelize;
before(() => {
  db.cli('db:migrate');
  ({ sequelize } = createModels({ dialect: 'sqlite', storage: db.storage, logging: false }));
});
after(async () => {
  await sequelize.close();
  db.cleanup();
});

const NOW = '2026-12-05 10:00:00';
const insert = (table, row) => {
  const full = { createdAt: NOW, updatedAt: NOW, ...row };
  const names = Object.keys(full);
  return sequelize.query(`INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`, { replacements: Object.values(full) });
};
const failure = (promise) =>
  promise.then(
    () => assert.fail('accepted'),
    (error) => error,
  );
const log = (over) => insert('RequestLogs', { method: 'GET', path: '/', ip: '::1', status: 200, ...over });

test('each rule is enforced by the database itself and answers 400', async (t) => {
  const [[role]] = await sequelize.query("SELECT id FROM Roles WHERE name = 'user'");
  await insert('Users', { email: 'a@b.c', passwordHash: 'h', roleId: role.id });
  const [[user]] = await sequelize.query('SELECT id FROM Users');
  const userId = user.id;
  const diagram = (over) => insert('Diagrams', { title: 't', notation: 'UML', sourceCode: 's', ownerId: userId, ...over });
  const token = (over) => insert('RefreshTokens', { userId, familyId: 'f', tokenHash: 'h', familyStartedAt: NOW, expiresAt: NOW, ...over });
  const cases = {
    diagrams_sourceCode_length: () => diagram({ sourceCode: 'x'.repeat(10001) }),
    diagrams_dates_order: () => diagram({ updatedAt: '2026-12-04 10:00:00' }),
    roles_name_not_blank: () => insert('Roles', { name: ' ' }),
    roles_name_length: () => insert('Roles', { name: 'x'.repeat(31) }),
    role_permissions_permission_not_blank: () => insert('RolePermissions', { roleId: role.id, permission: ' ' }),
    refresh_tokens_family_not_blank: () => token({ familyId: '' }),
    refresh_tokens_hash_not_blank: () => token({ tokenHash: ' ' }),
    recovery_codes_hash_not_blank: () => insert('RecoveryCodes', { userId, codeHash: '' }),
    password_resets_hash_not_blank: () => insert('PasswordResets', { userId, tokenHash: '', expiresAt: NOW }),
    audit_events_type_not_blank: () => insert('AuditEvents', { type: ' ' }),
    request_logs_method_not_blank: () => log({ method: '' }),
    request_logs_path_not_blank: () => log({ path: ' ' }),
    request_logs_ip_not_blank: () => log({ ip: '' }),
    request_logs_status_range: () => log({ status: 99 }),
  };
  for (const [name, run] of Object.entries(cases)) {
    await t.test(name, async () => {
      const error = await failure(run());
      assert.match(error.original.message, new RegExp(name));
      const res = { locals: {}, set() {}, status: (code) => ((res.code = code), res), json: (body) => (res.body = body) };
      errorHandler(error, { accepts: () => 'json' }, res, () => {});
      assert.equal(res.code, 400);
      assert.equal(res.body.error, 'Value breaks a rule of the database');
    });
  }
});

test('the migration is reversible and refuses to run over broken rows', async () => {
  await migration.down(sequelize.getQueryInterface());
  await log({ status: 700 });
  await assert.rejects(migration.up(sequelize.getQueryInterface()), /request_logs_status_range/);
  await sequelize.query('DELETE FROM RequestLogs');
  await migration.up(sequelize.getQueryInterface());
  await assert.rejects(log({ status: 700 }), /./);
});
