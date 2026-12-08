const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, writeFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { Pool } = require('pg');
const { createPostgres } = require('./pg-cluster');
const { applyMigrations, dropDwh } = require('../src/dwh/migrate');
const { runEtl, LOCK_KEY } = require('../src/dwh/etl');
const { startDwh, poolOptions } = require('../src/dwh');
const { NOTATIONS } = require('../src/models/diagram.constants');

const SETTINGS = { windowDays: 7, retentionDays: 30 };
const DAY = 24 * 60 * 60 * 1000;
const ago = (days) => new Date(Date.now() - days * DAY);
const SECRETS = [
  'secret-alice@example.test',
  'secret-bob@example.test',
  'Quarterly Process Map',
  'digraph hidden_source',
  'private comment text',
  '203.0.113.77',
  '/secret/path',
];
const FORBIDDEN_COLUMNS = /email|name|title|source|text|path|ip|password|hash|owner_id|user_id|author/i;

let pg;
const databases = [];

test.before(async () => {
  pg = await createPostgres();
});

test.after(async () => {
  for (const database of databases) await pg.dropDatabase(database);
  await pg.stop();
});

const open = async () => {
  const database = await pg.newDatabase();
  databases.push(database);
  const pool = new Pool({ connectionString: database.url, max: 4 });
  return { pool, database };
};

const seed = async (pool) => {
  const user = async (email, createdAt) =>
    (
      await pool.query('INSERT INTO public."Users" (email, "passwordHash", role, "createdAt", "updatedAt") VALUES ($1, $2, $3, $4, $4) RETURNING id', [
        email,
        'x',
        'user',
        createdAt,
      ])
    ).rows[0].id;
  const diagram = async (ownerId, notation, createdAt, title = 'Quarterly Process Map') =>
    (
      await pool.query(
        'INSERT INTO public."Diagrams" (title, notation, "sourceCode", priority, "ownerId", "createdAt", "updatedAt") VALUES ($1, $2, $3, $4, $5, $6, $6) RETURNING id',
        [title, notation, 'digraph hidden_source {}', 'normal', ownerId, createdAt],
      )
    ).rows[0].id;
  const comment = (diagramId, authorId, createdAt) =>
    pool.query('INSERT INTO public."Comments" ("diagramId", "authorId", text, "createdAt", "updatedAt") VALUES ($1, $2, $3, $4, $4)', [
      diagramId,
      authorId,
      'private comment text',
      createdAt,
    ]);
  const request = (status, createdAt) =>
    pool.query('INSERT INTO public."RequestLogs" (method, path, ip, status, "createdAt", "updatedAt") VALUES ($1, $2, $3, $4, $5, $5)', [
      'GET',
      '/secret/path',
      '203.0.113.77',
      status,
      createdAt,
    ]);

  const alice = await user('secret-alice@example.test', ago(3));
  const bob = await user('secret-bob@example.test', ago(3));
  const carol = await user('carol@example.test', ago(40));
  await user('dave@example.test', ago(0));
  const first = await diagram(alice, 'UML', ago(2));
  await diagram(alice, 'UML', ago(2));
  await diagram(alice, 'BPMN', ago(2));
  await diagram(bob, 'ERD', ago(2));
  for (let index = 0; index < 10; index += 1) await diagram(carol, 'Petri', ago(40));
  await comment(first, bob, ago(1));
  await comment(first, alice, ago(1));
  for (const status of [200, 200, 404, 500, 302, null]) await request(status, ago(0));
  await request(200, ago(45));
  return { alice, bob, carol };
};

const snapshot = async (pool) => {
  const out = {};
  for (const table of [
    'dim_date',
    'dim_notation',
    'dim_user_bucket',
    'fact_diagrams_daily',
    'fact_comments_daily',
    'fact_registrations_daily',
    'fact_requests_daily',
  ]) {
    const { rows } = await pool.query(`SELECT * FROM dwh.${table} ORDER BY 1, 2`);
    out[table] = rows.map(({ loaded_at: _ignored, ...rest }) => rest);
  }
  return out;
};

const key = (days) => Number(ago(days).toISOString().slice(0, 10).replaceAll('-', ''));

test('migrations build the separate dwh schema once, record themselves and roll back a broken file', async () => {
  const { pool } = await open();
  try {
    assert.deepEqual(await applyMigrations(pool), ['001-star-schema.sql']);
    assert.deepEqual(await applyMigrations(pool), []);
    const tables = (await pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'dwh' ORDER BY 1")).rows.map(
      (row) => row.table_name,
    );
    assert.deepEqual(tables, [
      'dim_date',
      'dim_notation',
      'dim_user_bucket',
      'etl_runs',
      'fact_comments_daily',
      'fact_diagrams_daily',
      'fact_registrations_daily',
      'fact_requests_daily',
      'schema_migrations',
    ]);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM dwh.dim_user_bucket')).rows[0].n, 4);
    assert.match(await pg.version(), /^16\./);

    const dir = mkdtempSync(join(tmpdir(), 'dwh-sql-'));
    writeFileSync(join(dir, '001-ok.sql'), 'CREATE TABLE dwh.extra_ok (id integer);');
    writeFileSync(join(dir, '002-broken.sql'), 'CREATE TABLE dwh.extra_half (id integer); SELECT nope FROM nowhere;');
    writeFileSync(join(dir, 'notes.txt'), 'ignored');
    await assert.rejects(applyMigrations(pool, dir), /nowhere/);
    rmSync(dir, { recursive: true, force: true });
    const names = (await pool.query('SELECT name FROM dwh.schema_migrations ORDER BY 1')).rows.map((row) => row.name);
    assert.deepEqual(names, ['001-ok.sql', '001-star-schema.sql']);
    assert.equal((await pool.query("SELECT to_regclass('dwh.extra_half') AS t")).rows[0].t, null);

    await dropDwh(pool);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM information_schema.schemata WHERE schema_name = 'dwh'")).rows[0].n, 0);
    assert.equal(
      (await pool.query("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'Users'")).rows[0].n,
      1,
    );
  } finally {
    await pool.end();
  }
});

test('the full load fills the dimensions and the facts with the right counts', async () => {
  const { pool } = await open();
  try {
    await applyMigrations(pool);
    await seed(pool);
    const result = await runEtl(pool, SETTINGS);
    assert.equal(result.status, 'success');
    assert.equal(result.mode, 'full');

    const notations = (await pool.query('SELECT notation FROM dwh.dim_notation ORDER BY notation_key')).rows.map((row) => row.notation);
    assert.deepEqual(notations, NOTATIONS);

    const dates = (
      await pool.query('SELECT full_date::text AS d, iso_day_of_week AS dow, is_weekend AS w, quarter AS q FROM dwh.dim_date WHERE date_key = $1', [key(2)])
    ).rows[0];
    const day = ago(2);
    const isoDow = day.getUTCDay() === 0 ? 7 : day.getUTCDay();
    assert.equal(dates.d, day.toISOString().slice(0, 10));
    assert.equal(dates.dow, isoDow);
    assert.equal(dates.w, isoDow >= 6);
    assert.equal(dates.q, Math.floor(day.getUTCMonth() / 3) + 1);
    assert.ok((await pool.query('SELECT count(*)::int AS n FROM dwh.dim_date')).rows[0].n >= 41);

    const diagrams = (
      await pool.query(
        'SELECT d.date_key, n.notation, b.label, f.diagrams_created FROM dwh.fact_diagrams_daily f JOIN dwh.dim_date d USING (date_key) JOIN dwh.dim_notation n USING (notation_key) JOIN dwh.dim_user_bucket b ON b.bucket_key = f.owner_bucket_key ORDER BY 1, 2',
      )
    ).rows;
    assert.deepEqual(
      diagrams.map((row) => [row.date_key, row.notation, row.label, row.diagrams_created]),
      [
        [key(40), 'Petri', '10+ diagrams', 10],
        [key(2), 'BPMN', '3-9 diagrams', 1],
        [key(2), 'ERD', '1-2 diagrams', 1],
        [key(2), 'UML', '3-9 diagrams', 2],
      ].sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1])),
    );

    const comments = (await pool.query('SELECT date_key, notation_key, comments_created FROM dwh.fact_comments_daily')).rows;
    assert.deepEqual(comments, [{ date_key: key(1), notation_key: 1, comments_created: 2 }]);

    const registrations = (await pool.query('SELECT date_key, user_bucket_key AS b, users_registered AS n FROM dwh.fact_registrations_daily ORDER BY 1, 2'))
      .rows;
    assert.deepEqual(
      registrations,
      [
        { date_key: key(40), b: 4, n: 1 },
        { date_key: key(3), b: 2, n: 1 },
        { date_key: key(3), b: 3, n: 1 },
        { date_key: key(0), b: 1, n: 1 },
      ].sort((a, b) => a.date_key - b.date_key || a.b - b.b),
    );

    const requests = (await pool.query('SELECT status_class AS s, requests AS n FROM dwh.fact_requests_daily ORDER BY 1')).rows;
    assert.deepEqual(requests, [
      { s: '2xx', n: 2 },
      { s: '3xx', n: 1 },
      { s: '4xx', n: 1 },
      { s: '5xx', n: 1 },
      { s: 'unknown', n: 1 },
    ]);

    const run = (await pool.query('SELECT status, mode, rows_loaded, error_code FROM dwh.etl_runs')).rows;
    assert.deepEqual(run, [{ status: 'success', mode: 'full', rows_loaded: 14, error_code: null }]);
  } finally {
    await pool.end();
  }
});

test('running the load again changes nothing, and a window load follows the new state of the source', async () => {
  const { pool } = await open();
  try {
    await applyMigrations(pool);
    const { bob } = await seed(pool);
    await runEtl(pool, SETTINGS);
    const first = await snapshot(pool);

    const again = await runEtl(pool, SETTINGS);
    assert.equal(again.mode, 'window');
    assert.deepEqual(await snapshot(pool), first);
    const third = await runEtl(pool, { ...SETTINGS, windowDays: 0 });
    assert.equal(third.mode, 'full');
    assert.deepEqual(await snapshot(pool), first);

    for (let index = 0; index < 2; index += 1)
      await pool.query(
        'INSERT INTO public."Diagrams" (title, notation, "sourceCode", priority, "ownerId", "createdAt", "updatedAt") VALUES ($1, $2, $3, $4, $5, now(), now())',
        ['t', 'DFD', 's', 'normal', bob],
      );
    await pool.query('DELETE FROM public."RequestLogs" WHERE status = 404');
    await runEtl(pool, SETTINGS);
    const diagrams = (
      await pool.query(
        'SELECT n.notation, f.owner_bucket_key AS b, f.diagrams_created AS n FROM dwh.fact_diagrams_daily f JOIN dwh.dim_notation n USING (notation_key) WHERE f.date_key >= $1 ORDER BY 1',
        [key(2)],
      )
    ).rows;
    assert.deepEqual(diagrams, [
      { notation: 'BPMN', b: 3, n: 1 },
      { notation: 'DFD', b: 3, n: 2 },
      { notation: 'ERD', b: 3, n: 1 },
      { notation: 'UML', b: 3, n: 2 },
    ]);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM dwh.fact_requests_daily WHERE status_class = '4xx'")).rows[0].n, 0);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM dwh.etl_runs WHERE status = $1', ['success'])).rows[0].n, 4);
  } finally {
    await pool.end();
  }
});

test('request counts older than the log retention are kept once loaded and never recomputed from a purged log', async () => {
  const { pool } = await open();
  try {
    await applyMigrations(pool);
    await pool.query('INSERT INTO public."RequestLogs" (method, path, ip, status, "createdAt", "updatedAt") VALUES ($1, $2, $3, $4, $5, $5)', [
      'GET',
      '/x',
      '1.1.1.1',
      200,
      ago(10),
    ]);
    await runEtl(pool, { ...SETTINGS, windowDays: 0 });
    assert.equal((await pool.query('SELECT sum(requests)::int AS n FROM dwh.fact_requests_daily')).rows[0].n, 1);
    await pool.query('DELETE FROM public."RequestLogs"');
    await runEtl(pool, SETTINGS);
    assert.equal((await pool.query('SELECT sum(requests)::int AS n FROM dwh.fact_requests_daily')).rows[0].n, 1);
    await runEtl(pool, { ...SETTINGS, windowDays: 0 });
    assert.equal((await pool.query('SELECT sum(requests)::int AS n FROM dwh.fact_requests_daily')).rows[0].n, 1);
  } finally {
    await pool.end();
  }
});

test('the schema holds aggregates only: no personal or project content', async () => {
  const { pool } = await open();
  try {
    await applyMigrations(pool);
    await seed(pool);
    await runEtl(pool, SETTINGS);
    const columns = (
      await pool.query("SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'dwh' AND table_name NOT IN ('schema_migrations')")
    ).rows;
    const suspicious = columns.filter((row) => FORBIDDEN_COLUMNS.test(row.column_name));
    assert.deepEqual(suspicious, []);
    const tables = (await pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'dwh'")).rows.map((row) => row.table_name);
    let dump = '';
    for (const table of tables) dump += JSON.stringify((await pool.query(`SELECT * FROM dwh.${table}`)).rows);
    for (const secret of SECRETS) assert.equal(dump.includes(secret), false, `${secret} leaked into the analytics schema`);
  } finally {
    await pool.end();
  }
});

test('a second load that meets the lock is skipped without touching the data', async () => {
  const { pool } = await open();
  const holder = await pool.connect();
  try {
    await applyMigrations(pool);
    await seed(pool);
    await runEtl(pool, SETTINGS);
    const before = await snapshot(pool);
    await holder.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
    const result = await runEtl(pool, SETTINGS);
    assert.deepEqual(result, { status: 'skipped', mode: 'window', rows: 0 });
    assert.deepEqual(await snapshot(pool), before);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM dwh.etl_runs')).rows[0].n, 1);
    await holder.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]);
    assert.equal((await runEtl(pool, SETTINGS)).status, 'success');
  } finally {
    holder.release();
    await pool.end();
  }
});

test('a failed load rolls back, records only an error code and the next load recovers', async () => {
  const { pool } = await open();
  try {
    await applyMigrations(pool);
    await seed(pool);
    await runEtl(pool, SETTINGS);
    const before = await snapshot(pool);
    await pool.query('ALTER TABLE public."Comments" RENAME TO "CommentsAway"');
    await assert.rejects(runEtl(pool, SETTINGS), (error) => error.code === '42P01');
    assert.deepEqual(await snapshot(pool), before);
    const failed = (await pool.query("SELECT status, mode, error_code, rows_loaded FROM dwh.etl_runs WHERE status = 'failed'")).rows;
    assert.deepEqual(failed, [{ status: 'failed', mode: 'window', error_code: '42P01', rows_loaded: 0 }]);
    await pool.query('ALTER TABLE public."CommentsAway" RENAME TO "Comments"');
    assert.equal((await runEtl(pool, SETTINGS)).status, 'success');
  } finally {
    await pool.end();
  }
});

test('an error without a code is recorded by its name', async () => {
  const calls = [];
  const client = {
    query: async (sql, params) => {
      calls.push([sql, params]);
      if (sql === 'BEGIN') throw new TypeError('boom');
      return { rows: [], rowCount: 0 };
    },
    release: () => calls.push(['release']),
  };
  await assert.rejects(runEtl({ connect: async () => client }, SETTINGS), TypeError);
  const insert = calls.find(([sql]) => String(sql).includes('INSERT INTO dwh.etl_runs'));
  assert.equal(insert[1][2], 'TypeError');
  assert.deepEqual(calls.at(-1), ['release']);
});

test('poolOptions refuses SQLite and passes the TLS options on', () => {
  assert.throws(() => poolOptions({ dialect: 'sqlite' }, {}), /needs PostgreSQL/);
  assert.deepEqual(poolOptions({ dialect: 'postgres', use_env_variable: 'DB' }, { DB: 'postgres://h/d' }), {
    connectionString: 'postgres://h/d',
    ssl: undefined,
    max: 2,
  });
  const ssl = { require: true, rejectUnauthorized: true };
  assert.equal(poolOptions({ dialect: 'postgres', use_env_variable: 'DB', dialectOptions: { ssl } }, { DB: 'x' }).ssl, ssl);
});

test('the analytics layer starts only when enabled, loads on a timer and stops with the server', async () => {
  const { pool, database } = await open();
  try {
    assert.equal(await startDwh({ env: {}, config: {} }), null);
    await assert.rejects(startDwh({ env: { DWH_ENABLED: 'true' }, config: { dialect: 'sqlite' } }), /needs PostgreSQL/);

    const config = { dialect: 'postgres', use_env_variable: 'DWH_TEST_URL' };
    const env = { DWH_ENABLED: 'true', DWH_TEST_URL: database.url, DWH_RUN_ON_START: 'false' };
    const lines = [];
    const logger = { log: (line) => lines.push(['log', line]), error: (...args) => lines.push(['error', ...args]) };
    const dwh = await startDwh({ env, config, logger });
    assert.equal(dwh.settings.intervalMinutes, 60);
    assert.equal(dwh.scheduler.isStarted(), true);
    await seed(pool);
    await dwh.scheduler.runNow();
    assert.equal(lines.at(-1)[0], 'log');
    assert.match(lines.at(-1)[1], /^Analytics load success: full, \d+ rows$/);

    await pool.query('ALTER TABLE public."Users" RENAME TO "UsersAway"');
    await dwh.scheduler.runNow();
    await pool.query('ALTER TABLE public."UsersAway" RENAME TO "Users"');
    assert.equal(lines.at(-1)[0], 'error');
    assert.equal(lines.at(-1)[1], 'Analytics load failed:');
    await dwh.stop();
    assert.equal(dwh.scheduler.isStarted(), false);

    const quiet = await startDwh({ env: { ...env, DWH_RUN_ON_START: 'true' }, config, logger, createPool: (options) => new Pool(options) });
    await quiet.scheduler.runNow();
    await quiet.stop();
  } finally {
    await pool.end();
  }
});
