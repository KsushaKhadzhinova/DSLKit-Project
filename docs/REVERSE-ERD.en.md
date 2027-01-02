# Reverse engineering: SQL and OpenAPI to an ERD

`sqlToErd(text, lang, title)` and `openapiToErd(input, lang, title)` from `site/js/utils/reverse-erd.js` turn existing artefacts into DSLKit ERD code. The result is `{ ok, code, warnings }` or `{ ok: false, reason, warnings }` (`too-large`, `empty`, `syntax`). The code opens in the editor and goes back to SQL with `erdToDdl` (see [ERD-DDL.en.md](ERD-DDL.en.md)).

## SQL (PostgreSQL, SQLite)

- `CREATE TABLE [IF NOT EXISTS]` (also `TEMP`, `UNLOGGED`), the name with a schema (`public.users`, `"s"."t"`), quoted names (`"x"`, `` `x` ``, `[x]`).
- Columns: the type (`character varying(50)` is `varchar(50)`, `double precision` is `double`, `timestamp with time zone` is `timestamptz`), `NOT NULL`, `PRIMARY KEY`, `UNIQUE`, `REFERENCES t (c)`.
- Table constraints: `PRIMARY KEY (...)`, `UNIQUE (...)` (one column), `FOREIGN KEY (...) REFERENCES ...` (one column); `ALTER TABLE ... ADD [CONSTRAINT n] FOREIGN KEY | PRIMARY KEY | UNIQUE`.
- A foreign key becomes the attribute `-> Table` and the relationship `Parent 1:N Child` (`1:1` when the column is unique or primary).
- Everything else (indexes, views, `CHECK`, data) is skipped. Comments `--` and `/* */` are removed.

## OpenAPI (JSON or YAML)

- `components.schemas` (OpenAPI 3) or `definitions` (Swagger 2); a schema with `properties` is an entity.
- Types: `integer` is `int`, `number` is `float`, `boolean` is `bool`, `string` is `string`; formats `date-time`, `date`, `uuid`, `int64`, `binary` and others are mapped. `required` gives `notnull`, the property `id` gives `pk`.
- A property with `$ref` is a foreign key column plus the relationship; an array of `$ref` is a relationship `1:N`; other arrays are skipped.
- YAML: the subset that OpenAPI files use (maps, lists, scalars, quotes, `[a, b]`, `|` and `>` blocks, comments). Anchors, tags and several documents are not supported: the result is `syntax`.

## Safety

No regular expressions with repeated groups: the text is read in one pass over the characters. The input is limited to 1 MiB, 200 tables and 200 columns per table (the rest is skipped with a warning), the YAML depth to 40. No code is executed, nothing is requested over the network. Names that the diagram does not accept are rewritten (with a warning), and duplicates are numbered.
