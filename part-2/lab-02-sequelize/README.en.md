# Part 2. Lab 2. Databases and the Sequelize ORM

The DSLKit project (diagrams as code, SaaS). Assignment: `materials/text/part-2/Модуль 01…/37. Лабораторная работа 2…`. The work continues [lab 1](../lab-01-node-server): the same `/diagrams` routes, but the data is kept by a database through Sequelize instead of an in-memory array. Reports: [`report.md`](report.md) in Russian, [`report.en.md`](report.en.md) in English (templates `report.tpl.md`, `report.en.tpl.md`; built with `node tools/build.js part-2/lab-02-sequelize` from the repository root). The Russian version of this file is [`README.md`](README.md).

## 1 Database: PostgreSQL

The work uses **PostgreSQL**. The code is the same for any database: Sequelize picks the driver from the settings. SQLite remains only for the tests, so they need no server.

| Mode | How to turn it on |
| --- | --- |
| A local PostgreSQL in a container (main) | `docker compose up -d db`, then set the password `POSTGRES_PASSWORD` and the line `DATABASE_URL=postgres://dslkit:<password>@localhost:5432/dslkit` in `.env` |
| Neon, Supabase, another PostgreSQL | Set `DATABASE_URL` in `.env`; for Neon and Supabase add `DATABASE_SSL=true` (the certificate is verified, the check can only be turned off by `DATABASE_SSL_REJECT_UNAUTHORIZED=false`, better give the certificate authority in `DATABASE_SSL_CA`) |
| SQLite (tests and a quick check) | Set `SQLITE_STORAGE=./dev.sqlite` and leave `DATABASE_URL` unset; the tests do this themselves with a temporary file |

Without `DATABASE_URL` and `SQLITE_STORAGE` the server and the migration commands say what must be set. Keep the password and the connection string only in `.env` (the file is not committed).

## 2 Running

Node.js 22 or newer is required.

```bash
cd part-2/lab-02-sequelize
npm install
cp .env.example .env     # optional
npm run db:migrate       # create the tables, add priority, revision, projectId
npm run db:seed          # 32 demo diagrams and 4 projects
npm run dev              # nodemon; npm start for a plain start
npm test                 # tests
```

Database commands: `db:migrate:undo` rolls back the last migration, `db:seed:undo` removes the demo data, `db:reset` recreates everything from scratch.

**Demo data.** The seed has two files. `…-demo-diagrams.js` adds 32 diagrams owned by `demo` over six notations (BPMN, ERD, UML, DFD, IDEF0, Petri) and five awkward rows (Unicode, markup, SQL-like text, maximum length). `…-demo-projects.js` creates four `Demo: …` projects and links the diagrams to them by notation (one-to-many); the awkward diagrams stay without a project. Running it again duplicates nothing: an existing row is left alone, a deleted one comes back, a diagram the user moved to another project stays there. The undo (`db:seed:undo`) removes only the demo rows. This lab has no passwords, so the seed needs no environment variables.

## 3 What changed compared with lab 1

| Path                                            | Purpose                                                                                                      |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `config/config.js`, `.sequelizerc`              | Connection settings for the application and for `sequelize-cli`                                              |
| `migrations/…-create-diagrams.js`               | Creates the `Diagrams` table (without the `priority` field)                                                  |
| `migrations/…-add-priority-to-diagrams.js`      | Adds the `priority` column with `addColumn`, the rollback drops it                                           |
| `migrations/…-add-revision-to-diagrams.js`      | A numeric `revision` column with a `CHECK` from 0 to 100000                                                  |
| `migrations/…-create-projects.js`               | The `Projects` table with a unique name and the foreign key `Diagrams.projectId`                             |
| `src/models/project.js`                         | The project model, the one-to-many link is set in `src/models/index.js`                                      |
| `seeders/…-demo-diagrams.js`, `…-demo-projects.js` | Initial data: diagrams and projects (the data is in `seed-data/`)                                         |
| `src/models/diagram.js`, `diagram.constants.js` | The Sequelize model and the allowed field values                                                             |
| `src/models/index.js`                           | `createModels(config)`: creates the connection and the models                                                |
| `src/controllers/diagrams.controller.js`        | Calls of `findAll`, `findByPk`, `create`, `update`, `destroy` instead of the array                           |
| `tests/`                                        | HTTP tests on a temporary SQLite database and tests of migrations and seeds through the real `sequelize-cli` |

Routes, data validation, the error format and the response codes stay as in lab 1. Responses now contain the fields `createdAt` and `updatedAt`. The table is created only by migrations, `sequelize.sync()` is not used.

## 4 Checking

`npm test` runs 128 tests on a temporary SQLite file (the fast mode) with a 100 % line, branch and function coverage threshold and checks the reports. The main scenarios on PostgreSQL: `PG_TEST_URL=postgres://… npm run test:pg` (use a throwaway database, the test undoes all migrations).

Failure on PostgreSQL: `docker compose stop db` gives 503 on routes and `GET /health` and nothing is performed. A broken log (`docker compose exec db psql -U dslkit -c 'DROP TABLE "RequestLogs"'`) gives 500 on any request and the data does not change; restore with `npm run db:reset`.

A known remark: `npm audit` shows vulnerabilities in the `nodemon` and `sequelize-cli` chains (development tools). The production run does not use them.

## 5 New in this version: PATCH, the number revision, projects

**PUT and PATCH.** `PUT /diagrams/:id` replaces the record as a whole (a skipped optional field gets its default value, and `projectId` is reset to `null`). `PATCH /diagrams/:id` changes only the sent fields, each one is checked as in `POST`, and an empty body or a body without known fields gives 400. `PUT` is idempotent, while `PATCH` by definition does not have to be.

**The number `revision`.** An integer from 0 to 100000 (the limit `revisionMax` in `limits.json`). Strings, fractions, negative numbers, `null`, `1e999` and numbers above the limit give 400. The same range stands in the model and in the migration `CHECK`. The list can be sorted by this field: `GET /diagrams?sort=revision&order=desc`.

**Projects (one-to-many).** `Project.hasMany(Diagram)`, `Diagram.belongsTo(Project)`, the foreign key `projectId` with `ON DELETE SET NULL`. Routes: `GET /projects`, `POST /projects`, `GET /projects/:id`, `GET /projects/:id/diagrams`, `DELETE /projects/:id`. A project name is unique: a repeat gives **409** (the `SequelizeUniqueConstraintError` error is turned into a response in `error-handler.js`). A diagram with a non-existent `projectId` gets 400.

## 6 Limits, the log and security

Length limits and the body size are in [`limits.json`](limits.json), and the migrations carry CHECK constraints on empty values and length. Every request is written to the `RequestLogs` table (the even variant), and when the write fails the client gets 500. A body that is not JSON gives 415, `OPTIONS` answers 204, and security headers are set on every answer. For TLS with your own certificate authority set `DATABASE_SSL_CA`; in production the certificate check cannot be switched off. Details are in [`AUDIT.md`](AUDIT.md).

## 7 How to cause a 500 with a real failure

The 500 answer is caused by a database failure, not by a button.

- SQLite: run `npm start`, and in a second window run `npx sequelize-cli db:migrate:undo:all`. The tables vanish under the running server, the very first request (`GET /diagrams`) cannot write a row to `RequestLogs` and gets 500 with the body `{ "error": "Internal server error" }`, the details appear only in the server console (`GET /health` stays 200 with SQLite). To restore work: `npm run db:migrate`.
- PostgreSQL (Neon, Supabase or local): stop the database service or container, requests give 500, and `GET /health` answers 503.
- A start with an unreachable database (`SQLITE_STORAGE=/no/such/dir/db.sqlite npm start`) ends with exit code 1 and a message, and the server does not come up.

If `db:migrate` answers `password authentication failed`, a database volume from an earlier run with another password exists: restore that password or remove the volume with `docker compose down -v` (the data is lost).
