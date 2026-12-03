# Аудит ЛР2 «Работа с базами данных и ORM Sequelize» (вариант 26)

Папка `part-2/lab-02-sequelize`, историческая ветка `lab12`, рабочая ветка `wip/t37-lab2`. Английская версия: [lab-02-AUDIT.en.md](lab-02-AUDIT.en.md). Базовый прогон 27.11.2026: `npm install`, `npm run lint` без замечаний, `npm test` 120 из 120, покрытие строк 100 %, ветвей 96,97 %, функций 98,53 % (пороги 100/96/98 не менялись), `node tools/lint-report.js part-2/lab-02-sequelize` без замечаний.

## Условие ЛР2

| Требование | Где выполнено | Доказательство | Статус |
| --- | --- | --- | --- |
| PostgreSQL или облако (Neon, Supabase) | `config/config.js` (`DATABASE_URL`, TLS), `docker-compose.yml`, `.env.example` | `tests/config.test.js`, `figures-pg/` (прогон на PostgreSQL 16 28.10) | выполнено, снимки pgAdmin ждут владельца |
| Sequelize подключён, `sequelize-cli init` | `.sequelizerc`, `config/`, `migrations/`, `seeders/`, `src/models/index.js` | `tests/migrations.test.js` запускает настоящий `sequelize-cli` | выполнено |
| Модель предметной области (продолжение ЛР1: диаграммы) | `src/models/diagram.js`, `project.js` | `tests/diagrams.test.js` | выполнено |
| CRUD через Sequelize вместо массива (`findAll`, `findByPk`, `create`, `update`, `destroy`) | `src/controllers/diagrams.controller.js` | `tests/diagrams.test.js`, отчёт 3.4 | выполнено |
| Миграция с `addColumn` (новое поле) | `migrations/…02-add-priority-to-diagrams.js`, `…04-add-revision…` | `tests/migrations.test.js` (откат по одной) | выполнено, демонстрация поля в таблице: рисунок `pg-02` |
| Сид `demo-*` и `db:seed:all` | `seeders/`, `seed-data/` | тест идемпотентности и отката | выполнено |
| Связь один-ко-многим (вопрос 5 и вариант) | `Project.hasMany(Diagram)`, `Diagram.belongsTo(Project)`, FK `projectId` | `tests/projects-patch.test.js` | выполнено |
| Ответ 409 при дубле (вопрос 7) | `error-handler.js` (`SequelizeUniqueConstraintError`) | тест `POST /projects` с занятым именем | выполнено |
| Пагинация `limit`/`offset` (вопрос 6) | `list-query.js`, `findAndCountAll`, `X-Total-Count` | `tests/paging.test.js` | выполнено |
| Содержание отчёта: теория ORM, листинги, скриншоты Postman, миграция, ответы, выводы | `report.md`, `report.en.md` (собраны `tools/build.js`) | линтер отчётов без замечаний | выполнено, окно Postman снимает владелец |
| Контрольные вопросы: n−1, n, n+1 (вариант 26 из 10: вопросы 5, 6, 7) | отчёт 3.11 | вопросы 5, 6, 7 с ответами | выполнено, число вопросов (10) взято из условия, решение (д) владельца |
| Ветка `lab12`, PDF в СЭО | имя ветки в README | — | только владелец |

## Требования преподавателя (чётный вариант)

| Требование | Где выполнено | Доказательство | Статус |
| --- | --- | --- | --- |
| Журнал запросов пишется в таблицу БД | `src/middleware/request-log.js`, таблица `RequestLogs`, миграция 03 | `tests/log-retention.test.js`, `outage.test.js` | выполнено |
| При сбое записи журнала ответ 500 от реального сбоя, не кнопка | журнал пишется до маршрута, ошибка уходит в `errorHandler`; сбой воспроизводится откатом миграций под работающим сервером или остановкой БД (README, раздел 7) | `tests/outage.test.js`, `figures/11-real-500.png` | выполнено (решение (б) по сути принято: кнопки нет); лабораторная это JSON API, оформленная HTML-страница 500 относится к ПЗ1 |
| 404 и 500 единым форматом | `error-handler.js` (`{ error, details }`), 503 при недоступной БД | `tests/negative.test.js`, `http-extra.test.js` | выполнено |
| Пробельные значения, длины, число `>= 0`, огромные числа | `validate.js`, модель, `CHECK` в миграциях | `tests/negative.test.js`, `NEGATIVE-TESTS.md` | выполнено |
| Ограничения в отдельном файле | `limits.json` | `tests/config.test.js` | выполнено |
| У записи время создания | `createdAt` в ответах | `tests/diagrams.test.js` | выполнено |
| Нет секретов, есть `.env.example` | `.env.example`, `.gitignore` | проверка репозитория | выполнено |
| README: что сделано, как запустить, ветка (RU и EN) | `README.md`, `README.en.md` | — | выполнено |
| SQLite или PostgreSQL | поддержаны оба через `.env` | тесты на SQLite, прогон на PostgreSQL 16 | ждёт решения владельца (в) |
| Скриншоты структуры БД и Postman | `figures-pg/` (скрипт и psql), `postman_collection.json` | — | только владелец |

## Найденные пробелы и что исправлено в этом проходе

| Пробел | Приоритет | Что сделано |
| --- | --- | --- |
| Заключение отчёта утверждало «запуск на PostgreSQL не проверялся» и «118 тестов», раздел 3.1 и README говорили обратное, тестов 120 | высокий (расхождение, преподаватель заметит) | `report.tpl.md` и `report.en.tpl.md` приведены к фактам, отчёты пересобраны, линтер чистый |
| `AUDIT.md` и `NOTES.md` устарели (51 тест, «PostgreSQL не проверялся») | средний | обновлены |
| Журнал `RequestLogs` растёт | низкий | есть очистка старше 30 дней (`startLogRetention`), закрыто |

Новых функций сверх условия не добавлялось. Код и тесты менять не потребовалось: исходные 120 тестов зелёные.

## Решения владельца (оба варианта подготовлены)

| Решение | Вариант А | Вариант Б | Трудозатраты и риск |
| --- | --- | --- | --- |
| (в) База | PostgreSQL как основная (сейчас): ближе к условию, нужен Docker или Neon | только SQLite: проще защита, расходится с условием «PostgreSQL» | уже работают оба через `.env`, смена не требует кода; риск в отчёте: описывать нужно только выбранный |
| (б) Страница 500 | реальный сбой БД (сейчас) | кнопка | кнопка противоречит замечанию от 16.10, не делать |
| (д) Число вопросов | 10, ответы 5–7 (сейчас) | другое число, если условие изменят | правка раздела 3.11, 10 минут |

## Только владелец: точный список операций

Postman (коллекция `postman_collection.json`, сервер `npm start` на PostgreSQL, порт из `.env`), каждый снимок показывает URL, метод, код и тело:

1. `GET /diagrams` — 200, массив из БД.
2. `GET /diagrams/1` — 200, одна запись.
3. `POST /diagrams` с телом из `requests.http` — 201 и заголовок `Location`.
4. `PUT /diagrams/1` — 200, изменилось `updatedAt`.
5. `PATCH /diagrams/1` с `{"priority":"high"}` — 200.
6. `POST /diagrams` с пустым `title` из пробелов — 400.
7. `POST /projects` дважды с одним именем — второй ответ 409.
8. `GET /projects/1/diagrams` — диаграммы проекта (один-ко-многим).
9. `DELETE /diagrams/<id>` — 204, повтор — 404.

pgAdmin или DBeaver (подключение к `dslkit`): структура таблицы `Diagrams` с колонкой `priority` (миграция), структура `Projects` и внешнего ключа `projectId`, таблица `SequelizeMeta` с пятью миграциями, строки `RequestLogs`, данные после сида. Для рисунка 500: остановить контейнер (`docker compose stop db`), выполнить `GET /diagrams`, снять ответ 500 (или 503 для `/health`), затем `docker compose start db`.

## Что проверять независимому проверяющему

1. «Выглядит как требуется, но не делает»: откат `down` каждой миграции на PostgreSQL (не только SQLite) и повторный `db:reset`.
2. Сбой журнала: при остановленной БД действительно 500 или 503, не молчаливый успех; при откате таблицы `RequestLogs` под работающим сервером — 500.
3. Раздел 3.11 отчёта: вопросы 5, 6, 7 для варианта 26 из 10.
4. Запуск с нуля по README в свежей копии, `.env` создаётся из `.env.example`.
