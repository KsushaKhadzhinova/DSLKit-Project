# Defects found by the checks (3 December 2026)

Русская версия: [DEFECTS.md](DEFECTS.md). The interface was not changed. How to repeat: [`testing-course/e2e-pw/README.md`](../../testing-course/e2e-pw/README.md).

## Scope and result

| Check                                                                    | Result                                                                                                                                              |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Clean install in a fresh clone                                           | root, `server/` and `react-app/` install and pass tests; gaps in the root README are fixed                                                          |
| End-to-end flows (Chromium, Firefox, WebKit, Pixel 7, iPhone 13; ru, en) | sign up, sign in, create, save, rename, open, export SVG, PNG, draw.io pass; two WebKit failures were a race in the test, fixed (10 of 10 on rerun) |
| axe-core, 30 pages, 2 themes                                             | 1 serious, 1 moderate, 1 minor rule                                                                                                                 |
| Tab order, first 60 steps                                                | no positive `tabindex`; invisible focus flags (skip link, theme switch) were spot-checked and are false positives                                   |
| Lighthouse                                                               | incomplete report, see D6                                                                                                                           |
| Stylelint                                                                | 351 findings in 16 files                                                                                                                            |

## Defects

| No. | Priority | Defect                                                                                                                                                                                                | Where                                               |
| --- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| D1  | P1       | Root `npm audit`: 7 vulnerabilities (1 critical, `cross-spawn`); GitHub reports 128 on the default branch                                                                                             | dependencies                                        |
| D2  | P2       | Low contrast of `.security-badge` in the dark theme (axe: serious)                                                                                                                                    | `/app/settings.html`, `/en/app/settings.html`       |
| D3  | P2       | Logo link has no accessible name on a narrow screen (Lighthouse: `link-name`)                                                                                                                         | editor, welcome, docs                               |
| D4  | P2       | Documentation page is heavy on the mobile profile: performance 0.69, LCP 10.3 s                                                                                                                       | `/app/docs.html` (local server without compression) |
| D5  | P3       | Content outside landmarks `.app-nav__quota` (axe: `region`); empty table header (`empty-table-header`)                                                                                                | 16 application pages; `decision.html`               |
| D6  | P3       | Lighthouse gives no performance score for `/`, `/en/`, editor, sign-in and sign-up (`NO_NAVSTART`), `lhci collect` stops at the first address on this Windows machine; cause unknown, not tried in CI | check tooling                                       |
| D7  | P3       | Error pages ignore the chosen theme (no `data-theme`, only the system theme applies)                                                                                                                  | `/errors/*.html`                                    |
| D8  | P3       | Stylelint: 26 duplicate selectors, 19 descending specificity; the rest is mostly style (203 empty lines before rules)                                                                                 | `site/css/`                                         |

The low SEO score (0.66 and 0.69) of `/app/*` comes from blocking indexing and is not a defect. Accessibility and best practices in Lighthouse are 0.96–1.

## Not checked

Server account mode (`server/`) in a browser, real phones (emulation only), JPEG, HTML, PlantUML and Mermaid export, focus order inside open menus and dialogs, `check:env` on a machine without Git.
