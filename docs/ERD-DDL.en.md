# ERD → DDL

`erdToDdl(code, lang, dialect)` from `site/js/utils/erd-ddl.js` builds SQL from an ER diagram strictly as drawn. No executable code is generated or run: the result is text only.

## Dialects

- `postgres` (default) — the main dialect: types as in the diagram (`int` → `integer`, `string` → `text`, `bool` → `boolean`), `PRIMARY KEY`, `UNIQUE` (including composite ones from `ak`), `NOT NULL`, `FOREIGN KEY`, indexes.
- `sqlite` — export only: types are reduced to affinities (`INTEGER`, `TEXT`, `REAL`, `NUMERIC`, `BLOB`), foreign keys always inline in `CREATE TABLE`, `PRAGMA foreign_keys = ON;` first.

## What is created

- tables in dependency order; on cycles the foreign keys are added last with `ALTER TABLE` (PostgreSQL);
- `CREATE INDEX "<Table>_<column>_idx"` for each foreign key column that no primary or unique key leads with;
- notes (`-- ...`) instead of invented objects: a relationship without a foreign key, N:M without a junction table, an unknown type, incompatible key types.

Goldens: `labs/06-async-api-storage/golden-ddl/`, refresh with `UPDATE_GOLDEN=1 node --test labs/06-async-api-storage/ddl-golden.test.js`.
