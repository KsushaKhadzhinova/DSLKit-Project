# Часть 2. Лабораторная работа 2. Базы данных и ORM Sequelize

Проект DSLKit (диаграммы как код, SaaS). Условие: `materials/text/part-2/Модуль 01…/37. Лабораторная работа 2…`. Работа продолжает [лабораторную работу 1](../lab-01-node-server): те же маршруты `/diagrams`, но вместо массива в памяти данные хранит база через Sequelize. Отчёты: [`report.md`](report.md) на русском, [`report.en.md`](report.en.md) на английском (шаблоны `report.tpl.md`, `report.en.tpl.md`; сборка `node tools/build.js part-2/lab-02-sequelize` из корня репозитория).

## 1 База данных: PostgreSQL

Работа использует **PostgreSQL**. Код один и тот же для любой базы: Sequelize выбирает драйвер по настройкам. Для SQLite остаётся только режим тестов, чтобы они не требовали сервера.

| Режим | Как включить |
| --- | --- |
| Локальный PostgreSQL в контейнере (основной) | `docker compose up -d db`, затем в `.env` задать пароль `POSTGRES_PASSWORD` и строку `DATABASE_URL=postgres://dslkit:<пароль>@localhost:5432/dslkit` |
| Neon, Supabase, другой PostgreSQL | В `.env` задать `DATABASE_URL`; для Neon и Supabase добавить `DATABASE_SSL=true` (сертификат проверяется, отключить проверку можно только `DATABASE_SSL_REJECT_UNAUTHORIZED=false`, а лучше указать центр сертификации в `DATABASE_SSL_CA`) |
| SQLite (тесты и быстрая проверка) | Задать `SQLITE_STORAGE=./dev.sqlite` и не задавать `DATABASE_URL`; тесты делают это сами с временным файлом |

Без `DATABASE_URL` и `SQLITE_STORAGE` сервер и команды миграций сообщают, что нужно задать. Пароль и строку подключения держите только в `.env` (файл не попадает в репозиторий).

## 2 Запуск

Нужен Node.js 22 или новее.

```bash
cd part-2/lab-02-sequelize
npm install
cp .env.example .env     # по желанию
npm run db:migrate       # создать таблицы, добавить priority, revision, projectId
npm run db:seed          # 32 демонстрационные диаграммы и 4 проекта
npm run dev              # nodemon; npm start для обычного запуска
npm test                 # тесты
```

Команды базы данных: `db:migrate:undo` откатывает последнюю миграцию, `db:seed:undo` удаляет демонстрационные данные, `db:reset` пересоздаёт всё с нуля.

**Демонстрационные данные.** Сид состоит из двух файлов. `…-demo-diagrams.js` добавляет 32 диаграммы владельца `demo` по шести нотациям (BPMN, ERD, UML, DFD, IDEF0, Petri) и пять «неудобных» строк (юникод, разметка, SQL-подобный текст, предельная длина). `…-demo-projects.js` создаёт четыре проекта `Demo: …` и связывает с ними диаграммы по нотации (связь один-ко-многим); «неудобные» диаграммы остаются без проекта. Повторный запуск ничего не дублирует: существующая строка не трогается, удалённая возвращается, диаграмма, которую пользователь перенёс в другой проект, остаётся там. Откат (`db:seed:undo`) удаляет только демонстрационные строки. Паролей в этой работе нет, переменные окружения для сида не нужны.

## 3 Что изменилось по сравнению с ЛР 1

| Путь                                            | Назначение                                                                                   |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `config/config.js`, `.sequelizerc`              | Настройки подключения для приложения и для `sequelize-cli`                                   |
| `migrations/…-create-diagrams.js`               | Создаёт таблицу `Diagrams` (без поля `priority`)                                             |
| `migrations/…-add-priority-to-diagrams.js`      | Добавляет колонку `priority` через `addColumn`, откат удаляет её                             |
| `migrations/…-add-revision-to-diagrams.js`      | Числовая колонка `revision` с проверкой `CHECK` от 0 до 100000                               |
| `migrations/…-create-projects.js`               | Таблица `Projects` с уникальным именем и внешний ключ `Diagrams.projectId`                   |
| `src/models/project.js`                         | Модель проекта, связь один-ко-многим задана в `src/models/index.js`                          |
| `seeders/…-demo-diagrams.js`, `…-demo-projects.js` | Начальные данные: диаграммы и проекты (данные в `seed-data/`)                              |
| `src/models/diagram.js`, `diagram.constants.js` | Модель Sequelize и допустимые значения полей                                                 |
| `src/models/index.js`                           | `createModels(config)`: создаёт подключение и модель                                         |
| `src/controllers/diagrams.controller.js`        | Вместо массива вызовы `findAll`, `findByPk`, `create`, `update`, `destroy`                   |
| `tests/`                                        | HTTP-тесты на временной базе SQLite и тесты миграций и сидов через настоящий `sequelize-cli` |

Маршруты, проверка данных, формат ошибок и коды ответов остались как в ЛР 1. Ответы теперь содержат поля `createdAt` и `updatedAt`. Таблица создаётся только миграциями, `sequelize.sync()` не используется.

## 4 Проверка

`npm test` запускает 129 тестов на временном файле SQLite (быстрый режим) с порогом покрытия 100 % строк, ветвей и функций и проверяет отчёты. Основные сценарии на PostgreSQL: `PG_TEST_URL=postgres://… npm run test:pg` (база должна быть временной, тест откатывает все миграции).

Известное замечание: `npm audit` показывает уязвимости в цепочках `nodemon` и `sequelize-cli` (инструменты разработки). Рабочий запуск их не использует.

## 5 Новое в этой версии: PATCH, число revision, проекты

**PUT и PATCH.** `PUT /diagrams/:id` заменяет запись целиком (пропущенное необязательное поле получает значение по умолчанию, `projectId` сбрасывается в `null`). `PATCH /diagrams/:id` меняет только присланные поля, каждое проверяется как в `POST`, пустое тело или тело без известных полей даёт 400. `PUT` идемпотентен, `PATCH` по определению не обязан быть таким.

**Число `revision`.** Целое от 0 до 100000 (предел `revisionMax` в `limits.json`). Строки, дроби, отрицательные числа, `null`, `1e999` и числа выше предела дают 400. Тот же диапазон стоит в модели и в `CHECK` миграции. По полю можно сортировать: `GET /diagrams?sort=revision&order=desc`.

**Проекты (один-ко-многим).** `Project.hasMany(Diagram)`, `Diagram.belongsTo(Project)`, внешний ключ `projectId` с `ON DELETE SET NULL`. Маршруты: `GET /projects`, `POST /projects`, `GET /projects/:id`, `GET /projects/:id/diagrams`, `DELETE /projects/:id`. Имя проекта уникально: повтор даёт **409** (ошибка `SequelizeUniqueConstraintError` превращается в ответ в `error-handler.js`). Диаграмма с несуществующим `projectId` получает 400.

## 6 Ограничения, журнал и безопасность

Пределы длины и размер тела лежат в [`limits.json`](limits.json), в миграциях стоят CHECK на пустые значения и длину. Каждый запрос пишется в таблицу `RequestLogs` (чётный вариант), при сбое записи клиент получает 500. Тело не в JSON даёт 415, `OPTIONS` отвечает 204, на ответах стоят заголовки безопасности. Для TLS с собственным центром сертификации задайте `DATABASE_SSL_CA`, в production проверку сертификата отключить нельзя. Подробности в [`AUDIT.md`](AUDIT.md).

## 7 Как вызвать ответ 500 настоящим сбоем

Страница или ответ 500 вызывается сбоем базы, а не кнопкой.

- SQLite: запустите `npm start`, во втором окне выполните `npx sequelize-cli db:migrate:undo:all`. Таблицы исчезают под работающим сервером, первый же запрос (`GET /diagrams`) не может записать строку в `RequestLogs` и получает 500 с телом `{ "error": "Internal server error" }`, подробности только в консоли сервера (`GET /health` при SQLite остаётся 200). Вернуть работу: `npm run db:migrate`.
- PostgreSQL (основной режим): `docker compose stop db`, маршруты и `GET /health` отвечают 503, действие не выполняется; после `docker compose start db` сервер работает без перезапуска. Ответ именно 500 даёт сломанный журнал: `docker compose exec db psql -U dslkit -c 'DROP TABLE "RequestLogs"'`, затем любой `POST` или `DELETE` получает 500, а данные не меняются (вернуть: `npm run db:reset`, данные пересоздаются).
- Запуск при недоступной базе (`SQLITE_STORAGE=/нет/такого/каталога/db.sqlite npm start`) завершается с кодом 1 и сообщением, сервер не поднимается.

## Проверка стиля

`npm run lint` запускает ESLint. Конфигурация лежит в `eslint.config.js`.

Если `db:migrate` отвечает `password authentication failed`, остался том базы от прежнего запуска с другим паролем: верните прежний пароль или удалите том командой `docker compose down -v` (данные базы пропадут).
