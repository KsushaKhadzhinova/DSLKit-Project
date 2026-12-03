# T41 Конкурсы по поиску дефектов, взломов и невозможных сценариев по всему проекту / Whole-project defect, attack and impossible-scenario contests

Расширение T39 (ПЗ1 и ПЗ2) на весь проект: все лабораторные и практические Части 2, лабораторные и сайт Части 1, редактор, `server/`, курсовой. Правила очков, команды и критерии конца конкурса те же, что в `T39-break-contest-pz1-pz2.md`. Запуск: после того, как ПЗ1–ПЗ4 и их отчёты приняты (очередь в `T37`), по одному объекту за раз, строго по очереди. Список находок и итогов: `docs/audit/contest/<объект>.md` и `.en.md`, сводка `docs/audit/contest/CONTEST.md`.

## RU

### Объекты и их особые векторы атак

| Объект | Особые векторы |
| --- | --- |
| ЛР1 Express (массив) | инъекции в параметры и тела, огромные значения, `__proto__` и загрязнение прототипа, заголовки, пути, 413, обработка JSON, остановка сервера |
| ЛР2 Sequelize (PostgreSQL) | SQL-инъекции (сырые запросы, `order`, `where` из ввода), транзакции и откат, миграции, 409, каскады, соединения и утечки пула, отказ БД |
| ЛР3 аутентификация | подбор пароля, тайминг, JWT (алгоритм `none`, подмена, срок, повтор), роли и повышение прав, блокировка и её обход, утечка существования аккаунта, хранение паролей, сессии |
| ПЗ1, ПЗ2 | всё из `T39` (повторный раунд после гарантий) |
| ЛР4 React состояние | XSS через состояние и `localStorage`, повреждённые данные хранилища, гонки обновлений, утечки подписок и памяти |
| ЛР5 React и сервер | токены (хранение и утечка), CORS, отмена и гонки запросов, оптимистичные обновления и откат, XSS из ответов сервера, перехват и повтор |
| ПЗ3 маршрутизация | обход защищённых маршрутов по URL, возврат после входа и открытые редиректы, роли, параметры маршрута, `HashRouter` и `basename`, XSS через параметры |
| ПЗ4 Context и reducer | недопустимые действия, гонки диспетчеризации, нарушение инвариантов, утечки |
| ЛР6 MongoDB | NoSQL-инъекции (операторы `$`), схемы и индексы, агрегации, журнал в коллекцию, отказ БД, DoS через регулярные выражения |
| ЛР7 WebSocket | проверка `Origin`, подмена комнат и личных сообщений, флуд и ограничения, огромные сообщения, токен входа, утечки соединений, инъекции в чат (XSS) |
| ЛР8 Docker | образы (секреты в слоях, root, лишние пакеты), `docker-compose` (порты, сети, тома, `read_only`, лимиты), healthcheck, `.env`, внутренняя сеть, утечки через журналы, перезапуск и потеря данных |
| Часть 1: сайт и ЛР1–ЛР8 | CSP, очистка SVG, XSS через все поля, service worker и кэш, формы, заголовки, зависимости |
| Редактор `site/` | импорт и экспорт (DSL, Mermaid, PlantUML, DOT, draw.io, BPMN, XML: XXE, bomb, огромные файлы), SVG, `localStorage`, хранилище аккаунтов в браузере, ИИ-слой (`tools/ai-*.js`: инъекции подсказок, утечки ключа, ответ модели как данные), рендер-API и Kroki (SSRF), PWA |
| `server/` | повторный раунд после правок T04: IDOR, роли, JWT, гонки, миграции, PostgreSQL, нагрузка |
| Курсовой проект | всё, что относится к его стеку, по готовности |

### Категории (у каждой команды из T39 свой набор, плюс)

- **Инъекции:** SQL, NoSQL, команды ОС, шаблонов (EJS, JSX), заголовков, журнала (подмена строк), путей, XML (XXE), регулярных выражений (ReDoS), прототипа, CRLF.
- **Утечки:** данных (email, хеши, токены, чужие записи), информации (стек, пути, SQL, версии, имена таблиц), секретов (`.env`, образы, история Git, журналы, скриншоты), памяти и ресурсов (соединения, сокеты, таймеры, обработчики), через сторонние каналы (заголовки, кэш, `Referer`, `localStorage`).
- **Безопасность:** аутентификация, авторизация и роли, сессии и токены, CSRF, XSS, CORS, SSRF, загрузка файлов и обход путей, DoS и лимиты, небезопасные зависимости (`npm audit`, лицензии, цепочка поставок), конфигурация (заголовки, TLS-заметки, права контейнера), криптография (хеширование, соль, срок).
- **Невозможные сценарии:** гонки и параллельные действия разных пользователей, потеря соединения между шагами, повторная отправка, устаревшее состояние, изменение удалённого, обрыв БД посреди транзакции, перезапуск на лету, сбой журнала, переполнение диска и таблицы, сбой часов, неожиданные типы и кодировки.
- **Надёжность и поломки:** падения процесса, неперехваченные исключения и `unhandledRejection`, зависания, утечки памяти (`leaks.yml`), некорректное завершение, зависимости от порядка запуска.

### Порядок

1. Объект выбирается по очереди из таблицы; для каждого команды работают по очереди (не больше одного браузера и одного прогона тестов за раз под общей блокировкой `C:\Users\zheny\.claude\locks\test.lock`).
2. После раунда исполнитель объекта исправляет все засчитанные находки (сначала тест-доказательство, потом код); повторный раунд до критерия конца (нет критичных и важных, не более пяти малых).
3. Независимый проверяющий вне конкурса подтверждает закрытие.
4. Сводка по проекту: матрица «объект × категория» с числом найденных и закрытых, что осталось, что нельзя проверить без людей (рекомендация владельцу).

## EN

Extends T39 to the whole project: all Part 2 labs and practicals, Part 1 labs and site, the editor, `server/`, the coursework. Same scoring, teams and end criterion as T39. Run after practicals 1–4 and their reports are accepted, one target at a time, strictly in order. Targets and special attack vectors: Lab 1 (prototype pollution, huge values, paths, 413), Lab 2 (SQL injection in raw queries and `order`/`where`, transactions, pool leaks, DB failure), Lab 3 (brute force, timing, JWT `none` and tampering, privilege escalation, lockout bypass, account-existence leak), practicals 1 and 2 (second round after the guarantees), Lab 4 and Lab 5 (XSS, token storage, CORS, request races, optimistic rollback), practical 3 (protected-route bypass, open redirects, role checks), practical 4 (invalid actions, dispatch races), Lab 6 (NoSQL operator injection, ReDoS), Lab 7 (`Origin`, room and DM spoofing, flooding, huge messages, chat XSS, connection leaks), Lab 8 (secrets in image layers, root, compose ports, networks, volumes, logs, data loss), Part 1 site (CSP, SVG sanitising, service worker), the editor (import parsers including XXE and bombs, AI layer prompt injection and key leaks, render API SSRF), `server/` (second round) and the coursework when ready. Categories: injections (SQL, NoSQL, OS command, template, header, log forging, path, XML, ReDoS, prototype, CRLF), leaks (data, information, secrets, memory and resources, side channels), security (authn, authz, sessions, CSRF, XSS, CORS, SSRF, uploads, DoS, dependencies and supply chain, configuration, cryptography), impossible scenarios (races, connection loss between steps, stale state, DB drop mid-transaction, restart, log failure, disk full, clock failure, unexpected types and encodings), reliability (crashes, unhandled rejections, hangs, leaks, shutdown). For each target: rounds until a round has no critical or important findings and at most five small; the target's executor fixes every counted finding (proof test first); an independent reviewer outside the contest confirms; a project-wide matrix "target × category" with found and closed counts is the final summary.
