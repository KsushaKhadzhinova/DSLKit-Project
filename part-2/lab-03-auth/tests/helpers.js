const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');

const labDir = resolve(__dirname, '..');
const cli = require.resolve('sequelize-cli/lib/sequelize');

// Creates a throwaway SQLite file and returns helpers to run the real sequelize-cli against it.
const createTempDatabase = ({ sqlite = false } = {}) => {
  const dir = mkdtempSync(join(tmpdir(), 'dslkit-lab2-'));
  const storage = join(dir, 'test.sqlite');
  // TEST_DATABASE_URL runs the same tests on PostgreSQL: every call gets its own new database on that server.
  const server = sqlite ? undefined : process.env.TEST_DATABASE_URL;
  const postgres = server ? server.replace(/\/[^/]*$/, `/lab3_${randomBytes(6).toString('hex')}`) : '';
  const env = {
    ...process.env,
    SQLITE_STORAGE: storage,
    DATABASE_URL: postgres,
    ADMIN_EMAIL: 'Root@Example.com',
    ADMIN_PASSWORD: 'seed password 1',
    DEMO_USER_PASSWORD: 'demo password 1',
  };
  const run = (...args) => execFileSync(process.execPath, [cli, ...args], { cwd: labDir, env, encoding: 'utf8' });
  if (postgres) {
    run('db:create');
    process.env.LAB3_TEST_URL = postgres;
  }
  return {
    storage,
    config: postgres ? { use_env_variable: 'LAB3_TEST_URL', dialect: 'postgres', logging: false } : { dialect: 'sqlite', storage, logging: false },
    url: postgres,
    cli: run,
    cleanup: () => {
      if (postgres) run('db:drop');
      rmSync(dir, { recursive: true, force: true });
    },
  };
};

module.exports = { createTempDatabase };
