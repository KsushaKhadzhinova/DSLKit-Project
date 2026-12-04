# T37 ИТиВП Часть 2: доведение до идеала (ЛР1–ЛР5, ПЗ1–ПЗ3) / ITiVP Part 2: bring to perfect (labs 1-5, practicals 1-3)

Приоритет выше продуктовых задач T24-T36: это сдаваемые работы с защитой. Работы идут строго по порядку программы и по одной: ЛР1, ЛР2, ЛР3, ПЗ1, ПЗ2, ЛР4, ЛР5, ПЗ3. Для каждой работы: исполнитель, затем независимый проверяющий, затем слияние. ЛР6–ЛР8, ПЗ4 и курсовой в эту задачу не входят (после неё).

## RU

### Цель

Каждая из восьми работ полностью соответствует условию (`materials/text/part-2/…`), требованиям преподавателя (`docs/notes/06-teacher-requirements.md`, `07-possible-teacher-extras.md`), чистому коду, тестам и оформлению отчёта, запускается с нуля по README и защищается без неожиданностей.

### Папки и ветки

ЛР1 `part-2/lab-01-node-server` (ветка `lab21`), ЛР2 `lab-02-sequelize` (`lab12`), ЛР3 `lab-03-auth` (`23`), ПЗ1 `pz-01-middleware-ejs` (`pz21`), ПЗ2 `pz-02-rest-api` (`pz22`), ЛР4 `lab-04-react-state` (`24`), ЛР5 `lab-05-react-api` (`25`, сервер из `lab-03-auth` с CORS и поиском), ПЗ3 `pz-03-routing` (`pz23`). Рабочей считается версия в `main` (папки `part-2/…`); имена веток из условия сохраняются.

### Этапы одной работы (повторяются для каждой)

1. **Аудит против условия.** Для каждого требования условия и требования преподавателя: есть ли в коде, есть ли тест, есть ли в отчёте, есть ли рисунок или скриншот. Таблица «требование → где выполнено → доказательство → статус». Найденные пробелы с приоритетом.
2. **Исправления.** Сначала тест, потом код; только пробелы из аудита и очевидные дефекты; без новых функций сверх условия.
3. **Качество кода.** Слои и разделение ответственности, проверка ввода на границе (клиент и сервер одинаково), единый формат ошибок, ограничения в отдельном файле (`limits.json`), без секретов, `.env.example`, ESLint без предупреждений, чистая архитектура без дублей, комментарии «почему», понятные имена.
4. **Тесты.** Положительные и негативные, граничные значения, пробельные значения, огромные числа и строки, отказ БД и страница 500 от реального сбоя, права и роли, повторная регистрация и т.п.; у каждой работы свой `npm test` с порогом покрытия (измерить, не снижать); `npm run test` зелёный на чистой установке.
5. **Запуск с нуля.** Свежая копия, `npm install`, настройка по `.env.example`, запуск по README, все описанные в README команды работают; для работ с БД и Docker проверить на SQLite и на PostgreSQL (где требует условие).
6. **Отчёт.** Пересборка по `tools/build.js`, линтер `tools/lint-report.js` без замечаний, оформление по требованиям преподавателя (цель нумеруется, «Заключение», рисунки по тексту с подписями «Рисунок N – …», без «см. рис.», кавычки «ёлочки», приложения, контрольные вопросы n−1, n, n+1 для варианта 26, код в тексте не больше страницы), русская и английская версии по правилу владельца, скриншоты места, которые снимает только владелец, помечены списком.
7. **Подготовка к защите.** `docs/study/<работа>`: что делает работа, как устроена, вероятные вопросы с ответами, упражнения «допиши код при мне»; сверка с `docs/notes/07-possible-teacher-extras.md`.
8. **README работы.** Что сделано, как запустить, имя ветки, структура, список проверок; RU и EN.
9. **Независимый проверяющий** проходит условие заново, воспроизводит запуск с нуля, ищет пробелы, которые исполнитель мог пропустить (особенно «выглядит как требуется, но не делает»), и принимает или возвращает.

### Требования преподавателя, которые проверяются в каждой работе (кратко, полный список в `06`)

Чётный вариант 26: логирование и данные ЛР1 через таблицу БД; при сбое записи страница 500 от реального сбоя, а не кнопка; оформленные 404 и 500; проверка пробелов и длин, числа не меньше нуля, лимиты в отдельном файле; у записи уникальное время создания; контрольные вопросы n−1, n, n+1; отчёт по требованиям СТП 2024; README: что сделано, как запустить, ветка; нет секретов, есть `.env.example`.

### Вопросы, на которые нужен ответ владельца (блокируют соответствующие работы)

1. **ЛР1: данные в БД или в массиве?** Требование преподавателя от 16.10 «чётный вариант: данные первой работы в БД», прежнее решение владельца «массив». От ответа зависят ЛР1 и всё, что строится на ней.
2. **Страница 500:** показывать реальным сбоем (остановка БД, запрет чтения) вместо кнопки: подтвердить и описать в отчётах, как воспроизвести.
3. **SQLite или PostgreSQL** для ЛР2 и ЛР3 (вопрос преподавателю остаётся открытым): до ответа поддерживаются оба диалекта через `.env`.
4. **Router:** React Router v7 вместо v6 для ПЗ3 (в условии v6): подтвердить, что остаёмся на v7 с пояснением в отчёте, или вернуть v6.
5. **Номера контрольных вопросов** по каждой работе (n−1, n, n+1, то есть 25–27 из 30, 9–11 из 16, 5–7 из 10): подтвердить число вопросов в условии каждой работы.

### Что делает только владелец (в чек-лист работы, не блокирует код)

Скриншоты Postman (ЛР1–ЛР3, ПЗ2, не менее пяти операций) и структуры БД (pgAdmin или DBeaver), PostgreSQL для ЛР2 и ЛР3, проверка ЛР5 с настоящим сервером ЛР3 на своей машине, вопросы преподавателю.

### Критерии готовности (для каждой работы)

- Таблица аудита закрыта: нет пунктов «нет» или «не подтверждено» без обоснования.
- `npm test` работы зелёный, покрытие не ниже прежнего; ESLint и Prettier чистые.
- Запуск с нуля по README проверен независимым проверяющим.
- Отчёт RU и EN собран, линтер чистый, оформление по `06`.
- Разбор для защиты и README обновлены.
- PR влит после приёмки; в `main` нет секретов и посторонних файлов.

### Вне задачи

ЛР6–ЛР8, ПЗ4, курсовой, продуктовый редактор (`site/`), новые функции сверх условия.

## EN

Priority above the product tasks T24–T36: these are graded works with a defence. Works go strictly in programme order, one at a time: Lab 1, Lab 2, Lab 3, Practical 1, Practical 2, Lab 4, Lab 5, Practical 3. For each: executor, independent reviewer, merge. Labs 6–8, Practical 4 and the coursework are outside this task.

**Goal.** Each of the eight works fully meets its condition (`materials/text/part-2/…`), the teacher's requirements (`docs/notes/06-teacher-requirements.md`), clean code, tests and report layout, runs from scratch by its README and is defensible.

**Stages per work.** (1) Audit against the condition and the teacher's requirements: requirement → where met → evidence → status; gaps ranked. (2) Fixes, test first, only audit gaps and obvious defects, no features beyond the condition. (3) Code quality: layers, boundary validation identical on client and server, uniform errors, limits in a separate file, no secrets, `.env.example`, ESLint clean. (4) Tests: positive and negative, boundaries, whitespace values, huge values, DB failure and the 500 page from a real failure, roles; per-work `npm test` with a coverage threshold that never drops. (5) Run from scratch: fresh copy, install, `.env.example`, README commands; SQLite and PostgreSQL where required. (6) Report: rebuild with `tools/build.js`, `tools/lint-report.js` clean, teacher's layout rules, control questions n−1, n, n+1 for variant 26, RU and EN versions, owner-only screenshots listed. (7) Defence prep in `docs/study/`. (8) Work README (what is done, how to run, branch name; RU and EN). (9) Independent reviewer repeats the condition and the from-scratch run, hunting what "looks required but does not work".

**Owner decisions that block the matching works.** (1) Lab 1 data in the DB or in an array (the teacher's 16 Oct rule says DB for even variants; the earlier decision was an array). (2) The 500 page by a real failure instead of a button. (3) SQLite or PostgreSQL for labs 2 and 3 (both supported via `.env` until answered). (4) React Router v7 or v6 for practical 3. (5) Number of control questions in each condition.

**Owner-only items.** Postman screenshots (labs 1–3, practical 2, at least five operations) and DB structure screenshots, PostgreSQL for labs 2 and 3, Lab 5 against the real Lab 3 server, teacher questions.

**Done per work.** Audit table closed; the work's tests green with unchanged coverage, lint clean; from-scratch run verified by the reviewer; report in RU and EN built and linted; study doc and README updated; PR merged after acceptance.
