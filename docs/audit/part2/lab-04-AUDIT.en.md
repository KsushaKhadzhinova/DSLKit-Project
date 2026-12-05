# Lab 4 audit (T37)

| Requirement                                                                                      | Status                                            |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| Vite, `useState`, `useEffect` with `localStorage`, CRUD, filtering and sorting, extra effects    | done (tests in `src/`)                            |
| Damaged record removed on its own, `memo`, `maxLength`, whitespace and limits                    | done                                              |
| Cap of 200 under two submits before a redraw                                                     | done, new test                                    |
| 100 % coverage with a threshold                                                                  | fixed (was 97 % of lines)                         |
| Flaky tests under load (5 timeouts)                                                              | fixed: 30 s timeout, one retry                    |
| Unused `components/ErrorBoundary.jsx`, port outside 5301-5309                                    | fixed                                             |
| Accessibility (axe)                                                                              | done; responsiveness not rechecked by hand        |
| Report DOCX (Russian), answers 9-11                                                              | done, T38 linter clean                            |
| 500 page by a real failure                                                                       | waiting for a decision (`lab-04-500-VARIANTS.md`) |
| Screenshots (current figures are stale: no notation filter in figure 1), PDF upload, branch `24` | owner only                                        |

Tooling note: the DOCX builder exists only on `wip/t38-pz1-screenshots` and prints "practical" on the title page. The report was built with a temporary copy patched to "lab work"; shared tools are unchanged.
