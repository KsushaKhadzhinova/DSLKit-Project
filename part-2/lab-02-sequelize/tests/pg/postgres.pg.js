// Runs the main scenarios on a real PostgreSQL: PG_TEST_URL=postgres://user:password@127.0.0.1:port/database npm run test:pg
// The database is emptied by the test (all migrations are undone first), so point it at a throwaway one.
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { resolve } = require('node:path');
const { createApp } = require('../../src/app');
const { createModels } = require('../../src/models');

const url = process.env.PG_TEST_URL;
const labDir = resolve(__dirname, '..', '..');
const cli = (...args) =>
  execFileSync(process.execPath, [require.resolve('sequelize-cli/lib/sequelize'), ...args], {
    cwd: labDir,
    env: { ...process.env, DATABASE_URL: url, DATABASE_SSL: '', SQLITE_STORAGE: '', NODE_ENV: 'test' },
    encoding: 'utf8',
  });

test('PostgreSQL: migrations, seeds, CRUD, relation, conflicts and a broken request log', async (t) => {
  assert.ok(url, 'set PG_TEST_URL to a throwaway PostgreSQL database');
  cli('db:migrate:undo:all');
  cli('db:migrate');
  cli('db:migrate:undo:all');
  cli('db:migrate');
  cli('db:seed:all');
  cli('db:seed:all');
  process.env.DATABASE_URL = url;
  const models = createModels({ use_env_variable: 'DATABASE_URL', dialect: 'postgres', logging: false });
  const server = createApp(models, { limit: 1_000_000 }).listen(0);
  await new Promise((done) => server.once('listening', done));
  const send = async (method, path, body) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body && JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, headers: response.headers, body: text && JSON.parse(text) };
  };
  try {
    assert.equal(await models.Diagram.count(), 32, 'the second seed run adds nothing');
    assert.equal(await models.Project.count(), 4);
    assert.equal((await send('GET', '/health')).status, 200);

    const project = await send('POST', '/projects', { name: 'PG project' });
    assert.equal(project.status, 201);
    assert.equal((await send('POST', '/projects', { name: 'PG project' })).status, 409);

    const fields = { title: 'PG flow', notation: 'UML', sourceCode: 'a -> b', owner: 'tester', projectId: project.body.id };
    const created = await send('POST', '/diagrams', fields);
    assert.equal(created.status, 201);
    const path = `/diagrams/${created.body.id}`;
    assert.equal((await send('PUT', path, { ...fields, title: 'PG flow 2' })).body.title, 'PG flow 2');
    assert.equal((await send('PATCH', path, { priority: 'high' })).body.priority, 'high');
    assert.equal((await send('GET', `/projects/${project.body.id}/diagrams`)).body.length, 1);
    assert.equal((await send('GET', '/diagrams?q=pg%20flow&limit=1&sort=revision&order=desc')).headers.get('x-total-count'), '1');

    assert.equal((await send('POST', '/diagrams', { ...fields, title: '   ' })).status, 400);
    assert.equal((await send('POST', '/diagrams', { ...fields, projectId: 999999 })).status, 400);
    assert.equal((await send('POST', '/diagrams', { ...fields, revision: 1e300 })).status, 400);
    assert.equal((await send('GET', '/diagrams/2147483647')).status, 404);
    await assert.rejects(models.Diagram.create({ ...fields, revision: -1 }, { validate: false }), /check constraint/i);

    assert.equal((await send('DELETE', `/projects/${project.body.id}`)).status, 204);
    assert.equal((await send('GET', path)).body.projectId, null, 'ON DELETE SET NULL');

    assert.ok((await models.RequestLog.count()) > 0);
    await models.sequelize.getQueryInterface().dropTable('RequestLogs');
    t.mock.method(console, 'error', () => {});
    assert.equal((await send('DELETE', path)).status, 500);
    assert.ok(await models.Diagram.findByPk(created.body.id), 'the unlogged action must not happen');
  } finally {
    server.close();
    await models.sequelize.close();
    // RequestLogs was dropped by hand, create it empty so that undo:all can drop it again.
    await createModels({ use_env_variable: 'DATABASE_URL', dialect: 'postgres', logging: false }).RequestLog.sync();
    cli('db:migrate:undo:all');
  }
});
