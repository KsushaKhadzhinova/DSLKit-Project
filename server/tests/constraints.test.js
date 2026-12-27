'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('../src/config');
const { createDatabase } = require('../src/db');
const { runMigrations } = require('../src/migrate');
const { randomSecret, pgDatabase } = require('./helpers');

const config = (url) => loadConfig({ NODE_ENV: 'test', DATABASE_URL: url, JWT_SECRET: randomSecret(), BCRYPT_ROUNDS: '4', DB_SYNC: 'false' });

test('the database refuses values outside the rules (migration 006)', async () => {
  const pg = await pgDatabase();
  const db = await createDatabase(config(pg.url));
  await runMigrations(db.sequelize);
  const sql = (text) => db.sequelize.query(text);
  const user = await db.User.create({ email: 'c@example.test', passwordHash: 'x', displayName: 'C' });
  const project = await db.Project.create({ title: 'T', notation: 'n', ownerId: user.id });
  const bad = [
    `UPDATE users SET role = 'superuser' WHERE id = '${user.id}'`,
    `UPDATE users SET "failedAttempts" = -5 WHERE id = '${user.id}'`,
    `UPDATE users SET "displayName" = '  ' WHERE id = '${user.id}'`,
    `UPDATE projects SET visibility = 'weird' WHERE id = '${project.id}'`,
    `UPDATE projects SET rev = -3 WHERE id = '${project.id}'`,
    `UPDATE projects SET title = '' WHERE id = '${project.id}'`,
    `INSERT INTO project_members ("projectId", "userId", access, "createdAt", "updatedAt") VALUES ('${project.id}', '${user.id}', 'own', now(), now())`,
    `INSERT INTO project_members ("projectId", "userId", access, role, "createdAt", "updatedAt") VALUES ('${project.id}', '${user.id}', 'read', 'owner', now(), now())`,
    `INSERT INTO project_invitations (id, "projectId", "invitedById", email, role, "expiresAt", "createdAt", "updatedAt") VALUES ('${project.id}', '${project.id}', '${user.id}', 'e@example.test', 'owner', now(), now(), now())`,
  ];
  for (const text of bad) await assert.rejects(sql(text), (e) => /_valid/.test(`${e.message} ${e.parent?.message}`), text);
  await assert.rejects(db.User.create({ email: 'd@example.test', passwordHash: 'x', displayName: '', role: 'root' }));
  await db.User.update({ role: 'editor' }, { where: { id: user.id } });
  assert.equal((await db.User.findByPk(user.id)).role, 'editor');
  await db.sequelize.close();
  await pg.drop();
});
