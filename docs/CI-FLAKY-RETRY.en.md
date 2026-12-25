# Automatic rerun of known CI flakes (T020.4)

Russian version: [`CI-FLAKY-RETRY.md`](CI-FLAKY-RETRY.md).

## How it works

Instead of a separate workflow (the `workflow_run` trigger is forbidden by the zizmor check, and it is not bypassed) the rerun lives inside the steps of `.github/workflows/ci.yml`. The test step runs through `node tools/retry-known-flake.js <flake ids> -- npm test`. When the command fails, `tools/ci-retry.js` checks its output: the step is rerun once, only if the output has the message of a flake allowed for that step and **every** failed test (`✖` lines) belongs to that flake. A coverage threshold, lint, format, `npm audit`, another failed test and an unknown error do not match, so the step stays red. One rerun, never a second. Only the `Test the folder` steps (work folders) and `npm test` of the `Course app` job use it; the `main` ruleset, permissions and required checks are unchanged, check names are the same.

The logic is covered by `tools/ci-retry.test.js` (100%) and was checked by hand against real logs of failed runs.

## Flake list and evidence

Evidence: same code (same SHA), first attempt failed, second passed.

| Entry                           | Message                                                                                                                                                                        | Evidence (CI run, SHA, first-attempt job)                                                                                                                            |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lab-04-window-not-defined`     | `ReferenceError: window is not defined` (unhandled React timer error after jsdom teardown), `Work folder lab-04-react-state`                                                   | 50610725152 (9f706ca4), 50537354686 (214f0869), 50529099276 (a3646f1a), 50527501715 (d287c243), 50520254613 (b421265b), 50512753644 (d52f15b9): second attempt green |
| `timing-lock-and-equal-time`    | `✖ a wrong password ... take about the same time` and `✖ a successful login resets ... a lock ends after its time` (timing), `Work folder lab-03-auth` and `Course app server` | 50605313717 (0c543bc9, lab-03), 50510074616 (2a565542, Course app server): second attempt green                                                                      |
| `lab-06-server-never-listening` | `Error: server never started listening`, `Work folder lab-06-mongodb`                                                                                                          | 50507793446 (8763bb0b): second attempt green                                                                                                                         |

## Deliberately not retried

- Branch coverage in `lab-03-auth` (`99.89% ... threshold of 100%`) and in `Site tests, format, audit` (`99.99%`, run 50528178279): passed on rerun, so the test is timing dependent, but a coverage message is never masked. Fix the test instead.
  Cause found (runs 158901259813, 159668724761): every test is green, one `if (!diagram)` branch of `diagrams.controller.js` is missing, which only the timing-dependent PUT vs DELETE race test reached. The branches are now pinned by a test without timing in `lab-03-auth` and `Course app server`.
- Service container (Postgres/Docker) and network failures: no evidenced case on the same code, and the `Initialize containers` step cannot be wrapped; not listed.
- `Responsive layout`, `Flaky tests`, `Node leaks`, `Deploy site`: other workflows, and their failures are mostly real (the flake detector must go red).
- `lab-02-sequelize` and `lab-08-docker`: no failed run reproduced on the same code, so not listed. Add an entry here and in `FLAKES` when one appears.

## Adding an entry

Add an entry to `FLAKES` (`tools/ci-retry.js`) with the exact message and failed test name, its id in the right `ci.yml` step, a test in `tools/ci-retry.test.js` and an evidence row. No entry without two outcomes on one SHA.
