'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('../src/config');
const { createDatabase } = require('../src/db');
const { runMigrations } = require('../src/migrate');
const { randomSecret, pgDatabase } = require('./helpers');

const config = (url, dbSync) => loadConfig({ NODE_ENV: 'test', DATABASE_URL: url, JWT_SECRET: randomSecret(), BCRYPT_ROUNDS: '4', DB_SYNC: String(dbSync) });
// A throw-away PostgreSQL database for one test.
async function open(dbSync) {
  const pg = await pgDatabase();
  const db = await createDatabase(config(pg.url, dbSync));
  return {
    db,
    done: async () => {
      await db.sequelize.close();
      await pg.drop();
    },
  };
}
const MIGRATIONS = fs
  .readdirSync(path.join(__dirname, '..', 'migrations'))
  .sort()
  .map((f) => f.replace(/\.js$/, ''));
const TABLES = [
  'users',
  'email_confirmations',
  'projects',
  'project_members',
  'project_invitations',
  'project_audit_log',
  'refresh_tokens',
  'request_logs',
  'project_versions',
  'waitlist_requests',
  'password_resets',
  'billing_events',
  'lesson_progress',
  'rate_limits',
  'jobs',
];

async function shape(sequelize) {
  const q = sequelize.getQueryInterface();
  const out = {};
  for (const t of TABLES) {
    const cols = await q.describeTable(t);
    out[t] = Object.fromEntries(
      Object.entries(cols).map(([name, c]) => [
        name,
        { type: c.type.replace(/s+/g, ' ').toUpperCase(), allowNull: c.primaryKey ? false : c.allowNull, primaryKey: c.primaryKey },
      ]),
    );
  }
  return out;
}

test('the migration builds exactly the schema the models describe', async () => {
  const synced = await open(true);
  const migrated = await open(false);
  assert.deepEqual(await migrated.db.sequelize.getQueryInterface().showAllTables(), []);
  assert.deepEqual(await runMigrations(migrated.db.sequelize), MIGRATIONS);
  assert.deepEqual(await runMigrations(migrated.db.sequelize), []);
  assert.deepEqual(await shape(migrated.db.sequelize), await shape(synced.db.sequelize));
  await synced.done();
  await migrated.done();
});

test('migrations run once, and a migrated database is usable by the models', async () => {
  const { db, done } = await open(false);
  await runMigrations(db.sequelize);
  assert.deepEqual(await runMigrations(db.sequelize), []);
  const u = await db.User.create({ email: 'a@example.test', passwordHash: 'x', displayName: 'Ж' });
  const p = await db.Project.create({ title: 'T', notation: 'n', ownerId: u.id });
  assert.equal(p.searchText, 't ');
  await u.destroy();
  assert.equal(await db.Project.count(), 0, 'cascade from the migrated foreign key');
  await done();
});

test('migration 007 rebuilds the search text left behind by the repairs of 005-006', async () => {
  const { db, done } = await open(false);
  await runMigrations(db.sequelize);
  const q = db.sequelize;
  await q.query(`INSERT INTO users (id, email, "passwordHash", "displayName", role, "failedAttempts", "searchText", "createdAt", "updatedAt")
    VALUES ('00000000-0000-4000-8000-000000000001', 'old@example.test', 'x', 'user', 'user', 0, ' old@example.test', now(), now())`);
  const { up } = require('../migrations/007-search-text-refresh');
  await up(q.getQueryInterface(), null);
  const u = await db.User.findOne({ where: { email: 'old@example.test' } });
  assert.equal(u.searchText, 'user old@example.test');
  await done();
});

test('migration 014 turns the read/write access of existing members into roles', async () => {
  const old = fs.mkdtempSync(path.join(__dirname, '..', 'mig-tmp-'));
  const dir = path.join(__dirname, '..', 'migrations');
  for (const f of fs.readdirSync(dir).filter((n) => n < '014')) fs.copyFileSync(path.join(dir, f), path.join(old, f));
  const pg = await pgDatabase();
  const db = await createDatabase(config(pg.url, false));
  await runMigrations(db.sequelize, old);
  const now = new Date().toISOString();
  const sql = (text, replacements) => db.sequelize.query(text, { replacements });
  const user = (n) => `00000000-0000-4000-8000-00000000000${n}`;
  for (const n of [1, 2, 3]) {
    await sql(
      `INSERT INTO users (id, email, "passwordHash", "displayName", role, "failedAttempts", "searchText", "createdAt", "updatedAt") VALUES (:id, :email, 'x', 'U', 'user', 0, '', :now, :now)`,
      { id: user(n), email: `m${n}@example.test`, now },
    );
  }
  await sql(
    `INSERT INTO projects (id, title, description, notation, source, visibility, "searchText", "ownerId", rev, "createdAt", "updatedAt") VALUES (:id, 'T', '', 'n', '', 'private', '', :owner, 1, :now, :now)`,
    { id: user(9), owner: user(1), now },
  );
  for (const [n, access] of [
    [2, 'read'],
    [3, 'write'],
  ])
    await sql(`INSERT INTO project_members ("projectId", "userId", access, "createdAt", "updatedAt") VALUES (:p, :u, :access, :now, :now)`, {
      p: user(9),
      u: user(n),
      access,
      now,
    });
  assert.deepEqual(
    await runMigrations(db.sequelize),
    MIGRATIONS.filter((n) => n >= '014'),
  );
  const rows = await db.ProjectMember.findAll({ order: [['userId', 'ASC']] });
  assert.deepEqual(
    rows.map((m) => [m.access, m.role]),
    [
      ['read', 'viewer'],
      ['write', 'editor'],
    ],
  );
  await db.sequelize.close();
  await pg.drop();
  fs.rmSync(old, { recursive: true, force: true });
});
