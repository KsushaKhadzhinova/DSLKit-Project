# Спека 004: общий план и все задачи / Spec 004: master plan and all tasks

## RU

Цель: одно место, где перечислено всё, что осталось сделать по DSLKit (редактор диаграмм как кода, https://dslkit.app), и порядок работы.

Правила владельца, которые действуют для каждой задачи:

- Коммиты только от имени владельца, без `Co-Authored-By` и пометок ИИ.
- GitHub Flow: короткая ветка от свежей `origin/main`, PR, слияние при 100 из 100 проверок, ветка удаляется. Обхода проверок нет.
- Без прямого вопроса владельцу не менять: ruleset `main` и список обязательных проверок, секреты и переменные Render, права администратора, платные функции, DNS; не вводить ключи и пароли в поля; не публиковать от имени владельца.
- Аудит и исследования только локально (`docs/audit/`, `docs/research/`).
- Нотации проверяются строго по первоисточникам; сомнительное идёт вопросом владельцу.
- Исправлять только то, что подтверждено кодом или тестом.
- Не больше четырёх подчатов одновременно; Haiku для простого, Sonnet для нотаций и ИИ.

Решения владельца (19.12.2026): квота в календарных сутках (UTC); BPMN без начала или конца это ошибка; петля в BPMN допустима; конечный узел UML Activity не обязателен; закрыть все 9 оповещений Dependabot; проверка здоровья остаётся `/api/health`; следы ИИ убрать одним PR в самом конце.

## EN

Goal: one place that lists everything left to do for DSLKit and the order of work.

Owner rules for every task: commits only as the owner with no `Co-Authored-By` or AI marks; GitHub Flow with merge only at 100/100 checks and no bypass; no changes to the `main` ruleset, Render secrets, admin rights, paid features or DNS without asking; no keys or passwords typed into fields; audits stay local; notation checks follow primary standards; fix only what code or a test confirms; at most four sub-chats at once.

Owner decisions (2026-12-19): quota per calendar day (UTC); BPMN without start or end is an error; BPMN self-loop is allowed; UML activity final node is not required; close all 9 Dependabot alerts; health check stays `/api/health`; AI traces removed in one PR at the very end.
