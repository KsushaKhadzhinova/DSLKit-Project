// Rules for the workflow files that actionlint and zizmor do not check. Read line by line, no YAML library.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const DIR = new URL('../.github/workflows/', import.meta.url);
const read = (name) => readFileSync(new URL(name, DIR), 'utf8').replaceAll('\r\n', '\n');
const files = readdirSync(DIR).filter((f) => f.endsWith('.yml'));

// Job id -> the text of the job.
function jobs(text) {
  const out = {};
  let id;
  for (const line of text.slice(text.indexOf('\njobs:\n') + 7).split('\n')) {
    const start = /^ {2}([\w-]+):$/.exec(line);
    if (start) id = start[1];
    if (id) out[id] = `${out[id] || ''}${line}\n`;
  }
  return out;
}

// One aggregate job per workflow: the ruleset requires it instead of listing every job and matrix copy.
const AGGREGATES = { 'ci.yml': 'CI passed', 'quality.yml': 'Quality passed', 'checks.yml': 'Checks passed', 'leaks.yml': 'Leaks passed' };
for (const [file, name] of Object.entries(AGGREGATES)) {
  test(`${file}: "${name}" needs every job and runs even after a failure`, () => {
    const all = jobs(read(file));
    const { passed, ...others } = all;
    assert.ok(passed?.includes(`name: ${name}\n`), 'no aggregate job');
    assert.match(passed, /\n {4}if: always\(\)\n/);
    const needs = /\n {4}needs: \[([^\]]*)\]/.exec(passed)[1].split(',');
    assert.deepEqual(needs.map((n) => n.trim()).sort(), Object.keys(others).sort());
    assert.ok(passed.includes('all(.[]; .result == "success")'), 'a skipped or cancelled job must not count as passed');
  });
}

test('every job has a timeout', () => {
  const missing = files.flatMap((f) =>
    Object.entries(jobs(read(f)))
      .filter(([, body]) => !/\n {4}timeout-minutes: \d/.test(body))
      .map(([id]) => `${f}: ${id}`),
  );
  assert.deepEqual(missing, []);
});

test('only the advisory workflows may ignore a failing step', () => {
  const advisory = [
    'contest-a-round2.yml',
    'contest-a-round3.yml',
    'contest-b-round3.yml',
    'contest-d-notations.yml',
    'contest-d.yml',
    'contest-d4.yml',
    'contest.yml',
    ...['jscpd', 'knip', 'markdownlint', 'stylelint'].map((n) => `extra-${n}.yml`),
  ];
  assert.deepEqual(
    files.filter((f) => read(f).includes('continue-on-error')),
    advisory,
  );
});

test('no workflow runs a script straight from the network', () => {
  const bad = files.filter((f) =>
    read(f)
      .split('\n')
      .some((line) => line.includes('curl ') && (line.includes('<(') || /\| *(sudo )?(ba)?sh\b/.test(line))),
  );
  assert.deepEqual(bad, []);
});

test('the browser library of the Python scripts has one pinned version', () => {
  const installs = files.flatMap((f) => [...read(f).matchAll(/pip install playwright\S*/g)].map((m) => m[0]));
  assert.ok(installs.length > 0);
  assert.equal(new Set(installs).size, 1);
  assert.match(installs[0], /==\d+\.\d+\.\d+$/);
});
