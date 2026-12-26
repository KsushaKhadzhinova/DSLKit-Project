# UI pass: measurements and screenshots

Playwright (Chromium), 9 pages x ru/en x 1440/768/375 px x light/dark = 216 page loads (108 per run, before = origin/main, after = this branch). The script: `measure.mjs`. Screenshots here are a selection of 8 pages, before and after.

Not measured: the projects list (the page needs a signed-in account and sends a guest to the login), the board with content, states after actions, a real screen reader.

## Result of the measurement

| Check                                                    | Before | After |
| -------------------------------------------------------- | ------ | ----- |
| Font sizes off the type scale                            | 0      | 0     |
| Radii off the radius scale                               | 0      | 0     |
| Text below 4.5:1 (3:1 for large text)                    | 0      | 0     |
| Horizontal overflow                                      | 0      | 0     |
| Links and controls under 24 px high (page runs affected) | 160    | 0     |
| Elements with weight 700                                 | 636    | 108   |

## Words on the page (visible text, 1440 px)

| Page                                                     | Before    | After     |
| -------------------------------------------------------- | --------- | --------- |
| index (ru)                                               | 552       | 519       |
| index (en)                                               | 608       | 573       |
| compare (ru)                                             | 545       | 533       |
| compare (en)                                             | 658       | 645       |
| pricing, privacy, login, register, editor, board (ru/en) | unchanged | unchanged |

Pricing, privacy and the forms carry prices, tax and legal terms, so they were not shortened.
