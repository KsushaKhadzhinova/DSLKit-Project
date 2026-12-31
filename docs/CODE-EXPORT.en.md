# Code from diagrams: ORM models and class skeletons

Module: `site/js/export/code-models.js`. Four pure functions, each takes the DSL code and a language of the notes (`ru` or `en`)
and returns `{ ok, code, files, notes }`. `ok` is `false` (and `code` is empty) when the text is not a diagram of the needed notation or has errors.
DSLKit never runs the generated code.

| Function            | Input     | Result                                                                                         |
| ------------------- | --------- | ---------------------------------------------------------------------------------------------- |
| `erdToSequelize`    | ERD       | `models.js`: `sequelize.define` per entity, `belongsTo` and `hasMany` per declared foreign key |
| `erdToPrisma`       | ERD       | `schema.prisma`: PostgreSQL datasource, a `model` per entity, back-relations with unique names |
| `classToTypeScript` | UML class | `model.ts`: interfaces and classes, parents first                                              |
| `classToJava`       | UML class | one `Name.java` per type with imports; `code` joins them with `// ---- Name.java ----` lines   |

## Rules: strictly by the diagram

- Only what is drawn is generated. A relationship without a declared foreign key (`fk -> Entity`) and an N:M relationship give a note, not an association or a table. A foreign key to an entity without a single primary key gives a note.
- A type without a counterpart (`geometry2`) becomes `TEXT` (Sequelize) or `String` (Prisma), with a note.
- ERD: `pk`, `unique`, `notnull` and the alternate key groups (`ak1`) become `primaryKey`, `unique`, `allowNull`, `indexes` (Sequelize) and `@id`, `@@id`, `@unique`, `@@unique` (Prisma). In Prisma, a column without `pk` and `notnull` is optional (`?`), except arrays.
- UML class: `extends` is the first parent only (the rest give a note); realization and generalization towards an interface give `implements`; an association, aggregation or composition becomes a field of the source class (named by the role, a multiplicity above one gives a list); a dependency gives nothing. Interface attributes are skipped with a note.
- Operation bodies are stubs (`throw new Error('Not implemented')` in TypeScript, `UnsupportedOperationException` in Java); a constructor is an operation named as the class without a type.

## Golden files

`labs/06-async-api-storage/golden-code/`, test `code-models.test.js`. Refresh: `UPDATE_GOLDEN=1 node --test labs/06-async-api-storage/code-models.test.js`, then review the diff.
