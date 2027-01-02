# Проверка QA перед каждым PR

Для автора PR. Проходится целиком до открытия PR; пункт, который не применим, вычёркивается с причиной. План: [QA-PLAN-2027-01.md](QA-PLAN-2027-01.md). Краткая английская версия внизу.

## Чек-лист

1. **Тест падал без правки.** Для исправления дефекта есть тест, который красный на `origin/main` и зелёный с правкой. Для новой функции есть тест на успех, на отказ и на границу. Где уместно, ловушка `test.fail` или `todo` из [BUG-REGISTRY.md](BUG-REGISTRY.md) снята или переведена в обычный тест.
2. **Prettier.** Файлы отформатированы: `E:/DSLKit-Project/node_modules/.bin/prettier --config E:/DSLKit-Project/.prettierrc --write <файлы>`. Не форматированные файлы главная причина красных PR.
3. **ESLint и лимиты.** `--max-warnings=0`; новых записей в `eslint-suppressions.json` нет; лимиты размера (`size-budget.json`) не превышены.
4. **ReDoS.** Нет регулярных выражений с вложенными или пересекающимися квантификаторами; для разбора пользовательского текста нет квадратичных циклов на больших входах.
5. **cspell.** Новые слова проверены; словарь пополнен только настоящими терминами, не опечатками.
6. **ru и en.** Каждый пользовательский текст и документ есть в обеих версиях; ключи i18n совпадают.
7. **Покрытие 100%.** Строки, ветви и функции нового кода покрыты (порог CI 100%). Недостижимые ветви удалены, а не исключены.
8. **LF.** Окончания строк LF, без CRLF.
9. **Описание PR без пометок ИИ.** Ни в описании, ни в коммитах нет Co-Authored-By и упоминаний ИИ.
10. **Состояния интерфейса.** Для нового или изменённого экрана проверены и описаны: пусто, загрузка, ошибка (и успех). Текст ошибки понятен и есть в ru и en.
11. **Доступность.** Клавиатура (Tab, Enter, Esc), видимый фокус, имена у кнопок и полей, контраст, подписи у значков, ширины 375 и 768 px без обрезки. Визуальные изменения только после согласования A/B/N.
12. **Секреты.** В коде, тестах, логах и описании нет ключей, токенов, паролей и `.env`; в логи не попадают адреса получателей и тексты ошибок провайдера.
13. **Серверные тесты только в CI.** Тесты с PostgreSQL, Playwright, полный `npm test` и сборка локально не запускались; результат смотрится по CI.
14. **Область.** Один PR решает одну задачу; чужие файлы не затронуты; известные посторонние проблемы вынесены в реестр, а не исправлены попутно.
15. **Реестр.** Новые найденные дефекты занесены в [BUG-REGISTRY.md](BUG-REGISTRY.md) по шаблону; исправленные переведены в «Закрытые».

## Отметка QA в описании PR

В конец описания каждого PR добавляется строка; без неё PR не считается готовым к слиянию.

```text
QA: пройден docs/qa/PRE-PR-QA-GATE.md, пункты <номера> не применимы (<причина>); риск: <R-номер или «нет»>; тест: <путь>; CI: <pending | green | red>
```

Пример:

```text
QA: пройден docs/qa/PRE-PR-QA-GATE.md, пункты 10, 11 не применимы (серверная правка без интерфейса); риск: R5; тест: server/tests/validation.test.js; CI: pending
```

## English summary

Author's checklist before every PR: (1) the test fails without the fix; (2) Prettier; (3) ESLint with zero warnings, no new suppressions, size budget; (4) no ReDoS or quadratic parsing; (5) cspell; (6) ru and en both updated; (7) 100% coverage; (8) LF endings; (9) no AI markers or Co-Authored-By; (10) empty, loading and error states checked; (11) accessibility (keyboard, focus, names, contrast, 375 and 768 px), visual changes only via A/B/N; (12) no secrets in code, tests, logs or description; (13) server, Playwright and full test runs only in CI; (14) one task per PR; (15) bug registry updated.

QA mark, last line of the PR description:

```text
QA: passed docs/qa/PRE-PR-QA-GATE.md, items <numbers> not applicable (<reason>); risk: <R number or none>; test: <path>; CI: <pending | green | red>
```
