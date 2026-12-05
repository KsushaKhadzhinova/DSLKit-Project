# T08 «Добавить ИИ» / Add AI

Агент: opus или ведущий. Ветка: `feat/ai-assistant`. **Сначала уточнить объём у владельца: задача не начинается без ответа.**

## RU

**Вопросы владельцу (ответ номерами).**

1. Что входит: (а) генерация кода диаграммы из описания, (б) исправление ошибок DSL, (в) объяснение диаграммы, (г) чат-помощник?
2. Провайдер и ключ: на сервере (T04) или ключ пользователя в браузере? Ключи только в `.env`, не в репозитории.
3. Нужна ли работа без ИИ как раньше (да по умолчанию).

**Требования (после ответа).**

- Вызовы только через серверный прокси (ключ не попадает в браузер), лимиты запросов на пользователя, таймауты, отмена.
- Результат ИИ никогда не исполняется и не вставляется через `innerHTML`; код диаграммы проходит тот же разбор и очистку, предпросмотр до применения («принять / отклонить»).
- Не отправлять данные, которых пользователь не выбрал; предупреждение о том, что текст уходит внешнему сервису.
- RU/EN, доступность, деградация при недоступности сервиса.

**Тесты.** Проверки на заглушке провайдера: лимиты, ошибки, отмена, вредоносный ответ; e2e с заглушкой. Реальный провайдер только вручную владельцем.

**Критерии готовности.** `verify` и тесты сервера зелёные; безопасность проверена (`/security-review`); PR влит.

## EN

**Owner questions (answer by number).** Scope (generate / fix / explain / chat), provider and key location (server proxy vs user key; keys only in `.env`), AI stays optional.

**Requirements.** Server-side proxy, per-user limits, timeouts, cancel; AI output is never executed or injected via `innerHTML`, goes through the same parser/sanitiser with accept/reject preview; send only user-selected data with a notice; RU/EN, accessible, graceful degradation.

**Tests.** Provider stub: limits, errors, cancel, hostile output; e2e with the stub. Real provider tested manually by the owner.

**Done.** `verify` and server tests green; security review done; PR merged.

## Ответы владельца / Owner answers, 05.12.2026

RU: функции: код из описания, исправление ошибок DSL, объяснение диаграммы, чат-помощник. Место: основной редактор. Ключ: оба варианта (на сервере в `.env` и ключ пользователя в браузере). Провайдер: локальная модель. Бюджет: до 5 долларов в месяц. Доступ: только вошедшим. Лимит: 20 запросов на человека в день. Ответ: предпросмотр, «принять / отклонить». Отправляется запрос и код текущей диаграммы. Нотации: все. Язык: язык интерфейса. История: на сервере. Срок: до защиты курсового.

EN: functions: code from a description, DSL error fixing, diagram explanation, chat helper. Place: main editor. Key: both (server `.env` and user key in the browser). Provider: local model. Budget: up to 5 USD a month. Access: signed-in users. Limit: 20 requests per user per day. Answers: preview with accept or reject. Sent: the prompt and the current diagram code. Notations: all. Language: interface language. History: on the server. Deadline: before the course defence.

Уточнить / To clarify: какая локальная модель и где она работает; для какого провайдера нужны ключи и бюджет / which local model and where it runs; which paid provider the keys and budget are for.
