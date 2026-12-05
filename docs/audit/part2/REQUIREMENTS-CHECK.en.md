# Check against the assignments of labs, practicals and the course project, 2026-12-05

Checked from the repository and local commands. Not a line by line review: report texts, screenshots and answers were not read, applications were not rerun.

## Gaps

| No  | Gap                                                                                                    | Required by                       | Action                                                                 |
| --- | ------------------------------------------------------------------------------------------------------ | --------------------------------- | ---------------------------------------------------------------------- |
| 1   | No `lab22` branch on GitHub (lab 2 is in `lab12`)                                                      | lab 2, section 6                  | create `lab22`                                                         |
| 2   | All submission branches date from 2026-11-14 and differ from `main` (6 to 93 files in the work folder) | all labs and practicals           | update from `main` after the owner decides                             |
| 3   | No `report.docx` for labs 5–8, no PDF for any work                                                     | "PDF report to the course system" | lab reports were cancelled by the owner; save practical PDFs from Word |
| 4   | Tags cannot be updated (`PUT`/`PATCH`)                                                                 | course: 3 entities with full CRUD | add it                                                                 |
| 5   | No `helmet` or `cors` package in the course server                                                     | note structure 2.2.5              | add or explain                                                         |
| 6   | Topic in the note starts with "Разработка"                                                             | checklist C and the chosen topic  | fix                                                                    |
| 7   | Appendices differ from the required A–Г set                                                            | checklist H                       | reorder                                                                |
| 8   | Figures and tables numbered continuously                                                               | checklist E: by section           | fix in the generator                                                   |
| 9   | AI tools are not declared in the note                                                                  | checklist J                       | owner decision (conflicts with her no-AI-mention rule)                 |
| 10  | Assignment sheet, signatures, table of contents update                                                 | checklist C, K                    | owner only                                                             |
| 11  | Course PR 120: draft, 30 failing checks                                                                | submission                        | make green                                                             |

## Conflicting rules

The checklist requires the long dash and "(see figure 2.1)" references; the current report rules of the project forbid both.

## Present

Node.js 24, Git, VS Code, Chrome, Docker, PostgreSQL 15–17, MongoDB 7.0 and 8.2, WSL (Compass and Postman not checked). Public repository; every work has a README and `report.md`. The course project has React, Express, PostgreSQL, JWT, bcrypt, Docker Compose and 20 sources.

## Not checked

Page count and DOCX layout of the note, every report content item, Atlas and Postman screenshots, `docker compose` runs, deployment.
