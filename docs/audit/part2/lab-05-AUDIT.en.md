# Lab 5: T37 control audit of 2026-12-05

The detailed list of problems is in `part-2/lab-05-react-api/AUDIT.md`. The report text was not reworked (owner decision of 2026-12-05); the built files were regenerated only because an appended source file changed.

| Requirement                           | Where                                            | Evidence                                    | Status     |
| ------------------------------------- | ------------------------------------------------ | ------------------------------------------- | ---------- |
| axios API service, JWT token          | `src/api.js`                                     | `src/api.test.js`                           | done       |
| List with loading, error and retry    | `src/hooks/useDiagrams.js`                       | `src/App.test.jsx`, `src/negative.test.jsx` | done       |
| Add, delete, edit with rollback       | `src/hooks/useDiagrams.js`                       | `src/App.test.jsx`, `src/coverage.test.jsx` | done       |
| Extra feature: search, paged loading  | `src/components/SearchField.jsx`, `LoadMore.jsx` | `src/paging.test.jsx`                       | done       |
| 100 % coverage enforced by `npm test` | `vite.config.js`                                 | 142 tests, 100 % on all four metrics        | fixed      |
| Unreachable branch of the retry pause | `src/api.js`                                     | removed                                     | fixed      |
| Works with the real lab 3 server      | `shots/shots.mjs`                                | the scenario passed on SQLite               | done       |
| Lab 3 server on PostgreSQL            | –                                                | not run                                     | owner only |
| Independent reviewer (stage 9)        | –                                                | not performed                               | not done   |
