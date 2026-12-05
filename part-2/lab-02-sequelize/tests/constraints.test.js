const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createTempDatabase } = require('./helpers');
const { createModels } = require('../src/models');
const { errorHandler } = require('../src/middleware/error-handler');
const migration = require('../migrations/20261205000006-add-integrity-constraints');

const db = createTempDatabase();
let models;
before(() => {
  db.cli('db:migrate');
  models = createModels({ dialect: 'sqlite', storage: db.storage, logging: false });
});
after(async () => {
  await models.sequelize.close();
  db.cleanup();
});

const run = (sql, replacements) => models.sequelize.query(sql, { replacements });
const NOW = '2026-12-05 10:00:00';
const diagram = (over) =>
  run("INSERT INTO Diagrams (title, notation, sourceCode, owner, createdAt, updatedAt) VALUES (:title, 'UML', :code, 'o', :created, :updated)", {
    title: 't',
    code: 's',
    created: NOW,
    updated: NOW,
    ...over,
  });
const project = (name, updated = NOW) => run('INSERT INTO Projects (name, createdAt, updatedAt) VALUES (:name, :now, :updated)', { name, now: NOW, updated });
const log = (over) =>
  run('INSERT INTO RequestLogs (method, path, ip, status, createdAt, updatedAt) VALUES (:method, :path, :ip, :status, :now, :now)', {
    method: 'GET',
    path: '/',
    ip: '::1',
    status: 200,
    now: NOW,
    ...over,
  });

const answerFor = (error) => {
  const res = { status: (code) => ((res.code = code), res), json: (body) => ((res.body = body), res) };
  errorHandler(error, {}, res, () => {});
  return res;
};

test('each rule is enforced by the database itself and answers 400', async (t) => {
  const cases = {
    diagrams_sourceCode_length: () => diagram({ code: 'x'.repeat(10001) }),
    diagrams_dates_order: () => diagram({ updated: '2026-12-04 10:00:00' }),
    projects_name_length: () => project('x'.repeat(81)),
    projects_dates_order: () => project('dates', '2026-12-04 10:00:00'),
    request_logs_method_not_blank: () => log({ method: '  ' }),
    request_logs_path_not_blank: () => log({ path: '' }),
    request_logs_ip_not_blank: () => log({ ip: ' ' }),
    request_logs_status_range: () => log({ status: 600 }),
  };
  for (const [name, insert] of Object.entries(cases)) {
    await t.test(name, async () => {
      const error = await insert().then(
        () => assert.fail('accepted'),
        (failure) => failure,
      );
      assert.match(error.original.message, new RegExp(name));
      assert.equal(answerFor(error).code, 400);
    });
  }
  await diagram({ code: 'x'.repeat(10000) });
  await log({ status: null });
  await assert.rejects(run('UPDATE RequestLogs SET status = 99'), /./);
});

test('project names differ by more than the letter case, a double answers 409', async () => {
  await project('Billing');
  const error = await project('billing').then(
    () => assert.fail('accepted'),
    (failure) => failure,
  );
  assert.equal(answerFor(error).code, 409);
});

test('the migration is reversible and refuses to run over broken rows', async () => {
  await migration.down(models.sequelize.getQueryInterface());
  await log({ status: 700 });
  await assert.rejects(migration.up(models.sequelize.getQueryInterface()), /request_logs_status_range/);
  await project('BILLING');
  await assert.rejects(migration.up(models.sequelize.getQueryInterface()), /projects_name_lower_unique/);
  await run('DELETE FROM RequestLogs');
  await run("DELETE FROM Projects WHERE name = 'BILLING'");
  await migration.up(models.sequelize.getQueryInterface());
  await assert.rejects(log({ status: 700 }), /./);
});
