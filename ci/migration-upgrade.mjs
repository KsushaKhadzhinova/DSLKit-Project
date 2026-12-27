// Upgrade check of the server database: a database built by the previous code, with data in it, takes the new migrations.
// Usage: node ci/migration-upgrade.mjs server/.upgrade-base   (a copy of server/src, server/migrations and server/limits.json
// of the base commit, inside server/ so that it finds server/node_modules).
// TEST_PG_URL (the URL of an admin database, a throw-away one is created next to it) is required.
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const head = resolve('server');
const base = resolve(process.argv[2] || join(head, '.upgrade-base'));
const require = createRequire(join(head, 'package.json'));
const load = (root) => ({
  ...require(join(root, 'src', 'config.js')),
  ...require(join(root, 'src', 'db.js')),
  ...require(join(root, 'src', 'migrate.js')),
});
const read = (file) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');

// Production never runs an applied file again, so editing or removing one silently does nothing there.
const changed = readdirSync(join(base, 'migrations')).filter((file) => {
  try {
    return read(join(base, 'migrations', file)) !== read(join(head, 'migrations', file));
  } catch {
    return true;
  }
});
if (changed.length) {
  console.error(`Applied migrations must not change, add a new one instead: ${changed.join(', ')}`);
  process.exit(1);
}

const temp = mkdtempSync(join(tmpdir(), 'upgrade-'));
if (!process.env.TEST_PG_URL) {
  console.error('TEST_PG_URL is required: PostgreSQL is the only database');
  process.exit(1);
}
let env;
let admin;
let database;
{
  const { Client } = require('pg');
  admin = new Client({ connectionString: process.env.TEST_PG_URL });
  await admin.connect();
  database = `upgrade_${randomBytes(6).toString('hex')}`;
  await admin.query(`CREATE DATABASE ${database}`);
  const url = new URL(process.env.TEST_PG_URL);
  url.pathname = `/${database}`;
  // DB_DIALECT is read by the previous version of the code, the current one ignores it.
  env = { DB_DIALECT: 'postgres', DATABASE_URL: url.href };
}

const opened = [];
async function open(code) {
  const config = code.loadConfig({ NODE_ENV: 'test', JWT_SECRET: randomBytes(32).toString('hex'), BCRYPT_ROUNDS: '4', DB_SYNC: 'false', ...env });
  const db = await code.createDatabase(config);
  opened.push(db.sequelize);
  return db;
}

try {
  const oldCode = load(base);
  const before = await open(oldCode);
  const first = await oldCode.runMigrations(before.sequelize);
  const user = await before.User.create({ email: 'upgrade@example.test', passwordHash: 'x', displayName: 'Upgrade' });
  await before.Project.create({ title: 'Before the upgrade', notation: 'flowchart', ownerId: user.id });

  const newCode = load(head);
  const after = await open(newCode);
  const added = await newCode.runMigrations(after.sequelize);
  // Reading through the new models selects every column they declare, so a column without a migration fails here.
  for (const [name, model] of Object.entries(after))
    if (typeof model?.findAll === 'function') await model.findAll({ limit: 1 }).catch((e) => Promise.reject(new Error(`${name}: ${e.message}`)));
  if ((await after.User.count()) !== 1 || (await after.Project.count()) !== 1) throw new Error('the rows of the old database are gone');
  const again = await newCode.runMigrations(after.sequelize);
  if (again.length) throw new Error(`a second start applied ${again.join(', ')} again`);
  console.log(`${env.DB_DIALECT}: ${first.length} old migrations, then ${added.length} new (${added.join(', ') || 'none'}); data kept.`);
} finally {
  // Closed here also after a failure: an open file cannot be removed on Windows, and that error would hide the real one.
  await Promise.all(opened.map((sequelize) => sequelize.close().catch(() => {})));
  if (admin) {
    await admin.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
    await admin.end();
  }
  rmSync(temp, { recursive: true, force: true });
}
