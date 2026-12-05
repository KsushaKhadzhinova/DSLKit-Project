# Lab 3 audit (T37)

| Requirement                                          | Where                                 | Evidence                                         | Status                                                              |
| ---------------------------------------------------- | ------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------- |
| User model, password hash, PostgreSQL and Sequelize  | `src/models`, `migrations`            | 252 tests on PostgreSQL 16                       | fixed (migrations failed on PostgreSQL)                             |
| Registration, login, JWT, bcrypt                     | `auth.controller.js`                  | `tests/auth.test.js`                             | done                                                                |
| Token check, protected routes, `/profile`            | `src/middleware/auth.js`              | `tests/security.test.js`, `tests/attack.test.js` | done                                                                |
| Additional mechanism (roles and rights)              | `src/permissions.js`, roles in the DB | `tests/users.test.js`, `tests/roles.test.js`     | done                                                                |
| The last administrator cannot be deleted or demoted  | `users.controller.js`                 | `tests/branches.test.js`                         | fixed (permission rows were counted, not users)                     |
| A journal failure gives 500 and the action is undone | `src/transaction.js`, `src/audit.js`  | `tests/journal.test.js`, PostgreSQL run          | fixed                                                               |
| Described error answers and pages                    | `src/error-info.js`                   | `tests/journal.test.js`                          | fixed                                                               |
| `limits.json`, `.env.example`, no secrets            | work folder                           | `tests/config.test.js`                           | done                                                                |
| 100% line, branch and function coverage              | threshold in `npm test`               | SQLite run                                       | fixed                                                               |
| CORS and `?search=` for lab 5                        | `src/middleware/cors.js`              | `tests/cors-search.test.js`                      | done                                                                |
| Control questions 9, 10, 11 of 16                    | `report.md`                           | report linter                                    | done                                                                |
| Russian DOCX                                         | `report.docx`                         | built; `npm run test:docx` fails                 | not done: some pages under 85% filled, three figures at a page edge |
| Figure 12 (test totals)                              | `figures/09-tests.png`                | from an earlier run                              | not done: retake with `node shots/shots.mjs`                        |

## Owner only

Postman screenshots: register (201), login (200), profile with and without a token (200, 401), role change by admin and by a user (200, 403), user deletion (204), refresh (200). Table structure of `Users`, `Roles`, `RolePermissions`, `RequestLogs`, `AuditEvents` in pgAdmin or DBeaver.
