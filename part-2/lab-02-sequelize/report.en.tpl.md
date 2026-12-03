# Lab 2. Databases and the Sequelize ORM

## 1 Purpose of the Work

The purpose is to learn how to connect a PostgreSQL database to a Node.js application, use the Sequelize ORM for models and create, read, update and delete operations, and work with migrations and table relations. The domain continues lab 1: diagrams of DSLKit, a web editor for diagrams as code. The variant is even, so the request log is written to a database table. The source code is in the repository https://github.com/KsushaKhadzhinova/DSLKit-Project, branch lab12.

## 2 Brief Theory

**ORM.** Object-relational mapping links database tables to language objects. A Sequelize model describes a table, and the methods `findAll`, `findByPk`, `create`, `update` and `destroy` turn into SQL. Values are bound safely and validation sits next to the model. Complex queries have to be expressed through the library.

**Migrations and seeds.** A migration has an `up` function that changes the schema and a `down` function that reverts it. Applied migrations are recorded in a service table, so the schema is reproduced on any computer. A seed fills tables with initial records.

## 3 Work Progress

This section describes the database, the models, the routes and the failure checks. Listings are in the appendices: "Database connection settings" in appendix A, "Models and associations" in appendix B, "Diagram model" in appendix C, "Table creation migration" in appendix D, "Priority migration" in appendix E, "Projects table migration" in appendix F, "Diagram seed" in appendix G, "Project seed" in appendix H, "Diagrams controller" in appendix I, "Projects controller" in appendix J, "Request log" in appendix K.

### 3.1 Database and connection

PostgreSQL 16 runs in a container started by `docker compose up -d db`. The connection string is the `DATABASE_URL` variable in `.env`, with a sample in `.env.example`. For Neon and Supabase, encryption with server certificate verification is turned on. The `.sequelizerc` file points the tool at the migration and seed folders. Fast unit tests use a temporary SQLite file, and the main scenarios are checked on PostgreSQL by `npm run test:pg`.

### 3.2 Models and migrations

The diagram model has a title, notation, source text, priority, owner, revision number and project foreign key. The schema is created only by migrations, `sync` is not used. A change of an existing table is shown by the migration that adds `priority` with `addColumn`. Allowed values and lengths are guarded by `CHECK` constraints. The diagrams table is shown in figure 1.

![Diagrams table](figures-pg/pg-02-diagrams-structure.png)

Figure 1 – Structure of the diagrams table in PostgreSQL

The `projectId` column refers to the projects table with `ON DELETE SET NULL`. The projects and log tables are shown in figure 2.

![Projects and log tables](figures-pg/pg-03-projects-logs-structure.png)

Figure 2 – The projects and request log tables

The server version and the tables are shown in figure 3.

![Version and tables](figures-pg/pg-01-version-tables.png)

Figure 3 – Server version and list of tables

The seed holds 32 diagrams and four projects, and a repeated run makes no copies. The rows are shown in figure 4.

![Seed rows](figures-pg/pg-04-seed-rows.png)

Figure 4 – Rows after seeding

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

One record carries its own creation time, as shown in figure 6.

![One record](figures-pg/pg-06-get-one.png)

Figure 6 – One diagram

A missing record gives code 404, shown in figure 7.

![404](figures-pg/pg-07-get-404.png)

Figure 7 – Missing record

A malformed identifier is refused before the database, shown in figure 8.

![400](figures-pg/pg-08-get-400.png)

Figure 8 – Malformed identifier

Creation returns code 201 and the address header, shown in figure 9.

![Create](figures-pg/pg-09-post-201.png)

Figure 9 – Creating a diagram

Blank values, long strings and numbers out of range are refused with a list of fields, shown in figure 10.

![Validation](figures-pg/pg-10-post-400.png)

Figure 10 – Refused data

A full replacement is shown in figure 11.

![Replace](figures-pg/pg-11-put-200.png)

Figure 11 – Replacing a diagram

Deletion returns an empty answer, shown in figure 12.

![Delete](figures-pg/pg-12-delete-204.png)

Figure 12 – Deleting a diagram

A repeated deletion gives code 404, as shown in figure 13.

![Repeated delete](figures-pg/pg-13-delete-404.png)

Figure 13 – Repeated deletion

Length and body size limits are in `limits.json`.

### 3.4 Relation and uniqueness error

One project holds many diagrams, and a diagram belongs to at most one project, defined by `hasMany` and `belongsTo`. Deleting a project keeps its diagrams and clears the reference. A project name is unique and a repeat gives 409, shown in figure 14.

![409](figures/14-projects-conflict.png)

Figure 14 – Project requests and a repeated name

A search before writing does not replace the database constraint, because two simultaneous requests both pass it.

### 3.5 Request log and failures

The log row is written before the action. If writing fails, the action is not performed and the client gets a 5xx error in one format without internal details. Details go to the server console. To reproduce it, drop the log table or run `npx sequelize-cli db:migrate:undo:all` under a running server. The answer is shown in figure 15.

![500](figures/11-real-500.png)

Figure 15 – Answer after a real database failure

With the database container stopped, routes and the health check answer 503, and work resumes after the container starts without a server restart. Log rows older than 30 days are deleted.

### 3.6 Verification

`npm test` runs the unit checks with full line, branch and function coverage. `npm run test:pg` runs on PostgreSQL the migrations with rollback, a repeated seed, record operations, the relation, the 409 answer and the log failure.

## 4 Answers to Control Questions

5. How to implement a one-to-many relation between models? Give an example from your project.

The parent calls `hasMany`, the child calls `belongsTo`, and both name the same foreign key. Here `Project.hasMany(Diagram)` and `Diagram.belongsTo(Project)` use `projectId`. The migration creates the column, and the association tells the library about it. Records are then loaded together with `include`.

6. How to paginate (limit, offset) in Sequelize?

`findAndCountAll` takes `limit`, `offset` and `order` and returns the page in `rows` and the total in `count`. An order is required, otherwise pages overlap, so equal values are ordered by id. Page n starts at offset `(n - 1) * limit`. On large tables a large offset is slow, and filtering by the last received id is used.

7. How to handle a uniqueness error (duplicate entry) when creating a record?

Uniqueness is a `UNIQUE` constraint in the migration. A violation raises `SequelizeUniqueConstraintError` with the field name. The common error handler turns it into 409, because the cause is a repeated value and not a server failure.

## Conclusion

Diagram storage of DSLKit is moved to PostgreSQL with Sequelize. The diagram, project and request log models, five migrations and the seed are made, with record operations, the one-to-many relation, the 409 answer and a mandatory request log. Migrations, seed, operations and failures are checked on PostgreSQL 16.

## Appendix A (mandatory) Database connection settings

{{code:part-2/lab-02-sequelize/config/config.js}}

## Appendix B (mandatory) Models and associations

{{code:part-2/lab-02-sequelize/src/models/index.js}}

## Appendix C (mandatory) Diagram model

{{code:part-2/lab-02-sequelize/src/models/diagram.js}}

## Appendix D (mandatory) Table creation migration

{{code:part-2/lab-02-sequelize/migrations/20261016000001-create-diagrams.js}}

## Appendix E (mandatory) Priority migration

{{code:part-2/lab-02-sequelize/migrations/20261016000002-add-priority-to-diagrams.js}}

## Appendix F (mandatory) Projects table migration

{{code:part-2/lab-02-sequelize/migrations/20261016000005-create-projects.js}}

## Appendix G (mandatory) Diagram seed

{{code:part-2/lab-02-sequelize/seeders/20261016000001-demo-diagrams.js}}

## Appendix H (mandatory) Project seed

{{code:part-2/lab-02-sequelize/seeders/20261016000002-demo-projects.js}}

## Appendix I (mandatory) Diagrams controller

{{code:part-2/lab-02-sequelize/src/controllers/diagrams.controller.js}}

## Appendix J (mandatory) Projects controller

{{code:part-2/lab-02-sequelize/src/controllers/projects.controller.js}}

## Appendix K (mandatory) Request log

{{code:part-2/lab-02-sequelize/src/middleware/request-log.js}}
