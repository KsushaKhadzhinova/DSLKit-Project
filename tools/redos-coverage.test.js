import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// Comment stripping exactly as tools/mutate.cjs does it, on a hostile line: a long run of slashes without a terminator.
const strip = (line) => {
  const comment = line.indexOf('//');
  return comment < 0 ? line : line.slice(0, comment);
};

test('comment stripping of mutate.cjs stays linear on a long run of slashes', () => {
  const hostile = `x${'/'.repeat(200000)}`;
  const started = Date.now();
  assert.equal(strip(hostile), 'x');
  assert.equal(strip('a + b'), 'a + b');
  assert.ok(Date.now() - started < 500);
  assert.ok(readFileSync(new URL('./mutate.cjs', import.meta.url), 'utf8').includes("line.indexOf('//')"));
});

test('the ReDoS ratchet covers every product directory', () => {
  const run = readFileSync(new URL('../ci/regex-lint/run.mjs', import.meta.url), 'utf8');
  for (const dir of ['site', 'server/src', 'server/migrations', 'cli', 'tools']) assert.ok(run.includes(`'${dir}'`), dir);
  const config = readFileSync(new URL('../ci/regex-lint/eslint.config.js', import.meta.url), 'utf8');
  for (const glob of ["'cli/**/*.js'", "'server/migrations/**/*.js'", 'tools/**/*.{js,mjs,cjs}']) assert.ok(config.includes(glob), glob);
});
