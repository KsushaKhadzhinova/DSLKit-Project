# Analytics layer (DWH) of the course server

Russian version: [DWH.md](DWH.md).

The OLTP part of the server lives in the schema `public` (Sequelize migrations): `Users`, `Diagrams`, `Comments`, `Tags`, `DiagramTags`, `RequestLogs` (six entities). The analytics layer is a separate schema `dwh` in the same PostgreSQL database: a star schema loaded by a timer inside the server. The code is in `course-project/app/server/src/dwh/`.

## Privacy

Only aggregates reach `dwh`: counts per day, notation, user bucket and response class. There are no names, e-mail addresses, IP addresses, paths, diagram titles, diagram source or comment text, and no user or diagram identifiers. A test dumps every table of the schema and checks that seeded personal and project strings are absent.

## Schema

| Table                      | Kind      | Grain and columns                                                                                                                 |
| -------------------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `dim_date`                 | dimension | one day (UTC): `date_key` (YYYYMMDD), `full_date`, `year`, `quarter`, `month`, `day`, `iso_week`, `iso_day_of_week`, `is_weekend` |
| `dim_notation`             | dimension | one notation (UML, BPMN, ERD, DFD, IDEF0, Petri), filled from `diagram.constants.js`                                              |
| `dim_user_bucket`          | dimension | bucket of an owner by the number of diagrams: `0`, `1-2`, `3-9`, `10+`                                                            |
| `fact_diagrams_daily`      | fact      | day x notation x owner bucket: `diagrams_created`                                                                                 |
| `fact_comments_daily`      | fact      | day x notation of the commented diagram: `comments_created`                                                                       |
| `fact_registrations_daily` | fact      | day x bucket of the registered user (by the diagrams the user owns now): `users_registered`                                       |
| `fact_requests_daily`      | fact      | day x response class (`2xx`, `3xx`, `4xx`, `5xx`, `unknown`): `requests`                                                          |
| `etl_runs`                 | audit     | one row per load: time, `status`, `mode` (`full` or `window`), `rows_loaded`, `error_code` (never an error text)                  |
| `schema_migrations`        | service   | applied SQL files                                                                                                                 |

Facts reference the dimensions by foreign keys, every fact has a composite primary key equal to its grain, counts are checked to be positive.

```mermaid
erDiagram
  dim_date ||--o{ fact_diagrams_daily : date_key
  dim_notation ||--o{ fact_diagrams_daily : notation_key
  dim_user_bucket ||--o{ fact_diagrams_daily : owner_bucket_key
  dim_date ||--o{ fact_comments_daily : date_key
  dim_notation ||--o{ fact_comments_daily : notation_key
  dim_date ||--o{ fact_registrations_daily : date_key
  dim_user_bucket ||--o{ fact_registrations_daily : user_bucket_key
  dim_date ||--o{ fact_requests_daily : date_key
```

## Migrations

SQL files `src/dwh/sql/NNN-name.sql` are applied in name order by `src/dwh/migrate.js`, each in its own transaction, under an advisory lock, and recorded in `dwh.schema_migrations`. A broken file is rolled back completely and stops the run. The OLTP migrations of Sequelize are not touched, so the SQLite tests of the API keep working.

```bash
npm run dwh:migrate   # apply
npm run dwh:run       # one load now
npm run dwh:reset     # drop the schema dwh (the OLTP tables stay)
```

## Loading

`src/dwh/scheduler.js` is a `setInterval` scheduler without dependencies: a run never overlaps the previous one, an error is reported and the next run still happens, the timer does not keep the process alive, `stop()` waits for the run in progress. `src/dwh/etl.js` does one load in one transaction:

1. `pg_try_advisory_xact_lock`: if another process is loading, this run is skipped.
2. Mode: `full` for the first load or `DWH_WINDOW_DAYS=0` (from the oldest source row), otherwise `window` (the last N days).
3. Missing dates and notations are added with `ON CONFLICT DO NOTHING`.
4. For every fact the rows of the window are replaced: `DELETE` of the window and `INSERT ... ON CONFLICT DO UPDATE`. A repeated load gives the same result, and a changed source (a user moved to another bucket) is corrected inside the window.
5. A row is written to `etl_runs`. On an error the transaction is rolled back, a `failed` row with the error code is written, the data stays as it was.

The request log is purged after 30 days (`DWH_REQUEST_LOG_RETENTION_DAYS`). So `fact_requests_daily` is recomputed only for the days the log still holds completely (the last retention minus one days), older counts stay as loaded earlier.

## Settings (environment)

| Variable                         | Default | Meaning                                                     |
| -------------------------------- | ------- | ----------------------------------------------------------- |
| `DWH_ENABLED`                    | `false` | start the layer together with the server (needs PostgreSQL) |
| `DWH_INTERVAL_MINUTES`           | `60`    | period of the load, 1 to 1440                               |
| `DWH_WINDOW_DAYS`                | `7`     | days recomputed by a regular load, `0` is a full reload     |
| `DWH_RUN_ON_START`               | `true`  | load right after the start                                  |
| `DWH_REQUEST_LOG_RETENTION_DAYS` | `30`    | must match the retention of the request log                 |

The layer uses the connection settings of the server (`DATABASE_URL`, `DATABASE_SSL`, `DATABASE_SSL_CA`).

## Sample queries

```sql
SELECT n.notation, sum(f.diagrams_created) AS diagrams
FROM dwh.fact_diagrams_daily f JOIN dwh.dim_notation n USING (notation_key)
GROUP BY n.notation ORDER BY diagrams DESC;

SELECT d.year, d.month, b.label, sum(f.diagrams_created) AS diagrams
FROM dwh.fact_diagrams_daily f
JOIN dwh.dim_date d USING (date_key)
JOIN dwh.dim_user_bucket b ON b.bucket_key = f.owner_bucket_key
GROUP BY 1, 2, 3 ORDER BY 1, 2, 3;
```

## Tests

`tests/dwh-scheduler.test.js` (scheduler and settings, no database) and `tests/dwh-db.test.js` (migrations, loads, idempotency, privacy, lock, failure, startup) run against a real PostgreSQL 16: `tests/pg-cluster.js` starts a throwaway cluster with `initdb` and `pg_ctl` from `PG_BIN` (default `C:/Program Files/PostgreSQL/16/bin` or `/usr/lib/postgresql/16/bin`), or uses an existing server from `DWH_TEST_DATABASE_URL` (a role that may create databases). The OLTP tables are created by the real Sequelize migrations on that server. Coverage of `src/**` is 100 percent.
