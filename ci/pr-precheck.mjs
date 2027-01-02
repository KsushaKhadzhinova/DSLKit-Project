#!/usr/bin/env node
// Local pre-push check for PR authors. Light only: no test run, no build.
// Usage: node ci/pr-precheck.mjs [base-ref]   (default origin/main)
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const PRETTIER_EXT = /\.(?:js|mjs|cjs|jsx|json|css|md|html|ya?ml)$/;
const NODE_EXT = /\.(?:js|mjs|cjs)$/;
const TEXT_EXT = /\.(?:js|mjs|cjs|jsx|json|css|md|html|ya?ml|sh|txt|svg)$/;
const AI_MARK = /co-authored-by|generated with|🤖|claude code/i;

export const selectFiles = (files, re) => files.filter((f) => re.test(f));
export const findCrlf = (name, text) => (text.includes('\r') ? [`${name}: CRLF line endings, use LF`] : []);
export const findAiMarks = (log) =>
  log
    .split('\n')
    .filter((l) => AI_MARK.test(l))
    .map((l) => `commit message has an AI mark: ${l.trim()}`);

// A new workflow that ignores failures or is an aggregate job must be named in ci-workflows.test.js.
export function checkNewWorkflows(added, readFile, listText) {
  const out = [];
  for (const f of added) {
    const base = f.split('/').pop();
    const body = readFile(f);
    const needsList = body.includes('continue-on-error') || /\n {2}passed:\n/.test(body);
    if (needsList && !listText.includes(base)) out.push(`${f}: add ${base} to tools/ci-workflows.test.js (advisory or aggregate list)`);
  }
  return out;
}

const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 64 << 20 });
const lines = (s) => s.split('\n').filter(Boolean);

export function run(base = 'origin/main', log = console.log) {
  const problems = [];
  const changed = lines(git('diff', '--name-only', '--diff-filter=ACMR', `${base}...HEAD`)).filter(existsSync);
  const added = lines(git('diff', '--name-only', '--diff-filter=A', `${base}...HEAD`)).filter((f) => /^\.github\/workflows\/.+\.ya?ml$/.test(f));

  const pretty = selectFiles(changed, PRETTIER_EXT);
  if (pretty.length) {
    try {
      execFileSync(process.execPath, ['node_modules/prettier/bin/prettier.cjs', '--check', ...pretty], { stdio: 'pipe' });
    } catch (e) {
      problems.push(`prettier --check failed:\n${String(e.stdout || e.message)}`);
    }
  }
  for (const f of selectFiles(changed, NODE_EXT).filter((x) => !x.endsWith('.jsx'))) {
    try {
      execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
    } catch (e) {
      problems.push(`node --check ${f}:\n${String(e.stderr)}`);
    }
  }
  for (const f of selectFiles(changed, TEXT_EXT)) problems.push(...findCrlf(f, readFileSync(f, 'utf8')));
  problems.push(...checkNewWorkflows(added, (f) => readFileSync(f, 'utf8'), readFileSync('tools/ci-workflows.test.js', 'utf8')));
  try {
    execFileSync(process.execPath, ['--test', 'tools/notation-count.test.js'], { stdio: 'pipe' });
  } catch (e) {
    problems.push(`notation count differs from the registry:\n${String(e.stdout).slice(0, 1500)}`);
  }
  problems.push(...findAiMarks(git('log', '--format=%B', `${base}..HEAD`)));

  for (const p of problems) log(`FAIL ${p}`);
  log(problems.length ? `${problems.length} problem(s)` : 'pr-precheck: ok');
  return problems.length ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(run(process.argv[2]));
