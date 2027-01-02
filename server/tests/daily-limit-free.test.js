'use strict';
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startServer, validProject } = require('./helpers');

const limits = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'limits.json'), 'utf8'));

describe('the free daily limit of new diagrams is 5 (owner decision 2027-01-02)', () => {
  let s;
  before(async () => {
    s = await startServer({ limits: { projectsPerDay: limits.projectsPerDay } });
    s.clock.now = Date.now();
  });
  after(() => s.close());

  test('limits.json keeps 5 for Free and 100 for Pro', () => {
    assert.equal(limits.projectsPerDay, 5);
    assert.equal(limits.proProjectsPerDay, 100);
  });

  test('five diagrams are created and the sixth answers 429 daily_limit', async () => {
    const u = await s.signup();
    for (let i = 0; i < 5; i += 1) {
      const made = await s.api('POST', '/api/projects', { token: u.token, body: validProject() });
      assert.equal(made.status, 201);
    }
    const sixth = await s.api('POST', '/api/projects', { token: u.token, body: validProject() });
    assert.equal(sixth.status, 429);
    assert.equal(sixth.body.error.code, 'daily_limit');
    assert.ok(sixth.headers.get('retry-after'));
  });
});
