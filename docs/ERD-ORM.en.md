# ERD → Sequelize and Prisma

`erdToOrm(code, format, lang)` from `site/js/utils/erd-orm.js` builds the data model code of an ER diagram strictly as drawn. No executable code is run: the result is text only. In the editor the two files are in the export menu, group "Other programs": "Export Sequelize (.js)" and "Export Prisma (.prisma)". The items are enabled for an ER diagram only.

## Formats

- `sequelize` — an ES module `defineModels(sequelize)` with one `sequelize.define` per entity (`tableName` is the entity name, `timestamps: false`), the primary keys, `allowNull`, `unique`, composite unique keys as `indexes`, then the associations.
- `prisma` — `schema.prisma` with the `generator` and `datasource` (PostgreSQL) blocks and one `model` per entity: `@id` or `@@id([...])`, `@unique`, `@@unique([...])`, native types (`@db.VarChar(120)`, `@db.Decimal(10, 2)`), the relation fields on both sides.

## Relations

- A declared foreign key (`-> Entity`) gives `belongsTo` and `hasMany` (Sequelize) or a `@relation` field with its back field (Prisma). A unique foreign key gives a one to one back field. Two keys between one pair of models, or a self reference, get their own relation names.
- N:M between entities with a single primary key gives `belongsToMany` with the junction table `A_B` (Sequelize) or an implicit many to many (Prisma).
- Notes (`// ...`) instead of invented objects: a relationship without a foreign key, N:M with a composite key, a foreign key to a composite key, an unknown type (`TEXT` or `String` is used).

Goldens: `labs/06-async-api-storage/golden-orm/`, refresh with `UPDATE_GOLDEN=1 node --test labs/06-async-api-storage/orm-golden.test.js`.
