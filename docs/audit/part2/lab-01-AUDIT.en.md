# Audit of Lab 1 "Server application on Node.js" (variant 26)

Folder `part-2/lab-01-node-server`, submission branch `lab21`. Checked 2026-11-27 on `wip/t37-lab1` from `origin/main` (ff07ffe2). Russian version: `lab-01-AUDIT.md`.

Statuses: **done** (existed and confirmed), **fixed** (found and corrected in this task), **awaits decision** (depends on an owner decision), **owner only**.

## 1 Table "requirement → where met → evidence → status"

| # | Requirement | Where met | Evidence | Status |
| --- | --- | --- | --- | --- |
| 1 | `npm init`, `express`, `nodemon` as dev, scripts `start` and `dev` | `package.json` | clean `npm install`, `npm start` prints "Server running" | done |
| 2 | `server.js`, `express.json()`, port, `listen` | `server.js`, `src/app.js` | `tests/health.test.js`, smoke test in `stress.test.js` | done |
| 3 | GET list, GET by id, POST, PUT, DELETE of a domain resource | routes, controller | `tests/diagrams.test.js`; PATCH added (condition question 10) | done |
| 4 | Data in an in-memory array | `src/models/diagram.model.js` | store tests | done by the condition, see row 12 |
| 5 | 404 with JSON | `error-handler.js`, `errors.js` | 404 tests for all methods and unknown paths | done |
| 6 | 400 on bad data | `validate.js`, `list-query.js` | `negative.test.js`, `control-chars.test.js`, `paging.test.js` | done |
| 7 | Global error handler | `error-handler.js` | test "unexpected failure answers 500 without the internal message" | done |
| 8 | `routes/`, `controllers/`, `models/` layout | `src/…` | folder tree | done |
| 9 | Testing with Postman, REST Client, curl | `requests.http`, `postman_collection.json`, `npm test` | 88 tests, coverage 100 / 100 / 100 | done |
| 10 | Screenshots from Postman or browser | `figures/01…13`, `shots/shots.mjs` | figures 6–12 are script output, not a Postman window | owner only (section 3) |
| 11 | Report content | `report.tpl.md`, `report.en.tpl.md` | `npm test` runs the report linter; RU and EN built, `node tools/build.js` leaves no diff | done |
| 12 | Teacher rule of 16 Oct: even variant keeps Lab 1 data in a DB | currently an array | the condition says "array", owner decision "array" | decided by the owner: array; question to the teacher |
| 13 | 500 page from a real failure, not a button | API returns a JSON 500 with no internal text; no real failure in array mode, no HTML pages in Lab 1 | tests replace the store with one that throws | decided: JSON 500 per the condition; no real failure in array mode |
| 14 | Whitespace values and length limits, limits in a separate file | `limits.json`, `validate.js` | trim, 80/60/10000 characters, invisible characters, 413 body tests | done |
| 15 | Numbers ≥ 0, huge numbers | `list-query.js`, `parseId` | `paging.test.js`, `negative.test.js` (`1e9`, `-1`, `0x10`, 10000 digits) | done |
| 16 | Unique creation time | `stamp()` | same-millisecond creation test | done |
| 17 | Styled 404 and 500 | JSON API, uniform `{ "error": … }` | format tests | done for the API; no HTML pages in Lab 1 |
| 18 | No secrets, `.env.example` present | `.env.example`, `.gitignore` | `.env` not tracked | done |
| 19 | ESLint clean | `eslint.config.js` | `npm run lint` empty | done |
| 20 | Report layout rules from `06` | report templates | `lint-report.js` via `report.test.mjs` | done |
| 21 | Control questions n−1, n, n+1 | report section 4 answers 9, 10, 11 of 16 | condition has 16, 26 mod 16 = 10 | done; 16 questions confirmed by the owner |
| 22 | README: what is done, how to run, branch | `README.md`, `README.en.md` | branch `lab21` stated, `npm audit` note corrected (`braces` → `minimatch`) | fixed |
| 23 | Defence study doc | `docs/study/10-LR1-NODE-SERVER.md`, `.en.md` | sections 5–6; storage-options section added | fixed |
| 24 | Run from scratch | `npm install`, `npm test`, `npm run lint` | Node 24.13.1: 87 of 87 (at that commit), lint clean | done: fresh clone of 7c275b41, install, 87 of 87 (at that commit), lint, server on 3104 (GET 200, POST 201); not checked on Node 22 |
| 25 | Submission branch `lab21` | none | created and pushed by the owner | owner only |

Totals over 25 rows: done 21 (rows 17 and 24 with a caveat), fixed 2 (22, 23), owner only 2 (10, 25). Rows 12 and 13 are closed by the owner decision (array); only the question to the teacher stays open.

## 2 Gaps by priority

| Priority | Gap | Action |
| --- | --- | --- |
| High | Array versus the teacher's "even variant in a DB" | Owner decided: array. The question to the teacher stays (section 4) |
| High | No real Postman screenshots | Owner (section 3) |
| Medium | 16 Oct: "Lab 1 needs only whitespace and length checks, other validation is redundant". The code also has enum checks for `notation` and `priority`, control-character rejection, paging, sorting, search `q`, PATCH, security headers: beyond the condition | Owner decides: keep (all tested, must be explained at the defence) or remove. Not removed here to keep verified work |
| Low | `npm audit`: moderate `minimatch` issue in `nodemon` (dev only) | Noted in README |
| Low | Not checked on Node 22 | Reviewer |

## 3 Owner only

1. Install Postman, import `part-2/lab-01-node-server/postman_collection.json`, run `npm start` in the work folder.
2. `GET http://localhost:3000/diagrams`: shot with URL, status 200 and body (two diagrams).
3. `GET http://localhost:3000/diagrams/1`: status 200.
4. `POST http://localhost:3000/diagrams`, Body → raw → JSON `{"title":"Login flow","notation":"UML","sourceCode":"user -> server","owner":"carol"}`: 201, `Location` visible under Headers.
5. `POST` with body `{"title":"   ","notation":"XYZ","sourceCode":"x","owner":"o"}`: 400 and `details`.
6. `PUT http://localhost:3000/diagrams/1` with a full body: 200.
7. `PATCH http://localhost:3000/diagrams/1` with body `{"priority":"high"}`: 200.
8. `GET http://localhost:3000/diagrams/99`: 404.
9. `DELETE http://localhost:3000/diagrams/2`: 204, then repeat: 404.
10. Every shot shows method, URL, request body and status. Replace figures 6–12 in `figures/` and rebuild with `node tools/build.js part-2/lab-01-node-server`.
11. Create and push the `lab21` branch with the folder content (name from the condition).

## 4 Owner decisions and the question to the teacher

- **Lab 1 data: in-memory array, no DB** (owner decision). The condition says "keep data temporarily in an array". The storage sits behind an interface (`createDiagramStore`, `createApp(store)` takes it as a parameter).
- **Teacher rule "even variant: data in a DB".** The work follows the condition and the owner decision. Question to the teacher: is a DB mandatory in Lab 1 when the condition says "array"? The array stays until answered.
- **Request log:** the Lab 1 condition does not require one, so there is none (the DB log belongs to Practical 1).
- **500 page:** in Lab 1 it is JSON `{ "error": "Internal server error" }` with no internals; the HTML 404 and 500 pages belong to Practical 1. A real failure is impossible in array mode, so behaviour is proven by tests that replace the store.
- **Control questions:** 16, confirmed by the owner; the report answers 9, 10, 11.

## 5 For the independent reviewer

- `npm test` from a clean install is green and coverage stays at 100 / 100 / 100.
- "Looks required but does not work": figures 6–12 are script-made, not Postman; the 500 in tests comes from a mocked store, not a real failure; a 500 in array mode is verified only by a mocked store.
- Run on Node 22 and on a separate fresh copy, README commands.

## 6 DOCX report (2026-12-03)

- The generator of `wip/t38-pz2-report` (751fc9ff) is merged into `wip/t37-lab1`. `part-2/lab-01-node-server/report.docx` is Russian only, 28 pages.
- The work's `npm test` now checks the strict report rules, that the DOCX is current, that pages are filled at least 85 % and that no page starts or ends with a figure or a table.
- Only the pages the generator allows stay short: title, contents, the end of a part before an appendix, and the last one.
- Pages were looked through in the PDF exported by Word. Latin letters are italic, the title page says laboratory work No. 1, the reviewer is Н. В. Хаджинова.
- Remarks: the text inside screenshots is English, they are taken by a script in a headless browser. Appendices D, E and H take two pages with a short tail.
- Owner only: open the DOCX in Word, replace figures 6–12 with Postman shots.
