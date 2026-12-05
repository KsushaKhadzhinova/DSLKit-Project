# Audit of Lab 2 "Databases and the Sequelize ORM" (variant 26)

Folder `part-2/lab-02-sequelize`, historical branch `lab12`, working branch `wip/t37-lab2`. Russian version: [lab-02-AUDIT.md](lab-02-AUDIT.md). Baseline run 27 Nov 2026: `npm install`, `npm run lint` clean, `npm test` 120 of 120, coverage lines 100%, branches 96.97%, functions 98.53% (thresholds 100/96/98 unchanged), `node tools/lint-report.js part-2/lab-02-sequelize` clean.

## The lab condition

| Requirement                                                                         | Where met                                                                      | Evidence                                                             | Status                                                              |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------- | ------------------------------------------------------------------- |
| PostgreSQL or cloud (Neon, Supabase)                                                | `config/config.js` (`DATABASE_URL`, TLS), `docker-compose.yml`, `.env.example` | `tests/config.test.js`, `figures-pg/` (run on PostgreSQL 16, 28 Oct) | met; pgAdmin screenshots wait for the owner                         |
| Sequelize connected, `sequelize-cli init`                                           | `.sequelizerc`, `config/`, `migrations/`, `seeders/`, `src/models/index.js`    | `tests/migrations.test.js` runs the real `sequelize-cli`             | met                                                                 |
| Domain model (continues lab 1: diagrams)                                            | `src/models/diagram.js`, `project.js`                                          | `tests/diagrams.test.js`                                             | met                                                                 |
| CRUD through Sequelize instead of the array                                         | `src/controllers/diagrams.controller.js`                                       | `tests/diagrams.test.js`, report 3.4                                 | met                                                                 |
| Migration with `addColumn`                                                          | `migrations/…02-add-priority-to-diagrams.js`, `…04-add-revision…`              | `tests/migrations.test.js` (rollback one by one)                     | met; the field in the table: figure `pg-02`                         |
| Seed `demo-*` and `db:seed:all`                                                     | `seeders/`, `seed-data/`                                                       | idempotency and undo test                                            | met                                                                 |
| One-to-many (question 5 and the variant)                                            | `Project.hasMany(Diagram)`, `Diagram.belongsTo(Project)`, FK `projectId`       | `tests/projects-patch.test.js`                                       | met                                                                 |
| 409 on a duplicate (question 7)                                                     | `error-handler.js` (`SequelizeUniqueConstraintError`)                          | `POST /projects` with a taken name                                   | met                                                                 |
| `limit`/`offset` paging (question 6)                                                | `list-query.js`, `findAndCountAll`, `X-Total-Count`                            | `tests/paging.test.js`                                               | met                                                                 |
| Report content: ORM theory, listings, Postman shots, migration, answers, conclusion | `report.md`, `report.en.md` (built by `tools/build.js`)                        | report linter clean                                                  | met; the Postman window is the owner's                              |
| Control questions n−1, n, n+1 (variant 26 of 10: questions 5, 6, 7)                 | report 3.11                                                                    | questions 5, 6, 7 answered                                           | met; the count (10) is taken from the condition, owner decision (д) |
| Branch `lab12`, PDF to the LMS                                                      | branch name in the README                                                      | —                                                                    | owner only                                                          |

## Teacher requirements (even variant)

| Requirement                                                 | Where met                                                                                                                                                                | Evidence                                          | Status                                                                                                           |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Request log goes to a DB table                              | `src/middleware/request-log.js`, table `RequestLogs`, migration 03                                                                                                       | `tests/log-retention.test.js`, `outage.test.js`   | met                                                                                                              |
| A failed log write gives 500 from a real failure, no button | the row is written before the route, the error goes to `errorHandler`; reproduce by undoing the migrations under a running server or stopping the DB (README, section 7) | `tests/outage.test.js`, `figures/11-real-500.png` | met (decision (б) in effect: no button); this lab is a JSON API, the styled HTML 500 page belongs to Practical 1 |
| 404 and 500 in one format                                   | `error-handler.js` (`{ error, details }`), 503 when the DB is unreachable                                                                                                | `tests/negative.test.js`, `http-extra.test.js`    | met                                                                                                              |
| Whitespace values, lengths, number `>= 0`, huge numbers     | `validate.js`, model, `CHECK` in migrations                                                                                                                              | `tests/negative.test.js`, `NEGATIVE-TESTS.md`     | met                                                                                                              |
| Limits in a separate file                                   | `limits.json`                                                                                                                                                            | `tests/config.test.js`                            | met                                                                                                              |
| Creation time on a record                                   | `createdAt` in responses                                                                                                                                                 | `tests/diagrams.test.js`                          | met                                                                                                              |
| No secrets, `.env.example` present                          | `.env.example`, `.gitignore`                                                                                                                                             | repository check                                  | met                                                                                                              |
| README: what is done, how to run, branch (RU and EN)        | `README.md`, `README.en.md`                                                                                                                                              | —                                                 | met                                                                                                              |
| SQLite or PostgreSQL                                        | both supported through `.env`                                                                                                                                            | tests on SQLite, run on PostgreSQL 16             | waits for owner decision (в)                                                                                     |
| DB structure and Postman screenshots                        | `figures-pg/` (script and psql), `postman_collection.json`                                                                                                               | —                                                 | owner only                                                                                                       |

## Gaps found and fixed in this pass

| Gap                                                                                                                                            | Priority                       | What was done                                                                                |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | -------------------------------------------------------------------------------------------- |
| The report conclusion said "not run on PostgreSQL" and "118 tests" while section 3.1 and the README said the opposite, and there are 120 tests | high (a visible contradiction) | `report.tpl.md` and `report.en.tpl.md` aligned with the facts, reports rebuilt, linter clean |
| `AUDIT.md` and `NOTES.md` were stale (51 tests, "PostgreSQL not checked")                                                                      | medium                         | updated                                                                                      |
| `RequestLogs` grows without limit                                                                                                              | low                            | rows older than 30 days are purged (`startLogRetention`), closed                             |

No feature beyond the condition was added. No code or test change was needed: the existing 120 tests are green.

## Owner decisions (both options prepared)

| Decision           | Option A                                                                            | Option B                                                                 | Effort and risk                                                                                |
| ------------------ | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| (в) Database       | PostgreSQL as the main one (current): closer to the condition, needs Docker or Neon | SQLite only: simpler defence, departs from "PostgreSQL" in the condition | both already work through `.env`, no code change; the report must describe only the chosen one |
| (б) 500 page       | real DB failure (current)                                                           | button                                                                   | a button contradicts the 16 Oct remark, do not                                                 |
| (д) Question count | 10, answers 5–7 (current)                                                           | another count if the condition changes                                   | edit section 3.11, 10 minutes                                                                  |

## Owner only: exact operations

Postman (collection `postman_collection.json`, server `npm start` on PostgreSQL, port from `.env`); each shot shows the URL, method, status and body:

1. `GET /diagrams` — 200, an array from the DB.
2. `GET /diagrams/1` — 200, one record.
3. `POST /diagrams` with the body from `requests.http` — 201 and a `Location` header.
4. `PUT /diagrams/1` — 200, `updatedAt` changed.
5. `PATCH /diagrams/1` with `{"priority":"high"}` — 200.
6. `POST /diagrams` with a whitespace-only `title` — 400.
7. `POST /projects` twice with the same name — the second answer is 409.
8. `GET /projects/1/diagrams` — the diagrams of a project (one-to-many).
9. `DELETE /diagrams/<id>` — 204, the repeat — 404.

pgAdmin or DBeaver (connection to `dslkit`): structure of `Diagrams` with the `priority` column (the migration), structure of `Projects` and the `projectId` foreign key, `SequelizeMeta` with five migrations, `RequestLogs` rows, data after the seed. For the 500 figure: stop the container (`docker compose stop db`), run `GET /diagrams`, shoot the 500 answer (or 503 for `/health`), then `docker compose start db`.

## For the independent reviewer

1. "Looks required but does nothing": `down` of every migration on PostgreSQL (not only SQLite) and a repeated `db:reset`.
2. Log failure: with the DB stopped the answer is really 500 or 503, not a silent success; with `RequestLogs` rolled back under a running server, 500.
3. Report section 3.11: questions 5, 6, 7 for variant 26 of 10.
4. Run from scratch by the README in a fresh copy, `.env` made from `.env.example`.

## Second pass (3 Dec 2026)

- Fixed: the project seed failed on PostgreSQL (`relation "diagrams" does not exist`); names are quoted, regression in `tests/pg/postgres.pg.js`.
- `npm test`: 128 of 128, coverage 100 / 100 / 100 (threshold in package.json). `npm run test:pg` on PostgreSQL 16 in Docker passes. Container stopped: 503; after start 200 without a server restart.
- Failed log write: 500, and POST, PUT, PATCH, DELETE are not performed (`tests/failures.test.js`). Instead of one shared transaction, the log row is committed first and the action runs after.
- The report is rewritten around PostgreSQL and `report.docx` is built (29 pages). The linter of branch wip/t38-pz-reports passes.
- Not done by the tools (T38 branch, shared files untouched): italic Latin letters (rule of 28 Nov, the generator forbids italics); the "laboratory work" title wording came from patching a temporary copy of tools/docx.js, the stock generator writes "practical class"; pages 3–5, 14, 15 are not full.
- Figures 14 and 15 were taken in SQLite mode (same answers), replace with Postman shots on PostgreSQL. figures-pg were made on 28 Oct by script and psql, not pgAdmin or Postman windows.
- Above, the 120 tests and "no code change" refer to the first pass.

## Third pass: DOCX generator

- The generator of `wip/t38-pz2-report` (751fc9ff) is merged: italic Latin letters, "laboratory work" title page, reviewer from `report.meta.json` (`workType: lab`).
- The DOCX check is part of `npm test` (`docxSuite`): up to date, contents, pages filled at least 85 %, no figure or table at a page edge. The title page, contents and the last pages before and inside appendices are exempt.
- The report has 27 pages. Appendices are merged into six (A–F) so that titles fit one contents line.
- The second pass remarks about italics, the title page and short pages are closed.
