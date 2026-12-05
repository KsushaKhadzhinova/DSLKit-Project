# T43 Качество и безопасность кода по всему проекту и всем работам / Code quality and security across the whole project and all works

Шесть направлений по запросу владельца, каждое охватывает **весь проект и все работы**: Часть 1 (сайт и ЛР1–ЛР8), Часть 2 (ЛР1–ЛР8, ПЗ1–ПЗ4, курсовой), редактор (`site/`, `tools/`), `server/`. Порядок в очереди: после ПЗ1–ПЗ4 с отчётами, допов (T42) и конкурсов (T39, T41). Каждое направление: исполнитель, независимый проверяющий, слияние; строго по очереди. Сводный отчёт: `docs/audit/quality/SUMMARY.md` и `.en.md`.

## RU

### 1. Долг типов (бывший T10, пункт 1)

Убрать все `// @ts-nocheck` (около 50 файлов в `site/js`, `tools/`, а также проверка частей Части 2 там, где есть JS без типов), строгий `tsc --checkJs` проходит по всему коду без отключений и без ослабления `tsconfig`. По группам файлов, одним PR на группу; счётчик в отчёте; покрытие тестами не падает. Для сдаваемых работ Части 2 типизация не должна менять поведение (контрактные тесты зелёные).

### 2. Мутационное тестирование всех работ

Stryker для каждой работы и папки (`site/js`, `tools/`, `server/`, `part-2/*`, Часть 1): порог не ниже 85% убитых мутантов, цель 90%. Выжившие мутанты по важности: важные закрываются тестами (не удалением кода и не ослаблением мутаций), отчёт `docs/audit/quality/mutation-<дата>.md`. Для ПЗ1 и ПЗ2 порог входит в гарантии «не сломать» (T39). Запуск порциями, без блокировки машины, под общим замком.

### 3. Аудит зависимостей и лицензий

`npm audit` (все папки, включая dev), устаревшие версии (`npm outdated`), уязвимости и безопасные обновления, несовместимые лицензии (MIT, Apache, GPL и копилефт в зависимостях и транзитивных), лишние и неиспользуемые зависимости, `engines` и версия Node, воспроизводимость (`package-lock`), цепочка поставок (скрипты установки, подозрительные пакеты, опечатки в именах). Обновления по безопасности делаются отдельными небольшими PR с зелёными тестами; список лицензий в `docs/audit/quality/licenses.md`.

### 4. Секреты и история Git

`gitleaks` по всей истории и всем веткам, поиск реальных паролей, ключей, токенов и строк подключения в старых коммитах, снимках, отчётах, скриншотах, образах Docker, журналах и документах; проверка `.env.example` и `.gitignore`; ключи, которые когда-либо были в репозитории, считаются скомпрометированными: список к немедленной замене владельцем (сами значения в отчёт не пишутся); план очистки истории (только по решению владельца: переписывание истории необратимо), правила, чтобы не повторилось (хуки, `guard`).

### 5. Проверка CI/CD

Какие проверки обязательные в `main protection` и нет ли дыр (обход через пути, `workflow_run` и токены, права `GITHUB_TOKEN`, внешние действия без закрепления по SHA, секреты в логах), стабильность и нестабильные тесты, скорость (кеши, матрицы, параллельность, лишние прогоны), покрытие путей `part-2/*` в CI, предложения по обязательным проверкам (изменение набора за владельцем), документ `docs/CI-CHECKS.md` и `.en.md` актуален, автослияние безопасно для `wip/`-веток и для веток работ.

### 6. Нагрузочные тесты серверов

Все серверы: ЛР1, ЛР2, ЛР3, ПЗ1, ПЗ2, ЛР6, ЛР7, `server/`, а также рендер-API и `tools/server.js`: пределы (запросов в секунду, задержка p50, p95, p99, ошибки), поведение под перегрузкой (очередь, 429 и 503 вместо падения, лимиты тел и соединений), утечки (куча, дескрипторы, соединения БД, сокеты), долгая работа (выносливость, часы работы), восстановление после сбоя БД, медленные клиенты и обрыв соединений, WebSocket-флуд (ЛР7). Инструменты: `autocannon` или аналог; результаты в `docs/audit/quality/load-<дата>.md` с таблицей «сервер × сценарий × результат» и рекомендациями; проверки утечек (`leaks.yml`) обновляются при необходимости. Нагрузка запускается только под общей блокировкой и порциями, чтобы не перегружать машину.

### Критерии готовности

- По каждому направлению отчёт RU и EN, список найденного и исправленного, оставшиеся риски; изменения кода под тестами, `npm run verify` и тесты затронутых работ зелёные, покрытие не снижено.
- Исправления для сдаваемых работ не меняют требуемого условием поведения; их согласует приёмка T37.
- Независимый проверяющий воспроизводит выборочные находки и проверяет закрытие.

## EN

Six strands across the whole project and all works (Part 1 site and labs 1–8, Part 2 labs 1–8, practicals 1–4, coursework, the editor, `tools/`, `server/`): (1) type debt: remove all `@ts-nocheck` (about 50 files) and pass strict `tsc --checkJs` with no disabling or loosening; (2) mutation testing of every work with Stryker, at least 85% killed (goal 90%), surviving mutants closed with tests; (3) dependency and licence audit: `npm audit`, `npm outdated`, copyleft and incompatible licences, unused packages, `engines`, lockfiles, supply-chain signals; (4) secrets and Git history: `gitleaks` over all history and branches, real passwords or keys in old commits, screenshots, images and logs, a list of credentials to rotate (values never written), a history-cleanup plan only by the owner's decision; (5) CI/CD review: required checks and gaps (`workflow_run`, token permissions, unpinned actions, secrets in logs), flakiness, speed, `part-2/*` coverage, an up-to-date `docs/CI-CHECKS.md`; (6) load tests of all servers (labs 1, 2, 3, 6, 7, practicals 1 and 2, `server/`, render API): limits, p50/p95/p99, overload behaviour (429 and 503 instead of crashing), leaks, endurance, DB-failure recovery, slow clients, WebSocket flooding. Runs after practicals 1–4 with reports, extras (T42) and contests (T39, T41), strictly in order, under the shared test lock. Done: RU and EN report per strand, findings and fixes with tests, `verify` green, coverage not lowered, fixes to graded works do not change the behaviour the conditions require, an independent reviewer confirms.
