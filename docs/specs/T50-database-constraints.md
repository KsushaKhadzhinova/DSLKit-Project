# T50 Ограничения целостности в базах данных / Database integrity constraints

## RU

Владелица 05.12.2026: добавить больше ограничений во всех базах проекта.

Объем: `course-project/app/server`, `server/`, `part-2/lab-02-sequelize`, `part-2/lab-03-auth`, базы остальных работ (ПЗ1, ПЗ2, ЛР6 с проверкой схемы MongoDB, ЛР8), где они есть.

Что добавить: `NOT NULL`; `UNIQUE` (в том числе составные и без учета регистра там, где так велит правило); внешние ключи с явным `ON DELETE` и `ON UPDATE`; `CHECK` на длины, пустые и пробельные строки, допустимые значения, неотрицательные числа, порядок дат; значения по умолчанию; индексы для внешних ключей. Пределы брать из `limits.json`, приложение и база должны проверять одно и то же.

Правила: только новыми миграциями (старые не переписывать), с откатом; существующие данные проверяются перед добавлением; работает на PostgreSQL и SQLite; нарушение дает понятный ответ 400 или 409, а не 500; на каждое ограничение тест, который его нарушает напрямую в базе; ER-диаграммы, отчеты и записка обновляются.

Порядок: после сведения работ Части 2; курсовой входит в доделку курсового.

## EN

Owner, 2026-12-05: add more integrity constraints to every database of the project (course project, editor server, labs 2 and 3, other works with a database). NOT NULL, UNIQUE, foreign keys with explicit delete and update rules, CHECK constraints, defaults and foreign key indexes; limits shared with `limits.json`. New reversible migrations only, existing data checked first, PostgreSQL and SQLite, violations answer 400 or 409 rather than 500, a database-level test per constraint, ER diagrams and reports updated. Order: after the Part 2 integration; the course project part goes into the course project work.

## Защита от инъекций (дополнение 05.12.2026) / Injection protection

RU: во всем проекте поставить и проверить защиту от инъекций: SQL (только параметры и построители запросов, никакой склейки строк; `LIKE` с экранированием), NoSQL (в MongoDB не принимать объекты вместо строк, запретить операторы `$`), XSS (вывод только как текст или с экранированием, строгая Content-Security-Policy, очистка SVG и импорта), инъекции в команды и пути (нет `eval`, `new Function`, запуска оболочки с данными пользователя; проверка путей), инъекции в заголовки и журналы (переводы строк), CSV и формулы при экспорте. На каждый вид тест с вредоносной строкой; найденное сначала воспроизводится тестом, потом исправляется.

EN: add and verify injection protection across the project: SQL (parameters only), NoSQL operator injection, XSS with a strict CSP and sanitised SVG and imports, command and path injection, header and log injection, spreadsheet formula injection. One hostile-input test per kind; reproduce a finding with a test before fixing it.
