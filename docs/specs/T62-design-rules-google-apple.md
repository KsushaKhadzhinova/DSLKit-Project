# T62 Правила дизайна Google и Apple, правила ИИ-агентов Gemini / Design rules of Google and Apple, Gemini agent rules

Дата 25.12.2026. Этап 1: исследование и план, код не менялся. Вопросы владельцу в конце.

## RU

### 1. Источники и степень уверенности

| Источник                           | Что открыто                                                                                                                                                                                                                            | Уверенность                                      |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Material Design 3 (m3.material.io) | Страницы отдают только оболочку JS, текст не получен (цвет, типографика, формы, motion, состояния не прочитаны). Прочитаны запасные страницы developer.android.com: классы окон и доступность                                          | Низкая для M3, средняя для чисел ниже            |
| Apple HIG                          | Через JSON-точки developer.apple.com прочитаны: Dark Mode, Motion, Text fields, Loading, Feedback, Entering data полностью; Layout, Typography, Color, Accessibility, Buttons, Toolbars частично (около 40 тыс. знаков из 70-280 тыс.) | Средняя; числа ниже взяты из прочитанного текста |
| google-gemini/gemini-cli           | GEMINI.md, CONTRIBUTING.md, LICENSE, .gemini/settings.json, config.yaml, 4 из 14 skills, 5 из 9 commands прочитаны целиком                                                                                                             | Высокая                                          |
| Остальные репозитории организации  | Проверен GEMINI.md в 12 репозиториях: нет нигде, кроме gemini-cli. AGENTS.md и руководство по стилю не проверялись; поиск по коду требует входа; список репозиториев прочитан частично                                                 | Низкая                                           |
| «Правила дизайна Gemini»           | **Не найдены.** В организации нет UI-правил; ai.google.dev и AI Studio отдали 404, design.google/library пуст. Есть только инженерные правила для агентов (GEMINI.md)                                                                  | Нет такого источника                             |

Не проверено: Material 3 по существу (цвет, формы, motion, плотность, состояния), числа HIG для отступов и точек перелома, 9 из 14 skills, 2 из 11 commands.

### 2. Сводная таблица принципов

| Тема                    | Material 3 (прочитано)                                                | Apple HIG (прочитано)                                                                    | Проект сейчас                                                                                   | Решение                                                                                                                                                                    |
| ----------------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Цель касания            | не менее 48 dp, даже если визуально меньше                            | 44x44 pt по умолчанию, минимум 28x28 pt на iOS                                           | 44 px на касании и телефоне, 34 px (область 40) для мыши; порог design-check 24 px (WCAG 2.5.8) | совпадает с HIG; для M3 48 недостижимо без перестройки: взять 44 на касании, 48 только для главных кнопок на телефоне; порог проверки поднять с 24 до 40 мышь / 44 касание |
| Промежутки между целями | не прочитано                                                          | около 12 pt вокруг кнопок с рамкой, около 24 pt без рамки                                | не проверяется                                                                                  | добавить в измерение, взять 8 px минимум между соседними целями                                                                                                            |
| Шкала отступов          | 4/8 dp (из общих знаний, страница не прочитана)                       | числа не получены                                                                        | Фибоначчи x 4: 4, 8, 12, 20, 32, 52                                                             | расхождение с 4/8: оставить шкалу T52, но добавить 16 и 24 как исключения-токены (см. замеры)                                                                              |
| Размер текста           | M3 type scale не прочитан; текст не менее 12 sp                       | тело 17 pt, минимум 11 pt                                                                | 13, 14, 16, 20, 26, 33, 42; не мельче 14 для чтения                                             | совпадает по духу; 13 px только для вспомогательных меток                                                                                                                  |
| Контраст                | текст 4,5:1; элементы 3:1                                             | 4,5:1 до 17 pt; 3:1 от 18 pt и жирный; для мелкого цель 7:1                              | WCAG AA в обеих темах, замер: 0 нарушений                                                       | совпадает; цель 7:1 для текста 13-14 px взять как рекомендацию                                                                                                             |
| Фокус                   | не прочитано                                                          | клавиатура без мыши обязательна; размеры кольца не даны                                  | кольцо 3 px + 2 px, токен --focus-ring                                                          | совпадает                                                                                                                                                                  |
| Motion                  | не прочитано                                                          | сократить повторяющиеся анимации, заменять перемещения затуханием, motion необязателен   | prefers-reduced-motion обработан в 5 местах                                                     | совпадает; проверить, что все 34 transition/animation попадают под отключение                                                                                              |
| Тёмная тема             | не прочитано                                                          | не инверсия светлой; два уровня фона (база и приподнятый); проверять с Increase Contrast | своя палитра, prefers-contrast: more есть                                                       | совпадает; добавить проверку приподнятых поверхностей                                                                                                                      |
| Брейкпоинты             | compact до 600, medium 600-840, expanded 840-1200, large 1200-1600 dp | размерные классы без чисел                                                               | 576, 768, 1024                                                                                  | расхождение: взять 600 и 840 вместо 576 и 768 (одним PR, с проверкой макетов)                                                                                              |
| Плотность               | не прочитано                                                          | не прочитано                                                                             | 34 px мышь, 44 касание                                                                          | без изменений                                                                                                                                                              |
| Кнопки                  | не прочитано                                                          | выделенная кнопка: одна-две на экран; состояние нажатия обязательно                      | один цвет действия                                                                              | совпадает с T52 (одно главное действие)                                                                                                                                    |
| Углы                    | не прочитано                                                          | не прочитано                                                                             | 5, 8, 13                                                                                        | без изменений                                                                                                                                                              |

Вывод: по прочитанному проект уже ближе к HIG; золотое сечение T52 не противоречит ни M3, ни HIG, а расхождения сводятся к порогу целей, брейкпоинтам и двум отступам.

### 3. Замеры проекта

Метод: Chromium, 9 страниц x ru и en x 1440, 768, 375 x светлая и тёмная = 108 прогонов; скрипт из docs/approval-shots/ui-2026-12-25/measure.mjs с добавлением подсчёта целей и без снимков; статический сервер на свободном порту. Не измерено: скриншотная оценка «ИИ-вида», состояния hover/focus, анимации, страницы за входом (редактор открыт без входа).

| Показатель                | Результат                                                                                                                                                        |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Шрифты вне шкалы          | 0 на всех страницах                                                                                                                                              |
| Контраст ниже AA          | 0                                                                                                                                                                |
| Горизонтальная прокрутка  | 0                                                                                                                                                                |
| Цели меньше 24 px         | 0                                                                                                                                                                |
| Цели меньше 44 px на 375  | 0-3 на страницу: ссылки форм (a.form__link 28-31 px высотой), флажок 24x24, summary 34 px, policy__link 28 px; на compare.html 10 из 26                          |
| Цели меньше 44 px на 1440 | почти все (мышь, норма проекта 34 px); справка                                                                                                                   |
| Цели меньше 48 px на 375  | 13-64 на страницу (кнопки 44 px); от M3 расходятся все                                                                                                           |
| Отступы вне шкалы         | 24 px (карточки, сетки, article.card, div.plans) = --space-lg; 64 (steps__item); 46,08 (section); 16 (панель редактора, вкладки); 6 (activity); 49,4 (поле кода) |
| Объём текста              | главная 519 слов (ru), 573 (en); тарифы 270/298; сравнение 533/645; политика 495/612                                                                             |

Конкретные отклонения: (1) ссылки и флажок в формах на 375 меньше 44 px (login, register, dashboard); (2) на compare.html 10 целей меньше 44 px на телефоне; (3) токены --space-lg 24 и --space-md 16 вне шкалы T52, но их использует вся вёрстка карточек; (4) section даёт 46,08 px (расчёт clamp), не токен; (5) steps__item 64 px; (6) на главной 519 слов в 33 интерактивных и множестве однотипных карточек, это и есть жалоба «слишком много текста».

### 4. Что взять из GEMINI.md и .gemini/

Лицензия gemini-cli Apache-2.0: текст не копируется; берётся только структура идей. Если позже будет скопирован фрагмент, нужно указать авторов Google LLC и лицензию.

| Идея у Google                                                                         | Для DSLKit                                                                                               |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Один файл-контекст агента: обзор, сборка и запуск, проверка, соглашения, документация | AGENTS.md в корне репозитория (CLAUDE.md в .gitignore, поэтому общий файл нужен отдельно)                |
| Одна команда полной проверки (preflight)                                              | указать в AGENTS.md наши команды lint, tsc, test с покрытием, build, size-budget, regex-lint, cspell     |
| Мелкие PR со ссылкой на задачу; Conventional Commits                                  | правила PR: короткая ветка от origin/main, один PR за раз, не сливать без просьбы                        |
| Документация: заглавная только первое слово, обращение на «вы», ссылки относительные  | документы ru и en вместе                                                                                 |
| Строгие правила разработки отдельным файлом                                           | design-check и DESIGN-TOKENS как обязательные для UI-правок                                              |
| Skills: pr-creator, docs-writer, code-reviewer, ci                                    | полезны: pr-creator (шаблон PR), docs-writer (двуязычные документы), ci (воспроизвести падение локально) |
| Commands: review-frontend, code-guide, find-docs                                      | полезны: code-guide и find-docs по docs/                                                                 |
| config.yaml ревью-бота с порогом серьёзности HIGH                                     | можно рассмотреть, требует решения владельца (внешний сервис)                                            |

Состав AGENTS.md (черновик структуры, без личных данных и без правил владельца про коммиты): назначение проекта; карта каталогов (site, server, docs, tools); команды установки и проверки; правила токенов и дизайна (T52, T62); правила PR (короткая ветка, ru и en, не сливать); границы (секреты, ruleset, DNS, платные функции не трогать); ссылки на HANDOVER и docs/specs.

### 5. План PR (по одному, малые)

| №   | PR                                                                                             | Оценка  | Риск                                              |
| --- | ---------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------- |
| 1   | AGENTS.md и ссылка из документации (ru и en)                                                   | 0,5 дня | низкий                                            |
| 2   | design-check: проверка целей (мышь 40, касание 44) и промежутка 8 px; правило порога вместо 24 | 1 день  | средний: новые нарушения, нужен список исключений |
| 3   | Токены: добавить 16 и 24 в шкалу отступов T52 или заменить в вёрстке; убрать 46,08 и 64        | 1 день  | средний                                           |
| 4   | Цели на телефоне: ссылки форм, флажок, compare.html до 44 px                                   | 1 день  | низкий                                            |
| 5   | Брейкпоинты 600 и 840 вместо 576 и 768                                                         | 1,5 дня | высокий: затрагивает все макеты, нужны снимки     |
| 6   | Текст и карточки: сокращение слов на главной и сравнении, разные виды карточек                 | 2 дня   | средний, решает владелец                          |
| 7   | Проверка motion: все 34 transition/animation под prefers-reduced-motion                        | 0,5 дня | низкий                                            |

### Вопросы владельцу

1. Брать брейкпоинты Material 600 и 840 вместо 576 и 768 (PR 5), или оставить?
2. Добавить 16 и 24 px в шкалу отступов (проще) или заменить их в вёрстке на 12/20 (строже по T52)?
3. Цель касания: достаточно 44 (HIG) или нужны 48 (Material) для главных кнопок на телефоне?
4. Нужен ли файл AGENTS.md в репозитории и ревью-бот по образцу config.yaml Gemini?
5. Разрешить открыть Material 3 повторно через Chrome (страницы требуют JS), чтобы прочитать цвет, motion и состояния?

## EN

### 1. Sources and confidence

| Source                             | What was opened                                                                                                                                                                                                                     | Confidence                                       |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Material Design 3 (m3.material.io) | The pages return only a JS shell, so no text (colour, type, shape, motion, states unread). Fallback developer.android.com pages read: window size classes and accessibility                                                         | Low for M3, medium for the numbers below         |
| Apple HIG                          | Read through the developer.apple.com JSON endpoints: Dark Mode, Motion, Text fields, Loading, Feedback, Entering data in full; Layout, Typography, Color, Accessibility, Buttons, Toolbars partly (about 40k characters of 70-280k) | Medium; numbers come from the text actually read |
| google-gemini/gemini-cli           | GEMINI.md, CONTRIBUTING.md, LICENSE, .gemini/settings.json, config.yaml, 4 of 14 skills, 5 of 9 commands read in full                                                                                                               | High                                             |
| Other org repositories             | GEMINI.md checked in 12 repositories: only gemini-cli has one. AGENTS.md and style guides not checked; code search needs sign-in; the repository list was read partly                                                               | Low                                              |
| "Gemini design rules"              | **Not found.** The organisation has no UI rules; ai.google.dev and AI Studio returned 404, design.google/library is empty. Only engineering rules for agents exist (GEMINI.md)                                                      | No such source                                   |

Not verified: Material 3 itself (colour, shape, motion, density, states), HIG spacing and breakpoint numbers, 9 of 14 skills, 2 of 11 commands.

### 2. Principles table

| Topic               | Material 3 (read)                                                        | Apple HIG (read)                                                             | Project now                                                                                        | Decision                                                                                                                            |
| ------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Touch target        | at least 48 dp, even if visually smaller                                 | 44x44 pt default, 28x28 pt minimum on iOS                                    | 44 px on touch and phone, 34 px (40 hit area) for mouse; design-check threshold 24 px (WCAG 2.5.8) | matches HIG; 48 needs a rebuild: use 44 on touch, 48 only for primary phone buttons; raise the check from 24 to 40 mouse / 44 touch |
| Gap between targets | not read                                                                 | about 12 pt around bordered buttons, about 24 pt without                     | not checked                                                                                        | add to the measurement, keep 8 px minimum                                                                                           |
| Spacing scale       | 4/8 dp (general knowledge, page not read)                                | no numbers obtained                                                          | Fibonacci x 4: 4, 8, 12, 20, 32, 52                                                                | differs from 4/8: keep the T52 scale, add 16 and 24 as token exceptions (see measurements)                                          |
| Text size           | M3 type scale unread; text at least 12 sp                                | body 17 pt, minimum 11 pt                                                    | 13, 14, 16, 20, 26, 33, 42; reading text not below 14                                              | close in spirit; 13 px for secondary labels only                                                                                    |
| Contrast            | text 4.5:1; elements 3:1                                                 | 4.5:1 up to 17 pt; 3:1 from 18 pt and bold; 7:1 target for small text        | WCAG AA in both themes, measured 0 failures                                                        | matches; take 7:1 for 13-14 px text as a recommendation                                                                             |
| Focus               | not read                                                                 | keyboard-only use required; ring sizes not given                             | 3 px + 2 px ring, token --focus-ring                                                               | matches                                                                                                                             |
| Motion              | not read                                                                 | reduce repetitive animation, swap movement for fades, motion optional        | prefers-reduced-motion handled in 5 places                                                         | matches; check that all 34 transition/animation rules fall under it                                                                 |
| Dark theme          | not read                                                                 | not an inversion; base and elevated backgrounds; test with Increase Contrast | own palette, prefers-contrast: more present                                                        | matches; add a check of elevated surfaces                                                                                           |
| Breakpoints         | compact below 600, medium 600-840, expanded 840-1200, large 1200-1600 dp | size classes without numbers                                                 | 576, 768, 1024                                                                                     | differs: take 600 and 840 instead of 576 and 768 (one PR, with layout checks)                                                       |
| Density             | not read                                                                 | not read                                                                     | 34 px mouse, 44 touch                                                                              | unchanged                                                                                                                           |
| Buttons             | not read                                                                 | prominent button: one or two per view; pressed state required                | one action colour                                                                                  | matches T52 (one primary action)                                                                                                    |
| Radii               | not read                                                                 | not read                                                                     | 5, 8, 13                                                                                           | unchanged                                                                                                                           |

Conclusion: by what was read, the project is already closer to HIG; the T52 golden-ratio scales do not contradict M3 or HIG, and the gaps are the target threshold, the breakpoints and two spacing values.

### 3. Measurements

Method: Chromium, 9 pages x ru and en x 1440, 768, 375 x light and dark = 108 runs; the script docs/approval-shots/ui-2026-12-25/measure.mjs with target counting added and screenshots removed; a static server on a free port. Not measured: visual judgement of the "AI look", hover and focus states, animations, pages behind sign-in (the editor opens without it).

| Metric                      | Result                                                                                                                                                    |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fonts off the scale         | 0 on all pages                                                                                                                                            |
| Contrast below AA           | 0                                                                                                                                                         |
| Horizontal scroll           | 0                                                                                                                                                         |
| Targets under 24 px         | 0                                                                                                                                                         |
| Targets under 44 px at 375  | 0-3 per page: form links (a.form__link 28-31 px tall), 24x24 checkbox, 34 px summary, policy__link 28 px; compare.html 10 of 26                           |
| Targets under 44 px at 1440 | nearly all (mouse, project norm 34 px); for reference                                                                                                     |
| Targets under 48 px at 375  | 13-64 per page (44 px buttons); all differ from M3                                                                                                        |
| Spacing off the scale       | 24 px (cards, grids, article.card, div.plans) = --space-lg; 64 (steps__item); 46.08 (section); 16 (editor toolbar, tabs); 6 (activity); 49.4 (code field) |
| Text volume                 | home 519 words (ru), 573 (en); pricing 270/298; compare 533/645; privacy 495/612                                                                          |

Concrete deviations: (1) form links and checkbox at 375 are under 44 px (login, register, dashboard); (2) compare.html has 10 targets under 44 px on a phone; (3) tokens --space-lg 24 and --space-md 16 are off the T52 scale but used across the card layout; (4) section gives 46.08 px (clamp result), not a token; (5) steps__item 64 px; (6) the home page has 519 words, which matches the "too much text" complaint.

### 4. What to take from GEMINI.md and .gemini/

gemini-cli is Apache-2.0: no text is copied, only the structure of ideas. If a fragment is copied later, name the authors (Google LLC) and the licence.

| Idea at Google                                                             | For DSLKit                                                                                       |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| One agent context file: overview, build and run, checks, conventions, docs | AGENTS.md in the repository root (CLAUDE.md is in .gitignore, so a shared file is needed)        |
| One full-check command (preflight)                                         | list our commands: lint, tsc, tests with coverage, build, size-budget, regex-lint, cspell        |
| Small PRs linked to a task; Conventional Commits                           | PR rules: short branch from origin/main, one PR at a time, do not merge unless asked             |
| Docs: sentence case, second person, relative links                         | docs in ru and en together                                                                       |
| Strict development rules in a separate file                                | design-check and DESIGN-TOKENS mandatory for UI edits                                            |
| Skills: pr-creator, docs-writer, code-reviewer, ci                         | useful: pr-creator (PR template), docs-writer (bilingual docs), ci (reproduce a failure locally) |
| Commands: review-frontend, code-guide, find-docs                           | useful: code-guide and find-docs over docs/                                                      |
| Review bot config.yaml with HIGH severity threshold                        | can be considered, the owner decides (external service)                                          |

AGENTS.md outline (no personal data, no owner commit rules): project purpose; directory map (site, server, docs, tools); install and check commands; token and design rules (T52, T62); PR rules (short branch, ru and en, do not merge); boundaries (secrets, ruleset, DNS, paid features untouched); links to HANDOVER and docs/specs.

### 5. PR plan (one at a time, small)

| No  | PR                                                                                                | Estimate | Risk                                               |
| --- | ------------------------------------------------------------------------------------------------- | -------- | -------------------------------------------------- |
| 1   | AGENTS.md and a link from the docs (ru and en)                                                    | 0.5 day  | low                                                |
| 2   | design-check: target check (mouse 40, touch 44) and 8 px gap; threshold instead of 24             | 1 day    | medium: new findings, an exceptions list is needed |
| 3   | Tokens: add 16 and 24 to the T52 spacing scale or replace them in the layout; remove 46.08 and 64 | 1 day    | medium                                             |
| 4   | Phone targets: form links, checkbox, compare.html up to 44 px                                     | 1 day    | low                                                |
| 5   | Breakpoints 600 and 840 instead of 576 and 768                                                    | 1.5 days | high: touches every layout, screenshots needed     |
| 6   | Text and cards: fewer words on home and compare, varied card kinds                                | 2 days   | medium, owner decides                              |
| 7   | Motion check: all 34 transition/animation rules under prefers-reduced-motion                      | 0.5 day  | low                                                |

### Questions for the owner

1. Take Material breakpoints 600 and 840 instead of 576 and 768 (PR 5), or keep them?
2. Add 16 and 24 px to the spacing scale (simpler) or replace them in the layout with 12/20 (stricter to T52)?
3. Touch target: is 44 (HIG) enough, or 48 (Material) for primary phone buttons?
4. Is an AGENTS.md file needed, and a review bot modelled on the Gemini config.yaml?
5. May Material 3 be reopened through Chrome (the pages need JS) to read colour, motion and states?
