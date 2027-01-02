# How to make changes

Russian version: [`CONTRIBUTING.md`](CONTRIBUTING.md).

1. Branch: short, from the latest `origin/main`, named `feat/...`, `fix/...`, `docs/...`, `ci/...`. More in [`docs/BRANCHES.en.md`](docs/BRANCHES.en.md).
2. Once per machine: `npm ci` and `npm run hooks:install` (the pre-push hook catches secrets, forbidden files and tool attribution in commits).
3. Before a push: `npm run verify` (lint, format, tests with 100% coverage, the repository guard).
   If the look of the diagrams changed, refresh the golden files in `labs/06-async-api-storage/golden/` and `golden-export/` with `UPDATE_GOLDEN=1 npm run test:golden` (review the diff).
   Parser property tests (fast-check, fixed seed) are in `labs/06-async-api-storage/notations-fuzz.test.js`; to go deeper locally: `FUZZ_RUNS=2000 FUZZ_SEED=<number> node --test <file>`.
   Property tests of the file importers (draw.io, Mermaid, Visio, JSON and others): `labs/05-javascript-interactivity/import-fuzz.test.js`, same `FUZZ_RUNS` and `FUZZ_SEED`.
4. Commits are made as the owner, in English, without tool or AI attribution.
5. A pull request from the template. When the CI run of the branch is green, auto-merge merges it into `main`.
6. Secrets only in `.env` on your own machine. Russian and English texts change together.
7. The number of notations comes from the `NOTATIONS` registry (`site/js/notations/index.js`). Texts that state it (site, `llms*.txt`, docs) are checked by `tests/site/notation-count.test.js`; if it fails, run `node ci/notation-count.mjs --write`. Add a new place that states the number to `PLACES` in `ci/notation-count.mjs`.

What CI checks: [`docs/CI-CHECKS.en.md`](docs/CI-CHECKS.en.md).

Taking part means following the [Code of Conduct](CODE_OF_CONDUCT.en.md). Questions and bug reports: [`SUPPORT.en.md`](SUPPORT.en.md). Vulnerabilities: [`SECURITY.md`](SECURITY.md).
