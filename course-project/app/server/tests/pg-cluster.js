const { execFileSync } = require('node:child_process');
const { existsSync, mkdtempSync, rmSync } = require('node:fs');
const net = require('node:net');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { Client } = require('pg');

const labDir = resolve(__dirname, '..');
const cli = require.resolve('sequelize-cli/lib/sequelize');
const exe = process.platform === 'win32' ? '.exe' : '';
const BIN_CANDIDATES = [
  'C:/Program Files/PostgreSQL/16/bin',
  '/usr/lib/postgresql/16/bin',
  '/usr/local/opt/postgresql@16/bin',
  '/opt/homebrew/opt/postgresql@16/bin',
];

const freePort = () =>
  new Promise((resolvePort, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolvePort(port));
    });
  });

const findBin = () => {
  const dir = [process.env.PG_BIN, ...BIN_CANDIDATES].find((candidate) => candidate && existsSync(join(candidate, `initdb${exe}`)));
  if (!dir) throw new Error('PostgreSQL 16 was not found: set PG_BIN to its bin folder or DWH_TEST_DATABASE_URL to a server');
  return dir;
};

const startTemporaryServer = async () => {
  const bin = findBin();
  const dir = mkdtempSync(join(tmpdir(), 'dslkit-pg-'));
  const data = join(dir, 'data');
  const port = await freePort();
  execFileSync(join(bin, `initdb${exe}`), ['-D', data, '-U', 'postgres', '--auth=trust', '-E', 'UTF8'], { stdio: 'ignore' });
  execFileSync(
    join(bin, `pg_ctl${exe}`),
    ['start', '-w', '-D', data, '-l', join(dir, 'log.txt'), '-o', `-p ${port} -c listen_addresses=127.0.0.1 -c fsync=off`],
    { stdio: 'ignore' },
  );
  return {
    adminUrl: `postgres://postgres@127.0.0.1:${port}/postgres`,
    stop: () => {
      execFileSync(join(bin, `pg_ctl${exe}`), ['stop', '-m', 'immediate', '-D', data], { stdio: 'ignore' });
      rmSync(dir, { recursive: true, force: true });
    },
  };
};

const withDatabase = (adminUrl, name) => {
  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  return url.toString();
};

const createPostgres = async () => {
  const external = process.env.DWH_TEST_DATABASE_URL;
  const server = external ? { adminUrl: external, stop: () => {} } : await startTemporaryServer();
  let counter = 0;

  const run = async (sql) => {
    const admin = new Client({ connectionString: server.adminUrl });
    await admin.connect();
    try {
      await admin.query(sql);
    } finally {
      await admin.end();
    }
  };

  let template = null;
  const buildTemplate = async () => {
    const name = `dslkit_template_${process.pid}`;
    await run(`CREATE DATABASE ${name}`);
    const env = { ...process.env, DATABASE_URL: withDatabase(server.adminUrl, name), SQLITE_STORAGE: '', DATABASE_SSL: '', NODE_ENV: 'development' };
    execFileSync(process.execPath, [cli, 'db:migrate'], { cwd: labDir, env, stdio: 'ignore' });
    return name;
  };

  const newDatabase = async () => {
    counter += 1;
    template ??= buildTemplate();
    const source = await template;
    const name = `dslkit_test_${process.pid}_${counter}`;
    await run(`CREATE DATABASE ${name} TEMPLATE ${source}`);
    return { url: withDatabase(server.adminUrl, name), name };
  };

  const dropDatabase = ({ name }) => run(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);

  const version = async () => {
    const admin = new Client({ connectionString: server.adminUrl });
    await admin.connect();
    const { rows } = await admin.query('SHOW server_version');
    await admin.end();
    return rows[0].server_version;
  };

  return {
    newDatabase,
    dropDatabase,
    version,
    stop: async () => {
      if (template) await run(`DROP DATABASE IF EXISTS dslkit_template_${process.pid}`);
      server.stop();
    },
  };
};

module.exports = { createPostgres };
