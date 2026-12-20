# Automatic rerun of known CI flakes (T020.4)

Russian version: [`CI-FLAKY-RETRY.md`](CI-FLAKY-RETRY.md).

## How it works

`.github/workflows/ci-retry.yml` fires on `workflow_run` when a `CI` run finished with `failure` and it is the first attempt. `tools/ci-retry-cli.js` reads the failed jobs and their logs, and `tools/ci-retry.js` decides. The rerun (`gh run rerun --failed`) happens once and only if **every** failed job matches an entry of the list on three things at once: job name, failed step and a log line. Any other red (coverage below 100%, lint, format, a failing check of the code, ReDoS, `npm audit`, an unknown error) does not match, so nothing is rerun. The second attempt is never retried.

Safety: the workflow file comes from `main`, no branch code is checked out or run, the log is only text compared with patterns. Permissions: `contents: read`, `actions: write` on this workflow only. The `main` ruleset and the required checks are unchanged: the rerun updates the same checks of the same run.

The logic is covered by `tools/ci-retry.test.js` (100%). Locally without a rerun: `node tools/ci-retry-cli.js <run id> --dry`.

## Flake list and evidence

Evidence: same code (same SHA), first attempt failed, second passed.

| Entry                           | Message                                                                                                                                                                        | Evidence (CI run, SHA, first-attempt job)                                                                                                                            |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lab-04-window-not-defined`     | `ReferenceError: window is not defined` (unhandled React timer error after jsdom teardown), `Work folder lab-04-react-state`                                                   | 50610725152 (9f706ca4), 50537354686 (214f0869), 50529099276 (a3646f1a), 50527501715 (d287c243), 50520254613 (b421265b), 50512753644 (d52f15b9): second attempt green |
| `timing-lock-and-equal-time`    | `✖ a wrong password ... take about the same time` and `✖ a successful login resets ... a lock ends after its time` (timing), `Work folder lab-03-auth` and `Course app server` | 50605313717 (0c543bc9, lab-03), 50510074616 (2a565542, Course app server): second attempt green                                                                      |
| `lab-06-server-never-listening` | `Error: server never started listening`, `Work folder lab-06-mongodb`                                                                                                          | 50507793446 (8763bb0b): second attempt green                                                                                                                         |
| `runner-or-network`             | network failures and image limits (`ECONNRESET`, `ETIMEDOUT`, `EAI_AGAIN`, `toomanyrequests`) on install, checkout and container steps only                                    | by class, not seen in the examined runs; guards the Postgres/Docker services and `npm ci`                                                                            |

## Deliberately not retried

- Branch coverage in `lab-03-auth` (`99.89% ... threshold of 100%`) and in `Site tests, format, audit` (`99.99%`, run 50528178279): passed on rerun, so the test is timing dependent, but a coverage message is never masked. Fix the test instead.
- `Responsive layout`, `Flaky tests`, `Node leaks`, `Deploy site`: other workflows, and their failures are mostly real (the flake detector must go red).
- `lab-02-sequelize` and `lab-08-docker`: no failed run reproduced on the same code, so not listed. Add an entry here and in `FLAKES` when one appears.

## Adding an entry

Add an object to `FLAKES` (`tools/ci-retry.js`) with exact job, step and log line, a test in `tools/ci-retry.test.js` and an evidence row. No entry without two outcomes on one SHA.
