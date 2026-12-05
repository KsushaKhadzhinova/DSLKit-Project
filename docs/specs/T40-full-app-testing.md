# T40 Полное тестирование приложения всеми видами и методами / Full testing of the application by every kind and method

Приложение: редактор и сайт DSLKit (`site/`, `tools/`, `server/`; лабораторные и ПЗ Части 2 проверяет T37 и T39). Основа: `docs/testing/TEST-TYPES.md` (виды тестирования, что сделано и что нельзя автоматизировать), `docs/TESTING-BY-THE-BOOK.md`, `docs/testing-kulikov/`, `testing-course/`, e2e и стенд оценки точности T24.

## RU

### Цель

Прогнать на актуальном `main` все виды тестирования, применимые к приложению, найти и доказать дефекты воспроизводимыми тестами, исправить критичные и важные, получить сводную матрицу «вид, метод, результат, находки».

### Виды и методы (проход по `TEST-TYPES.md`, дополнить недостающим)

1. **По уровню:** модульные, интеграционные, системные, приёмочные (по критериям из спек), сквозные e2e.
2. **Функциональное:** по каждой функции редактора (все нотации: ввод, разбор, отрисовка, экспорт всех форматов, импорт, панель свойств и цвет, автосохранение, проекты, шаблоны, тур, настройки, автопостроение, экспертная система, поддержка решений, вход и роли), дымовое (smoke) и санитарное (sanity), регрессионное (повтор известных дефектов).
3. **Методы проектирования тестов:** эквивалентное разбиение, граничные значения, таблицы решений, переходы состояний, попарное (pairwise) для комбинаций настроек (нотация × язык × тема × движок × формат экспорта), угадывание ошибок, исследовательское по чартерам (сессии по 30–45 минут, записи).
4. **Нефункциональное:** производительность и нагрузка (время разбора и отрисовки по размеру диаграммы, 100, 1000, 5000 узлов; отклик ввода меньше 100 мс), стресс (экстремальные входы), выносливость (длительная работа, утечки памяти: `leaks.yml`), масштабируемость сервера `server/` (нагрузка `autocannon` или аналог, лимиты), надёжность и восстановление (повреждённое хранилище, обрыв сети, офлайн, кэш service worker), совместимость (Edge, Chromium, Firefox; Windows, ширины 320–1920, масштаб 200–400%), адаптивность и ориентация, доступность (WCAG 2.2 AA: axe, клавиатура, скринридер вручную NVDA), юзабилити (эвристики Нильсена, сценарные метрики), локализация и интернационализация (RU/EN, длинные строки, числа и даты), установка и PWA.
5. **Безопасность:** OWASP Top 10 и ASVS по применимому (XSS через все поля и импорт файлов, CSP, очистка SVG, инъекции, аутентификация и сессии `server/`, права и IDOR, CSRF, SSRF в рендер-API и Kroki, загрузка файлов, утечки данных, зависимости `npm audit`, секреты `gitleaks`, статический анализ CodeQL), тесты на отказ и злоупотребление (лимиты, блокировка входа).
6. **Автоматизированные расширенные методы:** мутационное тестирование (Stryker, выжившие мутанты по важности), свойствами (`fast-check`: разбор и вывод, экспорт и импорт, круговые преобразования), метаморфическое, фаззинг парсеров (случайные и мутированные входы DSL, Mermaid, PlantUML, DOT, draw.io, BPMN, XML: не падать, не зависать, не раздувать память), контрактное (API `server/`, OpenAPI), снимковое и визуальная регрессия (скриншоты ключевых экранов по темам и языкам с допуском), доказательство повторяемости (нестабильные тесты: два прогона, второй в случайном порядке).
7. **Статические и по документам:** ESLint, `tsc`, Prettier, проверка ссылок, соответствие спеке (трассируемость требований к тестам), проверка документов RU и EN.
8. **Что нельзя автоматизировать:** список для владельца (реальный телефон, NVDA, Firefox и Edge на её машине, юзабилити с живыми людьми, PWA в настоящем Chrome) с точными шагами.

### Порядок и правила работы

- Сначала матрица планирования: для каждого вида из списка: уже есть (где), прогон сейчас, чего не хватает; затем прогон по очереди, сначала дешёвые (статика, модульные), затем интеграционные и e2e, затем нагрузка, фаззинг, мутации.
- Каждая находка: воспроизведение (тест или точная команда), серьёзность (критично, важно, малое, мелочь), место, предложение исправления; тест-доказательство добавляется в основной набор. Критичные и важные исправлять сразу (сначала тест, потом код, маленькими коммитами), малые перечислить.
- Общий отчёт `docs/testing/RESULTS-2026-11-27.md` и `.en.md` (матрица видов, числа, найденные ошибки, что не проверено и почему), обновить `docs/testing/TEST-TYPES.md`.
- Один браузер, один `npm test` или нагрузка за раз под общей блокировкой `C:\Users\zheny\.claude\locks\test.lock`; серверы на портах 3701–3799 и 5701–5799, останавливать свои процессы; Docker только при необходимости.
- Ветка `wip/t40-full-testing` (пуш только в `wip/…`), коммиты от имени владельца, на английском, без отметок ИИ.

### Критерии готовности

- Матрица закрыта: у каждого применимого вида есть прогон и результат, неприменимые обоснованы.
- Все критичные и важные находки исправлены с тестами; малые перечислены.
- `npm run verify` зелёный, покрытие 100%, `npm run eval` не хуже базовой линии, нестабильных тестов нет.
- Список «только владелец» передан. Независимый проверяющий выборочно воспроизводит находки и перепроверяет пробелы матрицы.

## EN

Run every test kind applicable to the application (site, editor, `tools/`, `server/`) on current `main`, prove defects with reproducible tests, fix the critical and important ones, and produce a summary matrix. Cover levels (unit, integration, system, acceptance, e2e), functional (smoke, sanity, regression), design techniques (equivalence partitioning, boundaries, decision tables, state transitions, pairwise, error guessing, exploratory charters), non-functional (performance and load at 100, 1000, 5000 nodes, stress, endurance and leaks, server load, reliability and recovery, compatibility, responsive, accessibility, usability, localization, installation and PWA), security (OWASP Top 10 and ASVS where applicable: XSS through every field and import, CSP, SVG sanitising, injection, auth and sessions, IDOR, CSRF, SSRF in the render API, uploads, `npm audit`, `gitleaks`, CodeQL), advanced automated methods (Stryker mutation, `fast-check` properties, metamorphic, parser fuzzing, contract, visual regression, flakiness), static and documentation checks, and a list of what only humans can do. Report: `docs/testing/RESULTS-2026-11-27.md` (+ `.en.md`) and an updated `TEST-TYPES.md`. One browser and one test or load run at a time under the shared lock; branch `wip/t40-full-testing`. **Done:** matrix closed, critical and important findings fixed with tests, `verify` green at 100% coverage, `eval` not below baseline, owner-only list handed over, independent reviewer reproduces a sample.
