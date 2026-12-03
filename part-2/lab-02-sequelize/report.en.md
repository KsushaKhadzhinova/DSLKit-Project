# Lab 2. Databases and the Sequelize ORM

## 1 Purpose of the Work

The purpose is to learn how to connect a PostgreSQL database to a Node.js application, use the Sequelize ORM for models and create, read, update and delete operations, and work with migrations and table relations. The domain continues lab 1: diagrams of DSLKit, a web editor for diagrams as code. The variant is even, so the request log is written to a database table. The source code is in the repository https://github.com/KsushaKhadzhinova/DSLKit-Project, branch lab12.

The work connects the server to a database, describes the domain models, replaces in-process storage with persistent storage, adds a field by a separate migration and seeds the database. Requests and automated tests check the result, so each statement of the report is backed by an observed answer.

DSLKit stores diagrams defined by text. In the previous work records lived in process storage and vanished on restart. The database removes this and lets several server copies share the data.

The tasks are to set up the database server, connect the library, describe the diagram and project models, replace the temporary storage with library calls, add a field by a migration and seed the tables.

Routes and the response format of the previous work are kept. Invalid input does not crash the server, and a database failure gives a clear answer without internal details.

## 2 Brief Theory

**ORM.** Object-relational mapping links database tables to language objects. A Sequelize model describes a table, and the methods `findAll`, `findByPk`, `create`, `update` and `destroy` turn into SQL. Values are bound safely and validation sits next to the model. Complex queries have to be expressed through the library.

**Migrations and seeds.** A migration has an `up` function that changes the schema and a `down` function that reverts it. Applied migrations are recorded in a service table, so the schema is reproduced on any computer. A seed fills tables with initial records.

**Relations.** One-to-many means that one parent record groups several child records. It is stored as a foreign key in the child table, and the database refuses a link to a missing record. A delete rule says what happens to the children.

**Database constraints.** Application checks give the client a clear message but do not protect data written past the server. Lengths, allowed values and uniqueness are therefore repeated in the database.

**Response codes.** Reading and changing give 200, creation 201, deletion 204. Invalid data gives 400, a missing record 404, a repeated unique value 409 and an unreachable database 503.

**Connection pool.** The library keeps several open connections and lends them to requests, so new connections appear after a database restart without restarting the application.

**Integrity.** The database runs each query atomically and checks constraints at once, so concurrent requests cannot create two projects with one name.

**Pagination.** Large selections are returned in pages. The page size and offset come in the request and are checked by the server.

## 3 Work Progress

This section describes the database, the models, the routes and the failure checks. Listings are in the appendices: "Settings" in appendix A, "Models" in appendix B, "Migrations" in appendix C, "Seeds" in appendix D, "Controllers" in appendix E, "Request log" in appendix F.

### 3.1 Database and connection

All connection settings come from the environment, so no password reaches the source code or the repository. Without any setting the start stops with a message naming the variable to set.

PostgreSQL 16 runs in a container started by `docker compose up -d db`. The connection string is the `DATABASE_URL` variable in `.env`, with a sample in `.env.example`. For Neon and Supabase, encryption with server certificate verification is turned on. The `.sequelizerc` file points the tool at the migration and seed folders. Fast unit tests use a temporary SQLite file, and the main scenarios are checked on PostgreSQL by `npm run test:pg`.

The container publishes its port on the local computer only and keeps data in a volume. The start consists of installing dependencies, filling the environment file, starting the container, running migrations and seeds and starting the server.

The health route queries the database and answers 200 or 503. These probes are not written to the log.

The server starts even without a database, reports the reason to the console and answers that the service is unavailable. On a stop signal it finishes running requests and closes the connection.

### 3.2 Models and migrations

The diagram model has a title, notation, source text, priority, owner, revision number and project foreign key. The schema is created only by migrations, `sync` is not used. A change of an existing table is shown by the migration that adds `priority` with `addColumn`. Allowed values and lengths are guarded by `CHECK` constraints. The diagrams table is shown in figure 1.

![Diagrams table](figures-pg/pg-02-diagrams-structure.png)

Figure 1 – Structure of the diagrams table in PostgreSQL

The `projectId` column refers to the projects table with `ON DELETE SET NULL`. The projects and log tables are shown in figure 2.

![Projects and log tables](figures-pg/pg-03-projects-logs-structure.png)

Figure 2 – The projects and request log tables

Every migration has a reverse function that removes only what it added, so other constraints of the table stay. Tests undo the migrations one by one and run them again.
The server version and the tables are shown in figure 3.

![Version and tables](figures-pg/pg-01-version-tables.png)

Figure 3 – Server version and list of tables

The seed holds 32 diagrams and four projects, and a repeated run makes no copies. The rows are shown in figure 4.

![Seed rows](figures-pg/pg-04-seed-rows.png)

Figure 4 – Rows after seeding

The seed includes titles in several languages, markup, a query-like string and a title of the maximum length. All are stored as plain text, because values are passed apart from the query text.

The check on PostgreSQL found a defect: the project seed query named tables without quotes and the server did not find them. The names are quoted now and an automated test covers it.

### 3.3 Record operations

Routes and the error format are kept from lab 1, and the controller layer is changed. The routes are mapped to methods in table 1.

Table 1 – Routes and Sequelize methods

| Route | Method | Response |
|---|---|---|
| `GET /diagrams` | `findAndCountAll` | 200 |
| `GET /diagrams/:id` | `findByPk` | 200 or 404 |
| `POST /diagrams` | `create` | 201 or 400 |
| `PUT /diagrams/:id` | `update` | 200 or 404 |
| `PATCH /diagrams/:id` | instance `update` | 200 or 404 |
| `DELETE /diagrams/:id` | `destroy` | 204 or 404 |

The list supports paging, sorting, a notation filter and a title search. The total count is sent in `X-Total-Count`. The list answer is shown in figure 5.

![List](figures-pg/pg-05-get-list.png)

Figure 5 – List of diagrams

Without parameters the whole list comes ordered by id. A page holds at most one hundred records and the offset is limited to a million.

One record carries its own creation time, as shown in figure 6.

![One record](figures-pg/pg-06-get-one.png)

Figure 6 – One diagram

The id and both times are set by the server and the database, client values for them are ignored.

A missing record gives code 404, shown in figure 7.

![404](figures-pg/pg-07-get-404.png)

Figure 7 – Missing record

The message names the missing record. An unknown address answers in the same format.

A malformed identifier is refused before the database, shown in figure 8.

![400](figures-pg/pg-08-get-400.png)

Figure 8 – Malformed identifier

The id is checked as digits within the integer range of the database, otherwise a huge number would cause a server error.

Creation returns code 201 and the address header, shown in figure 9.

![Create](figures-pg/pg-09-post-201.png)

Figure 9 – Creating a diagram

The address header lets the client read the new record. Unknown body fields are dropped.

Blank values, long strings and numbers out of range are refused with a list of fields, shown in figure 10.

![Validation](figures-pg/pg-10-post-400.png)

Figure 10 – Refused data

The list names every wrong field and the reason, so all values are fixed at once.

A full replacement is shown in figure 11.

![Replace](figures-pg/pg-11-put-200.png)

Figure 11 – Replacing a diagram

`PUT` replaces the whole record and omitted optional fields take defaults. `PATCH` changes only the sent fields, each one checked the same way, and an empty body is refused.

Deletion returns an empty answer, shown in figure 12.

![Delete](figures-pg/pg-12-delete-204.png)

Figure 12 – Deleting a diagram

Reading the deleted record answers that it is missing. The project of the diagram is not changed.

A repeated deletion gives code 404, as shown in figure 13.

![Repeated delete](figures-pg/pg-13-delete-404.png)

Figure 13 – Repeated deletion

A repeated deletion changes nothing, only the answer differs, so a client can safely retry.

Length and body size limits are in `limits.json`.

### 3.4 Relation and uniqueness error

One project holds many diagrams, and a diagram belongs to at most one project, defined by `hasMany` and `belongsTo`. Deleting a project keeps its diagrams and clears the reference. A project name is unique and a repeat gives 409, shown in figure 14.

![409](figures/14-projects-conflict.png)

Figure 14 – Project requests and a repeated name

A search before writing does not replace the database constraint, because two simultaneous requests both pass it.

Project routes mirror diagram routes: a paged list, creation, reading one project, listing its diagrams and deletion. A diagram cannot refer to a missing project: the application answers 400, and the foreign key protects the table. Deleting a project keeps its diagrams without a project. A missing project gives 404 and a project without diagrams an empty list.

### 3.5 Request log and failures

The log row is written before the action. If writing fails, the action is not performed and the client gets a 5xx error in one format without internal details. Details go to the server console. To reproduce it, drop the log table or run `npx sequelize-cli db:migrate:undo:all` under a running server. The answer is shown in figure 15.

![500](figures/11-real-500.png)

Figure 15 – Answer after a real database failure

The order is deliberate: the log row is committed first and the data is touched after it. A change without a log row is impossible, and a failed request stays recorded. The status code is added to the row after the answer is sent.

With the database container stopped, routes and the health check answer 503, and work resumes after the container starts without a server restart. Log rows older than 30 days are deleted.

### 3.6 Verification

`npm test` runs the unit checks with full line, branch and function coverage. `npm run test:pg` runs on PostgreSQL the migrations with rollback, a repeated seed, record operations, the relation, the 409 answer and the log failure.

Unit checks cover blank values, length limits, negative and huge numbers, a malformed or oversized body and unsupported methods. A separate check breaks the log and confirms that nothing is created, changed or deleted.

## 4 Answers to Control Questions

5. How to implement a one-to-many relation between models? Give an example from the project.

The parent calls `hasMany`, the child calls `belongsTo`, and both name the same foreign key. Here `Project.hasMany(Diagram)` and `Diagram.belongsTo(Project)` use `projectId`. The migration creates the column, and the association tells the library about it. Records are then loaded together with `include`.

6. How to paginate (limit, offset) in Sequelize?

`findAndCountAll` takes `limit`, `offset` and `order` and returns the page in `rows` and the total in `count`. An order is required, otherwise pages overlap, so equal values are ordered by id. Page n starts at offset `(n - 1) * limit`. On large tables a large offset is slow, and filtering by the last received id is used.

7. How to handle a uniqueness error (duplicate entry) when creating a record?

Uniqueness is a `UNIQUE` constraint in the migration. A violation raises `SequelizeUniqueConstraintError` with the field name. The common error handler turns it into 409, because the cause is a repeated value and not a server failure.

For question 5, loading related records in one query avoids a query per record, and `belongsToMany` serves many-to-many relations.

For question 6, page parameters arrive as strings and are checked and converted to integers within bounds.

For question 7, only the name of the taken field is returned to the client.

## Conclusion

Diagram storage of DSLKit is moved to PostgreSQL with Sequelize. The diagram, project and request log models, five migrations and the seed are made, with record operations, the one-to-many relation, the 409 answer and a mandatory request log. Migrations, seed, operations and failures are checked on PostgreSQL 16.

## Appendix A (mandatory) Settings

```js
const { readFileSync } = require('node:fs');

try {
  process.loadEnvFile();
} catch {
  // .env is optional, the settings may come from the environment
}

// PostgreSQL is the database of the work: DATABASE_URL points to it (a local one from docker-compose.yml, Neon, Supabase).
// SQLITE_STORAGE selects a SQLite file instead, the tests use it with a temporary file so that they need no server.
// With DATABASE_SSL=true the server certificate is verified; only DATABASE_SSL_REJECT_UNAUTHORIZED=false turns that off.
// DATABASE_SSL_CA is a path to a PEM file with the certificate authority, the safe way to trust a private or self-signed server.
const fromEnv = () => {
  const { DATABASE_URL, DATABASE_SSL, DATABASE_SSL_REJECT_UNAUTHORIZED, DATABASE_SSL_CA, SQLITE_STORAGE, NODE_ENV } = process.env;
  if (!DATABASE_URL) {
    if (SQLITE_STORAGE) return { dialect: 'sqlite', storage: SQLITE_STORAGE, logging: false };
    throw new Error('DATABASE_URL is not set: copy .env.example to .env and start the database (docker compose up -d db), or set SQLITE_STORAGE to use a SQLite file');
  }
  if (NODE_ENV === 'production' && (DATABASE_SSL !== 'true' || DATABASE_SSL_REJECT_UNAUTHORIZED === 'false')) {
    throw new Error('In production DATABASE_SSL=true is required and certificate checks cannot be turned off, use DATABASE_SSL_CA instead');
  }
  return {
    use_env_variable: 'DATABASE_URL',
    dialect: 'postgres',
    logging: false,
    ...(DATABASE_SSL === 'true' && { dialectOptions: { ssl: { require: true, rejectUnauthorized: DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false', ...(DATABASE_SSL_CA && { ca: readFileSync(DATABASE_SSL_CA, 'utf8') }) } } }),
  };
};

// The settings are read when a block is asked for, so a missing setting is reported where the database is needed
// and not at the moment this file is loaded. The same block serves every environment, the tests set SQLITE_STORAGE.
module.exports = {
  get development() {
    return fromEnv();
  },
  get test() {
    return fromEnv();
  },
  get production() {
    return fromEnv();
  },
};
```

## Appendix B (mandatory) Models

```js
const { Sequelize } = require('sequelize');
const { defineDiagram } = require('./diagram');
const { defineRequestLog } = require('./request-log');
const { defineProject } = require('./project');
const allConfigs = require('../../config/config');

// Builds the connection from config/config.js; NODE_ENV picks the block.
const createModels = (config = allConfigs[process.env.NODE_ENV || 'development']) => {
  const { use_env_variable: urlVariable, ...options } = config;
  const sequelize = urlVariable ? new Sequelize(process.env[urlVariable], options) : new Sequelize(options);
  const Diagram = defineDiagram(sequelize);
  const Project = defineProject(sequelize);
  // One-to-many: a project has many diagrams, a diagram belongs to one project. Deleting a project clears projectId of its diagrams.
  Project.hasMany(Diagram, { foreignKey: 'projectId', as: 'diagrams', onDelete: 'SET NULL' });
  Diagram.belongsTo(Project, { foreignKey: 'projectId', as: 'project' });
  return { sequelize, Diagram, Project, RequestLog: defineRequestLog(sequelize) };
};

module.exports = { createModels };
```

```js
const { DataTypes } = require('sequelize');
const { NOTATIONS, PRIORITIES, DEFAULT_PRIORITY, LIMITS } = require('./diagram.constants');

// The table is created by migrations, never by sequelize.sync().
const defineDiagram = (sequelize) =>
  sequelize.define('Diagram', {
    title: { type: DataTypes.STRING(LIMITS.title), allowNull: false, validate: { len: [1, LIMITS.title] } },
    notation: { type: DataTypes.STRING(10), allowNull: false, validate: { isIn: [NOTATIONS] } },
    sourceCode: { type: DataTypes.TEXT, allowNull: false, validate: { len: [1, LIMITS.sourceCode] } },
    priority: { type: DataTypes.STRING(10), allowNull: false, defaultValue: DEFAULT_PRIORITY, validate: { isIn: [PRIORITIES] } },
    owner: { type: DataTypes.STRING(LIMITS.owner), allowNull: false, validate: { len: [1, LIMITS.owner] } },
    // A counter that is never negative, the same range as the CHECK in the migration.
    revision: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, validate: { isInt: true, min: 0, max: LIMITS.revisionMax } },
    // Foreign key of the one-to-many link, see the associations in index.js.
    projectId: { type: DataTypes.INTEGER, allowNull: true },
  });

module.exports = { defineDiagram };
```

## Appendix C (mandatory) Migrations

```js
// A migration is a snapshot, so the allowed values and limits are copied here instead of imported.
const NOTATIONS = ['UML', 'BPMN', 'ERD', 'DFD', 'IDEF0', 'Petri'];
const LIMITS = { title: 80, owner: 60 };

module.exports = {
  async up(queryInterface, Sequelize) {
    const { fn, col, where, Op } = Sequelize;
    await queryInterface.createTable('Diagrams', {
      id: { allowNull: false, autoIncrement: true, primaryKey: true, type: Sequelize.INTEGER },
      title: { allowNull: false, type: Sequelize.STRING(LIMITS.title) },
      notation: { allowNull: false, type: Sequelize.STRING(10) },
      sourceCode: { allowNull: false, type: Sequelize.TEXT },
      owner: { allowNull: false, type: Sequelize.STRING(LIMITS.owner) },
      createdAt: { allowNull: false, type: Sequelize.DATE },
      updatedAt: { allowNull: false, type: Sequelize.DATE },
    });
    await queryInterface.addConstraint('Diagrams', {
      type: 'check',
      fields: ['notation'],
      name: 'diagrams_notation_check',
      where: { notation: { [Op.in]: NOTATIONS } },
    });
    // The API trims and checks every text, these checks keep the table clean for any other writer (SQLite does not enforce VARCHAR length).
    for (const column of ['title', 'owner', 'sourceCode']) {
      await queryInterface.addConstraint('Diagrams', {
        type: 'check',
        fields: [column],
        name: `diagrams_${column}_not_blank`,
        where: where(fn('length', fn('trim', col(column))), { [Op.gt]: 0 }),
      });
    }
    for (const column of ['title', 'owner']) {
      await queryInterface.addConstraint('Diagrams', {
        type: 'check',
        fields: [column],
        name: `diagrams_${column}_length`,
        where: where(fn('length', col(column)), { [Op.lte]: LIMITS[column] }),
      });
    }
  },

  async down(queryInterface) {
    await queryInterface.dropTable('Diagrams');
  },
};
```

```js
const PRIORITIES = ['low', 'normal', 'high'];

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('Diagrams', 'priority', {
      allowNull: false,
      type: Sequelize.STRING(10),
      defaultValue: 'normal',
    });
    await queryInterface.addConstraint('Diagrams', {
      type: 'check',
      fields: ['priority'],
      name: 'diagrams_priority_check',
      where: { priority: { [Sequelize.Op.in]: PRIORITIES } },
    });
  },

  async down(queryInterface) {
    await queryInterface.removeConstraint('Diagrams', 'diagrams_priority_check');
    if (queryInterface.sequelize.getDialect() === 'sqlite') {
      // The generic removeColumn rebuilds a SQLite table from its columns only and loses every CHECK,
      // while the native DROP COLUMN (SQLite 3.35+) leaves the rest of the table as it was.
      await queryInterface.sequelize.query('ALTER TABLE `Diagrams` DROP COLUMN `priority`');
    } else {
      await queryInterface.removeColumn('Diagrams', 'priority');
    }
  },
};
```

```js
// A migration is a snapshot, so the limit is copied here instead of imported.
const NAME_MAX = 80;

// One project has many diagrams (one-to-many). The name is unique, a second project with the same name is a database error
// that the API turns into 409. Deleting a project keeps its diagrams and clears their projectId.
module.exports = {
  async up(queryInterface, Sequelize) {
    const { fn, col, where, Op } = Sequelize;
    await queryInterface.createTable('Projects', {
      id: { allowNull: false, autoIncrement: true, primaryKey: true, type: Sequelize.INTEGER },
      name: { allowNull: false, unique: true, type: Sequelize.STRING(NAME_MAX) },
      createdAt: { allowNull: false, type: Sequelize.DATE },
      updatedAt: { allowNull: false, type: Sequelize.DATE },
    });
    await queryInterface.addConstraint('Projects', {
      type: 'check',
      fields: ['name'],
      name: 'projects_name_not_blank',
      where: where(fn('length', fn('trim', col('name'))), { [Op.gt]: 0 }),
    });
    await queryInterface.addColumn('Diagrams', 'projectId', {
      allowNull: true,
      type: Sequelize.INTEGER,
      references: { model: 'Projects', key: 'id' },
      onDelete: 'SET NULL',
    });
    await queryInterface.addIndex('Diagrams', ['projectId'], { name: 'diagrams_project_id' });
  },

  async down(queryInterface) {
    await queryInterface.removeIndex('Diagrams', 'diagrams_project_id');
    if (queryInterface.sequelize.getDialect() === 'sqlite') {
      // The generic removeColumn would rebuild the table and lose every CHECK, see the priority migration.
      await queryInterface.sequelize.query('ALTER TABLE `Diagrams` DROP COLUMN `projectId`');
    } else {
      await queryInterface.removeColumn('Diagrams', 'projectId');
    }
    await queryInterface.dropTable('Projects');
  },
};
```

## Appendix D (mandatory) Seeds

```js
const { ROWS } = require('../seed-data/diagrams');

// Every seeded row has this owner, so the seed can tell its rows from the ones users created.
const MARKER = 'demo';

// Idempotent per row: a row that is already there is left alone, a deleted one comes back, nothing is duplicated.
module.exports = {
  async up(queryInterface) {
    const now = new Date();
    for (const row of ROWS) {
      const exists = await queryInterface.rawSelect('Diagrams', { where: { owner: MARKER, title: row.title } }, ['id']);
      if (!exists) await queryInterface.bulkInsert('Diagrams', [{ ...row, owner: MARKER, createdAt: now, updatedAt: now }]);
    }
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.bulkDelete('Diagrams', { owner: MARKER, title: { [Sequelize.Op.in]: ROWS.map((row) => row.title) } });
  },
};
```

```js
const { ROWS } = require('../seed-data/diagrams');
const { PROJECTS, projectFor } = require('../seed-data/projects');

const MARKER = 'demo';

// Runs after the diagram seeder. Idempotent: a project that exists is reused, a diagram is linked only when it has no project yet,
// so a diagram the user moved to another project stays there.
module.exports = {
  async up(queryInterface) {
    const now = new Date();
    for (const project of PROJECTS) {
      const exists = await queryInterface.rawSelect('Projects', { where: { name: project.name } }, ['id']);
      if (!exists) await queryInterface.bulkInsert('Projects', [{ name: project.name, createdAt: now, updatedAt: now }]);
    }
    const sequelize = queryInterface.sequelize;
    for (const row of ROWS) {
      const name = projectFor(row);
      if (!name) continue;
      await sequelize.query(
        'UPDATE "Diagrams" SET "projectId" = (SELECT id FROM "Projects" WHERE name = :name) WHERE owner = :owner AND title = :title AND "projectId" IS NULL',
        { replacements: { name, owner: MARKER, title: row.title } },
      );
    }
  },

  // Deleting a project clears projectId of its diagrams (ON DELETE SET NULL), only the demo projects are removed.
  async down(queryInterface, Sequelize) {
    await queryInterface.bulkDelete('Projects', { name: { [Sequelize.Op.in]: PROJECTS.map((project) => project.name) } });
  },
};
```

## Appendix E (mandatory) Controllers

```js
const { notFound, badRequest } = require('../errors');
const { Op, fn, col, where } = require('sequelize');
const { parseListQuery } = require('../middleware/list-query');
const { NOTATIONS, LIMITS } = require('../models/diagram.constants');

const missing = (id) => notFound(`Diagram ${id} not found`);

const SORTABLE = ['id', 'title', 'notation', 'priority', 'owner', 'revision', 'createdAt'];

// A part of the title is searched with instr (SQLite) or strpos (PostgreSQL) on the lowercased title, not with LIKE,
// so the characters % and _ in the search text are plain characters and need no escaping.
const filterFor = (dialect, { notation, q }) => {
  const conditions = [];
  if (notation !== undefined) conditions.push({ notation });
  if (q !== undefined) conditions.push(where(fn(dialect === 'sqlite' ? 'instr' : 'strpos', fn('lower', col('title')), q), { [Op.gt]: 0 }));
  return conditions.length > 0 ? { [Op.and]: conditions } : {};
};

// Express 5 forwards a rejected promise to the error handler, so no try/catch is needed here.
const createDiagramsController = ({ Diagram, Project }) => {
  // The foreign key is also guarded by the database, but a clear 400 beats a database error for a project that does not exist.
  const ensureProject = async (projectId) => {
    if (projectId === undefined || projectId === null || (await Project.findByPk(projectId))) return;
    throw badRequest('Invalid diagram data', [{ field: 'projectId', message: `project ${projectId} does not exist` }]);
  };

  return {
    // ?limit=&offset=&sort=&order= (see list-query.js). The answer stays an array, the full size comes in X-Total-Count.
    list: async (req, res) => {
      const { limit, offset, sort, order, notation, q } = parseListQuery(req.query, SORTABLE, { notations: NOTATIONS, maxQuery: LIMITS.title });
      const { count, rows } = await Diagram.findAndCountAll({
        where: filterFor(Diagram.sequelize.getDialect(), { notation, q }),
        order: [
          [sort, order.toUpperCase()],
          ['id', 'ASC'],
        ],
        limit,
        offset,
      });
      res.set('X-Total-Count', String(count));
      res.json(rows);
    },

    get: async (req, res, next) => {
      const diagram = await Diagram.findByPk(req.diagramId);
      return diagram ? res.json(diagram) : next(missing(req.diagramId));
    },

    create: async (req, res) => {
      await ensureProject(req.diagramFields.projectId);
      const diagram = await Diagram.create(req.diagramFields);
      res.status(201).location(`/diagrams/${diagram.id}`).json(diagram);
    },

    replace: async (req, res, next) => {
      await ensureProject(req.diagramFields.projectId);
      const [updated] = await Diagram.update(req.diagramFields, { where: { id: req.diagramId } });
      return updated ? res.json(await Diagram.findByPk(req.diagramId)) : next(missing(req.diagramId));
    },

    // PATCH: only the sent fields change, the model validators still run on them.
    update: async (req, res, next) => {
      const diagram = await Diagram.findByPk(req.diagramId);
      if (!diagram) return next(missing(req.diagramId));
      await ensureProject(req.diagramFields.projectId);
      await diagram.update(req.diagramFields);
      return res.json(diagram);
    },

    remove: async (req, res, next) => {
      const removed = await Diagram.destroy({ where: { id: req.diagramId } });
      return removed ? res.status(204).end() : next(missing(req.diagramId));
    },
  };
};

module.exports = { createDiagramsController };
```

```js
const { notFound } = require('../errors');
const { parseListQuery } = require('../middleware/list-query');

const PROJECT_SORTABLE = ['id', 'name', 'createdAt'];
const DIAGRAM_SORTABLE = ['id', 'title', 'notation', 'priority', 'owner', 'revision', 'createdAt'];

const missing = (id) => notFound(`Project ${id} not found`);

// A project groups diagrams. Creating a project with a name that already exists breaks the UNIQUE constraint,
// Sequelize throws SequelizeUniqueConstraintError and the error handler answers 409.
const createProjectsController = ({ Project, Diagram }) => ({
  list: async (req, res) => {
    const { limit, offset, sort, order } = parseListQuery(req.query, PROJECT_SORTABLE);
    const { count, rows } = await Project.findAndCountAll({
      order: [
        [sort, order.toUpperCase()],
        ['id', 'ASC'],
      ],
      limit,
      offset,
    });
    res.set('X-Total-Count', String(count));
    res.json(rows);
  },

  get: async (req, res, next) => {
    const project = await Project.findByPk(req.projectId);
    return project ? res.json(project) : next(missing(req.projectId));
  },

  // The many side of the one-to-many link: all diagrams of one project, with the same paging as /diagrams.
  listDiagrams: async (req, res, next) => {
    const project = await Project.findByPk(req.projectId);
    if (!project) return next(missing(req.projectId));
    const { limit, offset, sort, order } = parseListQuery(req.query, DIAGRAM_SORTABLE);
    const { count, rows } = await Diagram.findAndCountAll({
      where: { projectId: project.id },
      order: [
        [sort, order.toUpperCase()],
        ['id', 'ASC'],
      ],
      limit,
      offset,
    });
    res.set('X-Total-Count', String(count));
    return res.json(rows);
  },

  create: async (req, res) => {
    const project = await Project.create(req.projectFields);
    res.status(201).location(`/projects/${project.id}`).json(project);
  },

  // The diagrams of the project stay, the database clears their projectId (ON DELETE SET NULL).
  remove: async (req, res, next) => {
    const removed = await Project.destroy({ where: { id: req.projectId } });
    return removed ? res.status(204).end() : next(missing(req.projectId));
  },
});

module.exports = { createProjectsController };
```

## Appendix F (mandatory) Request log

```js
const MAX_PATH = 200;

// Request-controlled text is written to the log, so control characters (a new line would forge a log line)
// are replaced and the length is capped. The query string is dropped: it may carry tokens.
const clean = (text, max) =>
  String(text)
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, '?')
    .slice(0, max);

// Even variant: the log goes to a database table, not to a file.
// The row is written before the route runs. If that fails the error goes to the error handler, so the client gets 500.
// The status is added after the response is sent, on a best-effort basis.
const createRequestLogger =
  ({ RequestLog }) =>
  async (req, res, next) => {
    let row;
    try {
      row = await RequestLog.create({
        method: clean(req.method, 10),
        path: clean(req.path, MAX_PATH),
        ip: clean(req.ip ?? 'unknown', 64),
      });
    } catch (error) {
      return next(error);
    }
    res.on('finish', () => {
      row.update({ status: res.statusCode }).catch((error) => console.error('Cannot save the response status to the request log:', error.message));
    });
    return next();
  };

// Personal data (the address of the client, the time and the path of a request) is kept for a limited time only:
// rows older than the retention period are deleted at the start and then once an hour.
const DEFAULT_RETENTION_DAYS = 30;
const HOUR_MS = 60 * 60 * 1000;

const purgeOldLogs = async ({ RequestLog }, days = DEFAULT_RETENTION_DAYS, now = Date.now) => {
  const { Op } = require('sequelize');
  return RequestLog.destroy({ where: { createdAt: { [Op.lt]: new Date(now() - days * 24 * HOUR_MS) } } });
};

// Returns the timer, so a test or a graceful stop can clear it. A failed purge is reported and tried again next hour.
const startLogRetention = (models, days = DEFAULT_RETENTION_DAYS) => {
  const run = () => purgeOldLogs(models, days).catch((error) => console.error('Cannot delete old request log rows:', error.message));
  run();
  return setInterval(run, HOUR_MS).unref();
};

module.exports = { createRequestLogger, clean, purgeOldLogs, startLogRetention };
```
