const { readdirSync, readFileSync } = require('node:fs');
const { join } = require('node:path');

const SQL_DIR = join(__dirname, 'sql');
const LOCK_KEY = 726001;

const applyMigrations = async (pool, dir = SQL_DIR) => {
  const files = readdirSync(dir)
    .filter((name) => name.endsWith('.sql'))
    .sort();
  const client = await pool.connect();
  const applied = [];
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
    await client.query('CREATE SCHEMA IF NOT EXISTS dwh');
    await client.query('CREATE TABLE IF NOT EXISTS dwh.schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    const done = new Set((await client.query('SELECT name FROM dwh.schema_migrations')).rows.map((row) => row.name));
    for (const name of files.filter((file) => !done.has(file))) {
      try {
        await client.query('BEGIN');
        await client.query(readFileSync(join(dir, name), 'utf8'));
        await client.query('INSERT INTO dwh.schema_migrations (name) VALUES ($1)', [name]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
      applied.push(name);
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]);
    client.release();
  }
  return applied;
};

const dropDwh = (pool) => pool.query('DROP SCHEMA IF EXISTS dwh CASCADE');

module.exports = { applyMigrations, dropDwh, SQL_DIR };
