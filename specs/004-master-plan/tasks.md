# Задачи 004 / Tasks 004

Статус: [x] сделано и слито, [~] в PR или в работе, [ ] не начато. Подробности задач T001–T111 в `AGENT-START-HERE.md`, приложение A, и в `specs/001`–`003`.

## Сделано / Done

- [x] T002 конфликт переименования; T005 квота по суткам; T010–T011 статус холста; T021 `/api/ready` и сбой почты; T040 имена для скринридера; T031 SEO RU; T081.1 реестр правил нотаций; бюджет размера обновлён; Dependabot: semver и glob в корне и testing-course.
- [x] Исправления PR 236–241 (типы, покрытие, диалог «проект удалён»).

## В PR или в работе / In PR or in progress

- [~] T030 SEO EN (PR 251, слить main)
- [~] T055 аудит интерфейса: «Решения», «Эксперт», меню, редактор, документация (PR 256)
- [~] T004 вытеснение 31-й задачи (PR 247)
- [~] T012.2 кнопки на 390 px (PR 261); T013 ссылка `?p=` (закрыт слиянием 259); T014 пометка «прошлая версия» (PR 263)
- [~] T050/T101.2 «Решения»: ничья, AHP, TOPSIS (слито 260)
- [~] T102.1 что уходит в ИИ (PR 262)
- [~] Dependabot: vite, semver (слито 258)

## Не начато / Not started

Волна 1

- [~] T001.4 тест двух профилей Chrome (testing-course/full/profiles-e2e.py)
- [ ] T003, T020, T023, T024 серверные операции, безопасность, документы
- [ ] `render.yaml` по факту развёртывания, `healthCheckPath` `/api/health`
- [ ] `override` для `glob` в `testing-course/e2e-pw`
- [ ] Сброс пароля и удаление тестового аккаунта hello@dslkit.app (пароль вводит владелец)

Волна 2

- [ ] T081.2 «Проблемы» читает реестр; T081.3 переключатель строгости (по умолчанию строго); T082 обход шаблонов; применить решения BPMN и UML
- [ ] Вопросы владельцу по пунктам стандартов (в реестре номера пунктов `verified:false`)
- [ ] T040.4, T041, T042 доступность и справка
- [ ] T102.2–T102.3, T103.2–T103.5 ИИ-помощник: проверка ответа, лимиты, вопросы с вариантами
- [ ] T103.7 Чат ИИ-помощника (требование владельца): пользователь пишет фразу «сделай такую-то диаграмму»; ИИ сразу строит черновик в редакторе и параллельно задаёт уточняющие вопросы в чате (кнопки: одиночный и множественный выбор, «другое», «пропустить»; не больше пяти за раунд (решение владельца)); ответы уточняют и перестраивают диаграмму с отменой. Переключатель режима: «С уточняющими вопросами» (по умолчанию) и «Без вопросов» (строит сразу и ничего не спрашивает); выбор запоминается. RU и EN, клавиатура и скринридер, лимиты, проверка ответа по реестру нотаций (как T102.2), тесты на заглушке модели.
- [ ] T103.8 Из аудита: предупреждение об отправке данных рядом с кнопкой отправки; единое название «ИИ-помощник» везде; сообщение о лимите называет число запросов в сутки и время сброса

Волна 3

- [ ] T051, T060–T062, T070–T072, T090–T092, T103–T111
- [ ] UI-аудит: поле поиска 64 px, нижняя область редактора, документация и SEO-пункты
- [ ] Спеки 004 и 005 по остальным запросам владельца

Волна 4а (матрица устройств и условий, T120)

- [~] T120 Отдельная проверка «Device matrix» (`.github/workflows/device-matrix.yml`, `testing-course/e2e-pw/device-matrix.config.js`): раз в сутки и вручную; на каждый PR только smoke (chromium, firefox, webkit на 3 размерах). Основные проверки не раздуваются.
  - [~] T120.1 Изучены текущие проверки: `checks.yml` «Responsive layout» (chromium, Python), `ci.yml` e2e (python, matrix браузеров), `testing-course/e2e-pw` (flows, a11y; в CI не запускался)
  - [~] T120.2 Браузеры chromium, firefox, webkit на сценариях: главная, редактор (блок, связь, экспорт), шаблоны, Решения, Эксперт
  - [~] T120.3 Устройства: Pixel, iPhone, iPad, малые Android, Galaxy Fold 280x653 и 653x280, Surface Duo, планшеты, 240–320 px, 3440x1440, 5120x1440, портрет 4K, масштаб 50–400%, портрет и ландшафт, высота 200–300 px
  - [~] T120.4 Условия: reduced-motion, color-scheme, forced-colors, prefers-contrast, шрифт системы 200%, без JavaScript, медленная сеть и офлайн, блокировка localStorage, отключённые шрифты, RTL, длинные слова, эмодзи, длинное имя файла, только клавиатура, зажатый Tab, двойной клик, потеря фокуса, resize во время работы
  - [~] T120.5 «Прошивки»: старые user agent (Safari 15/16, Chrome ESR, Android WebView) и feature detection; чего Playwright не покрывает, записано в `docs/testing/DEVICE-MATRIX.md`; облачные устройства (BrowserStack) не подключены, вопрос владельцу
  - [ ] T120.6 Дефекты из прогона в `docs/audit` (локально), исправления только подтверждённых малыми PR

Волна 4 (долг)

- [ ] `@ts-nocheck` в 50 файлах; Firefox обязательной проверкой; пороги покрытия part-2; старые ветки

Конец

- [ ] T073.1 бюджет размера
- [ ] T073.2 один PR по удалению следов ИИ
- [ ] Январь 2027: полный прогон через GitHub Actions

Владелец / Owner only

- [ ] Dependency graph и CodeQL; коды Search Console, Bing, Yandex; канал участников исследования (отложено); проверки Neon (миграция 006, резервные копии) и UptimeRobot на `/api/health`

## Owner request 2026-12-19: polish the templates

Words of the owner: templates show text over text, arrows merge into one, elements and arrows lie on each other (DFD "Online order", IDEF0 "Order process", UML class "Shop", composite "Car", UML deployment "Shop deployment"); the name "GOST 19.701-90 flowcharts" is not liked; the open template must be lit in the list; every template needs its own file name instead of order-process.dsl; all other templates are to be checked too.

- Done: hand-laid positions (pos=) for the templates that crossed, a frame for the parts of a composite structure, labels of lines no longer enlarged beyond 14 px on a small canvas, wider offset of opposite flows, "Flowchart (GOST 19.701-90)" / "Блок-схема по ГОСТ 19.701-90", geometry test of every template in both languages (labs/08-frontend-testing/templates-layout.test.js), lit template and own file names (separate PR).
