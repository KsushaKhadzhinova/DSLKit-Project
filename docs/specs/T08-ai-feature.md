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

## Чат ИИ: решения по умолчанию / AI chat: defaults, 25.12.2026

RU: владелец поручила решить открытые вопросы самим; принято по разумным умолчаниям, пересматривается по её слову.

1. Провайдер и модель по умолчанию: `anthropic`, модель из `AI_MODEL` (по умолчанию `claude-sonnet-5-5`); любой OpenAI-совместимый API через `AI_PROVIDER=openai`. Ключи вводит только владелец на Render, в репозитории и в тестах их нет.
2. Лимиты: 20 запросов на человека в день, 5 в минуту, 4000 символов сообщения, 20 000 символов кода диаграммы, 10 прошлых реплик, 20 проблем панели; выход до 2048 токенов. Лимит процесса остаётся запасным потолком.
3. Гости: без входа ИИ-вызовы разрешены только с локального адреса (разработка). На сервере нужен вход, как у `generate` и `clarify`: квота считается на аккаунт.
4. Оплата: платные функции остаются выключенными, `BILLING_ENABLED` не трогается; бюджет ИИ 5 USD в месяц (в документах было 5 и 10, взято меньшее); жёсткий потолок в коде: `AI_MONTHLY_BUDGET_USD`, см. docs/billing.md.
5. PNG в MCP: не добавляется (нативная зависимость); остаётся SVG. Публикация MCP в npm: не делается без явной просьбы владельца (публикация от её имени).
6. Режим `POST /api/ai/chat`: один ход диалога, ответ в форме `ai-reply.js` (итог, карточки вопросов, статус «сделано / не сделано / не проверено», изменения диаграммы, следующие шаги). Модель, не вернувшая JSON, не ломает чат: её текст становится итогом. Поток (SSE), история на сервере и подключение к панели редактора идут следующими отдельными PR.

EN: the owner asked to decide the open questions without her; the defaults below are open to revision.

1. Default provider and model: `anthropic`, model from `AI_MODEL` (default `claude-sonnet-5-5`); any OpenAI-compatible API through `AI_PROVIDER=openai`. Keys are entered only by the owner on Render; none is in the repository or the tests.
2. Limits: 20 requests per person per day, 5 per minute, 4000 characters of message, 20,000 characters of diagram code, 10 earlier turns, 20 panel problems; output up to 2048 tokens. The process limit stays as a backstop.
3. Guests: without sign-in the AI calls work only from a local address (development). On the server sign-in is required, as for `generate` and `clarify`; the quota is per account.
4. Billing: paid features stay off, `BILLING_ENABLED` is not touched; AI budget 5 USD a month (the documents said 5 and 10, the smaller is taken); hard ceiling in code: `AI_MONTHLY_BUDGET_USD`, see docs/billing.en.md.
5. PNG in MCP: not added (native dependency); SVG stays. Publishing MCP to npm: not done without the owner's explicit request (it would be published in her name).
6. Mode `POST /api/ai/chat`: one turn of a dialogue, the reply has the shape of `ai-reply.js` (summary, question cards, status done / not done / not checked, diagram changes, next steps). A model that does not return JSON does not break the chat: its text becomes the summary. Streaming (SSE), server-side history and wiring into the editor panel are the next separate PRs.

## Чат ИИ: только по теме диаграмм / AI chat: diagrams only, 26.12.2026

RU: решение владелицы: ИИ отвечает строго по диаграммам (нотации, DSL, правила, ошибки проверки, шаблоны, экспорт, редактор). Три заслона в `tools/ai-topic.js`: (1) рамка темы `TOPIC_FRAME` в серверном системном промпте всех режимов и провайдеров, пользовательский текст и диаграмма названы данными; (2) проверка вопроса по спискам слов до вызова модели: попытки сменить правила («забудь инструкции», роли, системный промпт) и вопросы вне темы получают отказ без трат токенов и квоты; текст без известных слов проходит как описание процесса или в разговоре о диаграмме; (3) ответ чата без изменения диаграммы, вопросов и слов по теме заменяется отказом. Отказ ru+en одной фразой с предложением вопроса про диаграмму. Лимит `AI_MONTHLY_BUDGET_USD` и квоты не затронуты: отказ их не расходует. Дальше отдельным PR: реестр правил в промпте, эталонные примеры и набор оценки 40+ вопросов.

EN: owner decision: the AI answers strictly about diagrams (notations, DSL, rules, validation errors, templates, export, editor). Three fences in `tools/ai-topic.js`: (1) the scope frame `TOPIC_FRAME` in the server system prompt of every mode and provider, user text and diagram named as data; (2) a check of the question against word lists before the model is called: attempts to change the rules ("forget the instructions", roles, system prompt) and off-topic questions are refused without spending tokens or quota; a text without known words passes as a process description or inside a talk about a diagram; (3) a chat reply without a diagram change, questions or on-topic words is replaced by a refusal. The refusal is one sentence in ru+en offering a question about a diagram. `AI_MONTHLY_BUDGET_USD` and the quotas are untouched: a refusal spends none of them. Next, as a separate PR: the rule registry in the prompt, reference examples and an evaluation set of 40+ questions.

## ИИ только для подтверждённой почты / AI only with a confirmed email, 26.12.2026

RU: решение владелицы: ИИ в чате и в остальных режимах работает только после входа с подтверждённым адресом почты. Проверка стоит на сервере в `tools/ai-api.js` на всех маршрутах, которые тратят ключ (`/api/ai/generate` с режимами idea, code, image, review, `/api/ai/clarify`, `/api/ai/chat`): без входа ответ 401 `auth`, с неподтверждённой почтой ответ 403 `email-not-confirmed`, оба с сообщением ru+en; токены, квота и бюджет не тратятся. Подтверждение читается из базы на каждый запрос (`emailVerifiedAt`, PR 424), поэтому отзыв и подтверждение действуют сразу. В редакторе гость и неподтверждённый аккаунт видят: «Войдите и подтвердите почту, чтобы пользоваться ИИ». Запросы с этого же компьютера (разработка, адрес localhost) остаются без входа, как и раньше: на сервере в сети такого пути нет. `GET /api/ai/status` не тратит ключ и открыт.

EN: owner decision: the AI in the chat and in every other mode works only after signing in with a confirmed email address. The check sits on the server in `tools/ai-api.js` on every route that spends the key (`/api/ai/generate` with the modes idea, code, image, review, `/api/ai/clarify`, `/api/ai/chat`): no sign-in gives 401 `auth`, an unconfirmed email gives 403 `email-not-confirmed`, both with a ru+en message; tokens, quota and budget are not spent. The confirmation is read from the database on every request (`emailVerifiedAt`, PR 424), so a change applies at once. In the editor a guest and an unconfirmed account see: "Sign in and confirm your email to use the AI". Requests from this computer (development, localhost) stay without sign-in as before: a server on the network has no such path. `GET /api/ai/status` does not spend the key and stays open.
