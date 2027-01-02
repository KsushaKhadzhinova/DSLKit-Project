# Regression coverage of recent defect-fix PRs (2027-01-02)

Scope: the last 80 merged PRs (#524 to #643). Features, dependency bumps and documentation are out of scope. Only the changed-file lists of the merge commits were inspected; "Test" names the test file in the PR. Whether each test fails without the fix was judged from the diff, not run (tests run in CI only).

| PR                           | Defect                                         | Test                                                              | Status              |
| ---------------------------- | ---------------------------------------------- | ----------------------------------------------------------------- | ------------------- |
| #605                         | Slow flow render, XML control characters       | tests/site/flow-render-perf-xml.test.js                           | covered             |
| #600                         | Palette differs from notation registry         | tests/site/palette-registry.test.js                               | covered             |
| #594                         | Password reset shows wrong mail message        | labs/05-javascript-interactivity/password-reset.test.js           | covered             |
| #591                         | GOST PDF export, long stamp title              | labs/06-async-api-storage/model-docs.test.js                      | covered             |
| #580                         | No warning before export with code errors      | tests/site/canvas-status.test.js                                  | covered             |
| #578                         | Guest project transfer not idempotent          | labs/05-javascript-interactivity/data-integrity.test.js           | covered             |
| #577                         | NaN near 1e308 in weighted sum and AHP         | labs/05-javascript-interactivity/decision.test.js                 | covered             |
| #575                         | Two tabs, rename and save of old copy          | labs/05-javascript-interactivity/projects-sync-tabs.test.js       | covered             |
| #598                         | Heavy export writers bundled eagerly           | tests/site/export-menu-lazy.test.js (added here)                  | added               |
| #603                         | Migrations not run on deploy                   | none (render.yaml config)                                         | gap, config only    |
| #553                         | compare.html not rebuilt from template         | none (generated page)                                             | gap, generated file |
| #537                         | Text 200% at 375 px, 44 px targets             | none in the PR (CSS; e2e covers phone layout in #559/#643)        | weak                |
| #643, #574, #569, #566, #561 | Scenario, auth, import, security, export fixes | tests in PR (test files per PR list); not re-checked file by file | not verified        |

## Follow-ups

- #603 and #553: add a check that the page build is current and that render files contain the migration step.
- #537: add a CSS guard for the 44 px target size.
- Verify the last row by running each test against the parent commit of its PR.
