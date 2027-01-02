import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { LIMIT } from '../../site/js/storage/projects.js';

const limits = JSON.parse(readFileSync(new URL('../../server/limits.json', import.meta.url), 'utf8'));

test('the browser store limit equals clientProjectsMax of server/limits.json', () => {
  assert.equal(LIMIT, limits.clientProjectsMax);
});

test('the server account limits are not below the browser store limit', () => {
  assert.ok(limits.projectsPerUser >= limits.clientProjectsMax);
  assert.ok(limits.proProjectsPerUser >= limits.projectsPerUser);
});
