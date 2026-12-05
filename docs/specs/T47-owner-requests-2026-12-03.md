# T47 Поручения владелицы от 03.12.2026 / Owner requests of 2026-12-03

Правило: каждое новое поручение владелицы записывается в спеку (новая задача, дополнение или замена прежнего текста), затем выполняется по очереди.
Rule: every new owner request is written into the specs (new task, update or rewrite), then done in order.

## RU: очередь

| №   | Поручение                                                                                                                                                                                                            | Состояние на 03.12                                        |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| 1   | Закрыть PR кликами через браузер владелицы; сначала уточнить: слить или закрыть                                                                                                                                      | ждет браузер и ответ                                      |
| 2   | Интерфейс: кнопки сайта крупнее, редактора меньше; одна шкала шрифтов, отступов, высот, радиусов; выравнивание; золотое сечение; адаптивность; светлая и темная тема; ru и en; браузеры и устройства                 | PR 112, не слит                                           |
| 3   | Убрать маркеры шаблонности; главная без лишних блоков; нотации и тарифы таблицами (дополняет T11)                                                                                                                    | частично в PR 112, таблица нотаций не сделана             |
| 4   | Страницы ошибок сайта: что не так, почему, как починить, как обойти, когда повторить, кому написать; один язык; кот                                                                                                  | проверить в PR 112                                        |
| 5   | Превью на шаблонах и проектах, значки нотаций, звездочка «в избранное»                                                                                                                                               | не сделано                                                |
| 6   | Оплата с налогом по стране и региону, тестовый режим                                                                                                                                                                 | спека T46; проверить, что покрывает PR 113                |
| 7   | Фигма: все страницы, дизайны, прототипы; макеты через Claude Design с согласованием                                                                                                                                  | не начато                                                 |
| 8   | Проверки волнами: CI и уязвимости, установка с нуля, Playwright, axe, клавиатура, Lighthouse, Stylelint (дополняет T11, T40)                                                                                         | волны 1-2 в wip/checks-playwright, дефекты в docs/testing |
| 9   | Раскладка 320-1920 и масштаб 200 %, меньше движения, высокий контраст, NVDA, касания, печать, медленная сеть, SEO, офлайн, горячие клавиши, буфер, даты                                                              | не начато                                                 |
| 10  | «Ломатель» и надежность: странные данные, переполнение хранилища, две вкладки, отмена и повтор, старые диаграммы, миграции, память; DSL туда и обратно, ошибки, большие схемы, нотации, экспорт (дополняет T39, T43) | не начато                                                 |
| 11  | Безопасность, политика конфиденциальности, удаление аккаунта, лицензии, производительность, тексты, сравнение с аналогами, телеметрия, обратная связь                                                                | не начато                                                 |
| 12  | Проверяющий проверяющих и единый список дефектов                                                                                                                                                                     | не начато                                                 |
| 13  | Фокус-группа 12 модельных персонажей (sonnet, до 3 fable), после исправлений (дополняет T45)                                                                                                                         | не начато                                                 |
| 14  | Репетиция защиты, второй читатель отчетов, проверка заимствований, запасное демо                                                                                                                                     | не начато                                                 |
| 15  | Отчеты: независимая проверка ПЗ1 (60dfe4f6); фраза на стр. 3 ПЗ2; страницы ЛР3 и рисунок 12; рисунки 14-15 ЛР2; затем ЛР5, ПЗ3, ЛР6-ЛР8, ПЗ4                                                                         | частично                                                  |
| 16  | Уязвимости зависимостей в main (по Dependabot)                                                                                                                                                                       | PR 111 закрывает часть                                    |
| 17  | Задачи спеки по порядку: T05, T06, T10, T07, T08 (объем уточнить), T24-T36                                                                                                                                           | не начато                                                 |

Постоянные правила: коммиты после каждого шага; следить за лимитами и контекстом; в main без решения владелицы не вливать; форму записи в бету не менять (тесты лабы 4).

## EN: queue

Same items and order: close PRs in the owner's browser after confirming merge or close; interface scale and responsiveness; remove generated-look markers; detailed site error pages; previews, notation icons and favourites; checkout with location tax (T46); Figma and design mock-ups; check waves; layout, accessibility and platform checks; breaker, reliability and DSL checks; security, privacy and performance; verification of findings; synthetic focus group; defence rehearsal and report reading; coursework reports; dependency vulnerabilities; spec tasks T05, T06, T10, T07, T08, T24-T36.

## 05.12.2026

RU: доделать все, что нужно к сдаче курсового, и сам курсовой (записка по структуре кафедры, приложение, запуск, проверки); открыть в браузере владелицы сайты, где нужно ввести свои учетные данные или взять сведения. Приоритет выше остальной очереди.

EN: finish everything required to submit the course project, including the project and the explanatory note; open in the owner's browser the sites where she must sign in or collect information. Higher priority than the rest of the queue.

## 05.12.2026: скриншоты / screenshots

RU: рисунки и скриншоты по лабораторным не переснимать; снять скриншоты по ПЗ, курсовому и для диплома.

EN: do not retake lab figures; take screenshots for the practicals, the course project and the diploma.

## 05.12.2026: скриншоты для диплома / diploma screenshots

RU: редактор и весь сайт (все страницы и состояния редактора); снимать после курсового, когда интерфейс не будет меняться.

EN: the editor and the whole site (all pages and editor states); take them after the course project, once the interface is stable.

## 05.12.2026: задачи спеки до курсового / spec tasks before the course project

RU: курсовой начинать после задач спеки, нужных до его сдачи: T37 (ЛР1-ЛР5, ПЗ1-ПЗ3), ЛР6-ЛР8 и ПЗ4 по условиям, T38 (правила и отчеты), T39 (конкурс по взлому ПЗ1 и ПЗ2). T40, T41, T43, T45 охватывают весь проект и идут после курсового, кроме их частей о курсовом. Толкование ведущего чата, владелица может изменить.

EN: start the course project only after the spec tasks needed before submitting it: T37, labs 6-8 and practical 4, T38, T39. T40, T41, T43, T45 cover the whole project and follow the course project. This is the lead chat reading; the owner may change it.

## 05.12.2026: Juice

RU: использовать для дизайна также https://tryjuice.ai/ (внешний сервис, исследовательская версия; вход в учетную запись делает владелица; данные проекта наружу только после ее согласия).

EN: also use https://tryjuice.ai/ for design (external research preview; the owner signs in; project data leaves only with her consent).

## 05.12.2026: отчеты по лабораторным / lab reports

RU: отчеты по лабораторным работам не писать и не доделывать. Код, тесты и README лабораторных остаются; отчеты по ПЗ и записка курсового нужны.

EN: do not write or finish lab reports. Lab code, tests and README stay; practical reports and the course note are still needed.

## 05.12.2026: подтвержденная очередь / confirmed queue

RU: до курсового: PR 122, ЛР5, ПЗ3 и ПЗ4 с отчетами и скриншотами, ЛР6-ЛР8, T39, T50. Затем курсовой. Затем T10, T07, T08, T11, T40, T41, T43, T45, T24-T36, T46, T48, T49, превью и звездочки, Figma, фокус-группа, волны проверок 3-5, репетиция защиты. Отчеты по лабораторным не нужны.

EN: before the course project: PR 122, lab 5, practicals 3 and 4 with reports and screenshots, labs 6-8, T39, T50; then the course project; then the remaining tasks listed above. No lab reports.

## 05.12.2026: порядок T50 и T39 / order of T50 and T39

RU: сначала T50; конкурс по взлому (T39) делать после курсового.

EN: T50 first; the break contest (T39) comes after the course project.

## 05.12.2026: код и программа важнее отчетов / code first

RU: главное код и работающая программа, отчеты второстепенны. Курсовой: изменение тегов (полный CRUD трех сущностей), пакеты helmet и cors. В записке без длинного тире; в перечне ИИ-инструментов указать Claude Code (коммиты остаются без пометок). Нужен список возможных дополнений и анализ: сделано, не сделано, не соответствует, делается, планируется, где нужен ввод владельца.

EN: code and a working program come before reports. Course project: tag update (full CRUD for three entities), helmet and cors packages. No em dash in the note; list Claude Code among the AI tools (commits stay without attributions). Wanted: a list of possible additions and a status analysis including where owner input is needed.
