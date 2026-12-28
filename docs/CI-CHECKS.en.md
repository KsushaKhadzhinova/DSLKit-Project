# Quality checks and CI

Russian version: [`CI-CHECKS.md`](CI-CHECKS.md).

Branching: GitHub Flow and trunk-based. `main` is always green, every change is a short-lived branch from `origin/main` through a pull request.

## What is checked on every push and pull request

| Check                             | Where                                       | What breaks the build                                                                                                                                                                                   |
| --------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ESLint (`npm run lint`)           | job `test`                                  | undefined and unused names, `var`, loose equality, empty blocks, regular expression mistakes                                                                                                            |
| Prettier (`npm run format:check`) | job `test`                                  | any difference from the format                                                                                                                                                                          |
| Site tests (`npm test`)           | job `test`                                  | a failing test or coverage below 100% of lines, branches and functions; the coverage explicitly includes every file of `site/js` and `tools`, also those no test loaded                                 |
| `npm audit --omit=dev`            | job `test`                                  | a high vulnerability in the libraries that reach the user                                                                                                                                               |
| Work folders (`part-2/*`)         | job `work-folders`, 12 folders in parallel  | the tests of every lab and practical, the reports, `npm audit`                                                                                                                                          |
| Site build                        | job `build`                                 | a build error                                                                                                                                                                                           |
| React app                         | job `react`                                 | tests and build                                                                                                                                                                                         |
| Browser e2e (Playwright)          | job `e2e`                                   | any scenario not Passed, or a dirty tree after the run                                                                                                                                                  |
| CodeQL (`security-and-quality`)   | `security.yml`, also weekly                 | static security findings                                                                                                                                                                                |
| Dependency review                 | `security.yml`, pull requests only          | a new dependency with a high vulnerability                                                                                                                                                              |
| Memory leaks                      | `leaks.yml`, pull requests, weekly, by hand | the heap of a server after 2000 requests or 500 sockets grows above the limit, a handle stays open after `close()`, the editor or the dashboard keeps DOM nodes, listeners or documents after 50 cycles |

Everything locally at once: `npm run verify` (lint, format, tests).

## Memory leak checks

Separate from `npm test` because they are slow and need `node --expose-gc`. Workflow `.github/workflows/leaks.yml` runs them on pull requests, every Monday and by hand.

- Node: `npm run test:leaks` in `part-2/lab-01-node-server`, `lab-02-sequelize`, `lab-03-auth`, `lab-06-mongodb`, `lab-07-websocket`, `pz-01-middleware-ejs`, `pz-02-rest-api` (a matrix of 7 jobs). Each test starts the real app in the process and sends 2000 requests (reads, create then delete, a rejected body, a 404); lab 7 also connects, chats and disconnects 500 socket clients. The helper `tools/leaks/heap-growth.js` (tested to 100%) forces a garbage collection, reads `heapUsed` after a warmup and at 5 further points, and compares the last reading with the first. After `server.close()` the test compares `process.getActiveResourcesInfo()` with the list taken before the start: no socket, server or timer may stay. Lab 7 also checks that no client, socket, room or extra listener stays on the server.
- Browser: `python testing-course/full/leaks-e2e.py` (Chromium or Edge, one browser) opens and closes the five panels of the editor, switches all notations, redraws the diagram and opens and cancels the rename and delete dialogs of the dashboard, 50 cycles each. Before and after, the garbage is collected and the DevTools protocol is asked for `Memory.getDOMCounters` (nodes, listeners, documents) and `Runtime.getHeapUsage`.
- `LEAK_ITERATIONS`, `LEAK_WARMUP`, `LEAK_SOCKETS` and `LEAK_CYCLES` change the sizes for a quick local try.

Limits are twice the largest growth measured over three runs (Windows, Node 24, Edge), and never below the noise floor:

| Check                          | Measured (largest of 3 runs)                          | Limit                                       |
| ------------------------------ | ----------------------------------------------------- | ------------------------------------------- |
| lab 1, 2000 requests           | 202 KB                                                | 500 KB                                      |
| lab 2, lab 3, practical 1      | below 0 (the heap after the run is smaller)           | 500 KB                                      |
| lab 6                          | 232 KB                                                | 500 KB                                      |
| lab 7, 2000 HTTP requests      | 390 KB                                                | 800 KB                                      |
| lab 7, 500 socket clients      | 280 KB (the history keeps 50 messages per room)       | 600 KB                                      |
| practical 2                    | 238 KB                                                | 500 KB                                      |
| editor and dashboard (browser) | 32 DOM nodes (once), 0 listeners, 0 documents, 195 KB | 100 nodes, 20 listeners, 0 documents, 1 MiB |

A growth that does not repeat is not a leak: lab 7 with 500 sockets keeps about 270 KB and with 2000 sockets 440 KB, because the chat history is bounded and fills first. Real leaks found: none. A deliberately added leak (1 KB per request, a listener per cycle) fails the tests, so the checks do react.

| Check                             | Where                                              | What breaks the build                                                                                                                                                   |
| --------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ESLint (`npm run lint`)           | job `test`                                         | undefined and unused names, `var`, loose equality, empty blocks, regular expression mistakes                                                                            |
| Prettier (`npm run format:check`) | job `test`                                         | any difference from the format                                                                                                                                          |
| Site tests (`npm test`)           | job `test`                                         | a failing test or coverage below 100% of lines, branches and functions; the coverage explicitly includes every file of `site/js` and `tools`, also those no test loaded |
| `npm audit --omit=dev`            | job `test`                                         | a high vulnerability in the libraries that reach the user                                                                                                               |
| Work folders (`part-2/*`)         | job `work-folders`, 12 folders in parallel         | the tests of every lab and practical, the reports, `npm audit`                                                                                                          |
| Site build                        | job `build`                                        | a build error                                                                                                                                                           |
| React app                         | job `react`                                        | tests and build                                                                                                                                                         |
| Browser e2e (Playwright)          | job `e2e`, two copies: chromium and firefox        | any scenario not Passed, or a dirty tree after the run                                                                                                                  |
| CodeQL (`security-and-quality`)   | `security.yml`, also weekly                        | static security findings                                                                                                                                                |
| Dependency review                 | `security.yml`, pull requests only                 | a new dependency with a high vulnerability                                                                                                                              |
| Secrets (gitleaks)                | `secrets.yml`, push to main, pull requests, weekly | a key or token in any commit of the whole history (`fetch-depth: 0`)                                                                                                    |
| Mutation tests (Stryker)          | `mutation.yml`, weekly and by hand only            | not a required check: counts how many mutations the tests catch in `site/js/auth` and `site/js/utils`                                                                   |

Repository guard (`guard.yml`, `npm run guard`): forbidden files (`.env`, personal files, `node_modules`, keys), strings that look like secrets (API keys, connection strings with a password), files over 5 MB (except the lab 1 captures) and tool or AI attribution in commit messages, and unresolved merge conflict markers (`<<<<<<<`) in files. It also checks that every workflow sets `permissions` and has no `curl | sh`. Locally the pre-push hook does the same (`npm run hooks:install`).

Auto-merge (`auto-merge.yml`): when the CI run of a work branch is green, the workflow opens a pull request and turns on auto-merge (squash); GitHub merges it into `main` only when all required checks of the branch protection ruleset pass. `wip/*` and `dependabot/*` branches are skipped. A merge made by the bot does not start the workflows of `main` (a GitHub rule), so after the merge the same workflow starts `ci.yml`, `quality.yml` and the site deploy on `main` itself.

## Extra quality gates (`quality.yml`)

Separate workflow, runs on every push and pull request.

| Check                       | Job                                                        | What breaks the build                                                                                                                                                                                                | Locally                                                                                                                                                    |
| --------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ESLint of every work folder | `lint-work-folders`, 12 folders                            | any ESLint error in `part-2/<folder>` (config per folder; React folders use the recommended rules, the React plugin is not a dependency)                                                                             | `cd part-2/<folder> && npm run lint`                                                                                                                       |
| Coverage thresholds         | `npm test` of each folder (job `work-folders` of `ci.yml`) | coverage below the measured level, set in the `test` script (Node) or `vite.config.js` (Vitest)                                                                                                                      | `cd part-2/<folder> && npm test`                                                                                                                           |
| Types of `site/js`          | `typecheck`                                                | an error of `tsc --checkJs` (`tsconfig.check.json`, lenient: `strict` and `noImplicitAny` off)                                                                                                                       | `npm run typecheck` (also in `npm run verify`)                                                                                                             |
| Workflows                   | `actionlint`                                               | any actionlint finding in `.github/workflows`                                                                                                                                                                        | download actionlint, run `actionlint`                                                                                                                      |
| Accessibility               | `accessibility`                                            | axe-core serious or critical violation on index, editor, dashboard, sign-in, light and dark theme; Lighthouse CI below accessibility 0.95, best practices 0.9, performance 0.8 (desktop preset, `lighthouserc.json`) | `python testing-course/full/axe-e2e.py` with the site on :5173; `npm run build`, serve `dist` on :5174, `npx @lhci/cli autorun --config=lighthouserc.json` |
| Size budget                 | `size-budget`                                              | `dist` more than 15% over `size-budget.json` (total, gzip, JS, CSS bytes)                                                                                                                                            | `npm run build && node ci/size-budget.mjs dist`; `--update` rewrites the budget                                                                            |
| Flaky tests                 | `flaky`                                                    | `npm test` run twice (the second with the test files in shuffled order) gives different results                                                                                                                      | `node ci/flaky.mjs`                                                                                                                                        |
| Markdown links              | `markdown-links`                                           | a broken relative link or anchor in `docs/**/*.md` or a README (no external network)                                                                                                                                 | `node ci/check-links.mjs`                                                                                                                                  |

Typed-checking debt: files that fail on checker inference noise start with `// @ts-nocheck -- type-check debt`. Remove the line when the file passes `npm run typecheck`; new files are checked from the first line.

Everything locally at once: `npm run verify` (lint, format, tests).

## New checks

- **e2e in two browsers.** The check names in GitHub are `Browser end-to-end checks (Playwright, chromium)` and `Browser end-to-end checks (Playwright, firefox)`. The old name without the brackets is no longer produced: in the required checks of `main` replace it with these two. Firefox locally: `E2E_BROWSER=firefox python testing-course/full/editor-e2e.py http://localhost:5173`. Playwright Firefox has no clipboard permissions, so `e2e_env.py` gives the pages an in-memory clipboard with the same `writeText` and `readText`. Open: `auth-e2e.py` does not finish in Firefox (pages stop loading after a service worker error), so it runs in chromium only for now.
- **Secrets.** The check is named `Secrets scan of the whole history (gitleaks)`. The default gitleaks rules plus `.gitleaks.toml`: the allowlist has two test values checked by hand (a made-up key in `part-2/lab-03-auth/tests/twofactor.test.js` and the shared secret of RFC 6238 in `labs/05-javascript-interactivity/auth-modules.test.js`). Anything else is a finding. Locally: `gitleaks git . --config .gitleaks.toml --redact`.
- **Mutation tests.** `npm run mutation` (Stryker, `stryker.config.json`) changes the sources one mutation at a time and runs the chosen `node --test` files; a surviving mutation means a weak test. The HTML report is in the artifact `mutation-report` and locally in `reports/mutation/`. The `break` threshold 65 is set in `stryker.config.json`; the measured score is 69.2% (50 minutes locally; format-code, node-position and lang are hardly covered by the chosen tests). It is not part of `npm test` or `npm run verify` and never runs on push.

## Additional gates (`checks.yml`) and the check after the deploy

`checks.yml` runs on push, pull requests, every Monday and by hand. It is a separate workflow: auto-merge waits for `CI` only, so these checks stop a merge only when they are added to the required ones.

| Check name                                        | What breaks the build                                                                                                                              | Locally                                                               |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `Responsive layout (viewports, zoom, rotation)`   | sideways scroll, clipped or unreachable controls at several screen sizes, zoom levels and after rotation (`responsive-e2e.py`)                     | `python testing-course/full/responsive-e2e.py` with the site on :5173 |
| `Slow regular expressions (ReDoS ratchet)`        | a file of `site`, `server/src` or `tools` has more regular expressions with unbounded running time than `ci/regex-lint/baseline.json` records      | `npm ci --prefix ci/regex-lint && node ci/regex-lint/run.mjs`         |
| `Workflow security (zizmor)`                      | a zizmor finding in `.github` (injection into a script, excess permissions, unpinned actions)                                                      | `pip install zizmor==1.33.1 && zizmor --offline .github`              |
| `Dependency audit (all tools, high and critical)` | a high or critical vulnerability in any dependency of the root, `server`, `react-app`, `ci/regex-lint`, development tools included                 | `npm audit --package-lock-only --audit-level=high` in the folder      |
| `Server load smoke test`                          | an answer that is not 2xx, or p95 over 5 s with 10 parallel clients on a throw-away server (PostgreSQL). The delay after the burst is only printed | `npm ci --prefix server && node ci/load-smoke.mjs`                    |

The findings recorded in `baseline.json` are debt, not an approval. After a fix lower the number: `node ci/regex-lint/run.mjs --update`.

### Check after the deploy and rollback of Pages

The job `Smoke test of the published site` of `pages.yml` opens, after the deploy, the main pages, their scripts and styles, every file of the offline list in `sw.js`, the manifest and the 404 page (`node ci/smoke-site.mjs <address>`). It does not roll anything back by itself. When it is red:

1. Find the last good commit: `gh run list --workflow pages.yml --status success`.
2. Publish it: `gh workflow run pages.yml --ref main -f ref=<sha>` (or Actions, Deploy site, Run workflow, field `ref`).
3. Fix `main` with a normal pull request (`git revert`), otherwise the next deploy brings the fault back.

The rollback restores the static site only. The server and the database are rolled back separately. The service worker of a visitor picks up the old version at the next visit.

## Gates of the pipeline itself

| Gate                           | Where                                    | What breaks the build                                                                                                                                                                                                                   | Locally                                                                                                                         |
| ------------------------------ | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Upgrade of the server database | `Editor server`                          | an already applied migration was edited or removed; a PostgreSQL database built by the previous code, with data, does not take the new migrations; the new models need a column no migration adds                                       | copy `server/{src,migrations,limits.json}` of the base commit into `server/.upgrade-base`, then `node ci/migration-upgrade.mjs` |
| New ESLint limit violations    | `npm run lint`                           | a new violation of the size or complexity limits (`complexity`, `max-lines`, `max-lines-per-function`, `max-params`, `max-depth`) beyond those recorded in `eslint-suppressions.json`. After a fix: `npx eslint . --prune-suppressions` | `npm run lint`                                                                                                                  |
| Workflow rules                 | `npm test`, `tools/ci-workflows.test.js` | a job without `timeout-minutes`; `continue-on-error` outside the advisory workflows; a script run straight from the network; unpinned Playwright; an aggregate job that misses a job                                                    | `node --test tools/ci-workflows.test.js`                                                                                        |

`Production smoke` (`production-smoke.yml`, twice a day and by hand) asks dslkit.app and api.dslkit.app with plain GET requests. It does not run on pull requests.

### What to make required (the owner decides)

The ruleset of `main` was not changed. `CI passed`, `Quality passed`, `Checks passed` and `Leaks passed` are red when any job of their workflow failed, was cancelled or was skipped, so requiring them covers every job and matrix copy and stays correct when jobs are added. Recommended list:

- `CI passed`
- `Quality passed`
- `Checks passed`
- `Leaks passed`
- `Repository guard`
- `Secrets scan of the whole history (gitleaks)`
- `CodeQL (JavaScript)`
- `Dependency review of the pull request`

The names required today stay valid; they become redundant next to `CI passed`. `Checks passed` contains the dependency audit, which can turn red without a change of the code when a new advisory appears. Do not require the smoke checks of the published sites: they do not run on pull requests.

## What is not checked automatically

Live Atlas and Gemini (secrets are needed), real Postman, Docker Desktop and devices. They stay manual and are listed in `docs/STATUS-CHECKLIST.md`.
