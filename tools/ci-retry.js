// Known flaky tests of the CI workflow and the single rerun of the step that failed with one of them.
// A step is rerun once only when its output contains the message of an allowed flake and EVERY failed test is that flake.
// A coverage threshold, a lint or format error, another failing test or an unknown failure never match, so a real red stays red.
// The list and the evidence are in docs/CI-FLAKY-RETRY.md.
import { spawnSync } from 'node:child_process';

export const FLAKES = {
  'lab-04-window-not-defined': {
    // Vitest: an unhandled timer error of React after the jsdom window was torn down (every test itself passed).
    message: /ReferenceError: window is not defined/,
    failedTest: /^$/,
    // Vitest marks a failed test with FAIL or a cross; this flake has none.
    alsoFailed: /^[ \t]*(FAIL|×) /m,
  },
  'timing-lock-and-equal-time': {
    // Two tests that measure time (equal answer time, end of a lock) on a loaded runner.
    message:
      /✖ (a wrong password for a known and for an unknown email take about the same time|a successful login resets the failed attempts and a lock ends after its time)/,
    failedTest:
      /^(a wrong password for a known and for an unknown email take about the same time|a successful login resets the failed attempts and a lock ends after its time)$/,
  },
  'lab-06-server-never-listening': {
    // The test starts server.js and it did not answer health within the wait on a slow runner.
    message: /Error: server never started listening/,
    failedTest: /^server\.js survives an unreachable MongoDB/,
  },
};

// Any of these in the output is a real red, even when a flake message is present too.
const NEVER = /does not meet (the )?(global )?threshold|Coverage for .* does not meet/i;
const MARK = '✖ ';

// The name of a failed test of one output line (without the time in brackets), or undefined.
function failedTestName(line) {
  const at = line.indexOf(MARK);
  if (at < 0 || line.slice(0, at).trim().split(' ').length > 1) return undefined;
  const time = line.lastIndexOf(' (');
  const name = time > at && line.trimEnd().endsWith('ms)') ? line.slice(at + 2, time) : line.slice(at + 2);
  return name.trim();
}

/** The id of the allowed flake that explains the whole failed output, or undefined. */
export function matchFlake(output, allowed) {
  if (NEVER.test(output)) return undefined;
  const failedTests = output
    .split('\n')
    .map(failedTestName)
    .filter((name) => name !== undefined && name !== 'failing tests:');
  return allowed.find((id) => {
    const flake = FLAKES[id];
    if (!flake || !flake.message.test(output)) return false;
    if (flake.alsoFailed?.test(output)) return false;
    return failedTests.every((name) => flake.failedTest.test(name));
  });
}

/** Runs the command; on a failure explained by an allowed flake runs it once more. Returns the exit code. */
export function runWithRetry(command, args, allowed, run = defaultRun, log = console.log) {
  const first = run(command, args);
  if (first.status === 0) return 0;
  const id = matchFlake(first.output, allowed);
  if (!id) return first.status ?? 1;
  log(`Known flake "${id}" (docs/CI-FLAKY-RETRY.md): rerunning the step once.`);
  return run(command, args).status ?? 1;
}

function defaultRun(command, args) {
  const r = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const output = `${r.stdout}\n${r.stderr}`;
  process.stdout.write(output);
  return { status: r.status, output };
}
