# Contest C, round 3: findings

Suite: `testing-course/e2e-pw/contest-c3` (config `contest-c3.config.js`, workflow `contest-c3.yml`, manual). Screenshots: `reports/contest-c3/shots/<page>-<width>-<theme>.png` (written by the run). Run on 2027-01-01: 54 tests, 45 passed, 9 failed (the 4 defects below, all marked `test.fail`).

Passed: no sideways scroll on editor, lessons, dashboard and docs at 320/375/768/1280 in both themes (except C3-04); axe (contrast included) clean in light and dark except C3-02; Tab order with visible focus ring on all four pages; F1/Escape; tour card inside the screen and closed by Escape at all widths; first lesson; model panel and simulation.

| ID    | Severity | Steps                                                                                                                                                | Screenshot                                    |
| ----- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| C3-01 | Medium   | Open `/app/editor.html` at 320 px: the "Тип связи" select is 18x44 px, unreadable and hard to tap (same as C2-01).                                   | `editor-320-light.png`, `editor-320-dark.png` |
| C3-02 | Medium   | Open `/app/lessons.html` or `/app/docs.html` at 320 px: axe `target-size` (serious) on `#app-search`.                                                | `lessons-320-light.png`, `docs-320-light.png` |
| C3-03 | Low      | Open `/app/docs.html` at 1280 px: the label "Как выглядит код" overlaps "Пропустить".                                                                | `docs-1280-light.png`, `docs-1280-dark.png`   |
| C3-04 | Medium   | Open `/app/editor.html` at 320 px, set the text to 200 %: the page scrolls sideways by 29 px (editor menu groups and buttons wider than the screen). | `editor-text200-320-light.png`                |
