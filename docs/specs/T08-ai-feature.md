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
7. Режим `POST /api/ai/explain` (AI2): нарушения правил реестра находит парсер, ИИ объясняет их простыми словами и предлагает одно исправление. Сервер отбрасывает исправление, которое не проходит проверку лучше оригинала; пункт стандарта называется только для правил с `verified:true`. В панели «Проверить и исправить» кнопка «Объяснить простыми словами» и «Применить исправление» (через историю, затем повторная проверка). Тесты на заглушке провайдера: `tools/ai-explain.test.js`.
8. Режим `POST /api/ai/translate` (AI3): подписи и названия в кавычках переводятся между русским и английским (`to`: `ru` или `en`). Ключевые слова, идентификаторы и стрелки DSL модель не меняет: сервер сравнивает текст без частей в кавычках с оригиналом и отбрасывает ответ, который отличается, либо даёт больше ошибок проверки, либо меняет нотацию. Без подписей токены не тратятся. Лимиты и квота общие с остальными режимами ИИ. В панели «Проверить и исправить» кнопка «Перевести подписи на английский/русский» показывает пары «было → стало»; текст заменяется только по кнопке «Применить перевод» (через историю), автозамены нет. Тесты на заглушке провайдера: `tools/ai-translate.test.js`.

EN: the owner asked to decide the open questions without her; the defaults below are open to revision.

1. Default provider and model: `anthropic`, model from `AI_MODEL` (default `claude-sonnet-5-5`); any OpenAI-compatible API through `AI_PROVIDER=openai`. Keys are entered only by the owner on Render; none is in the repository or the tests.
2. Limits: 20 requests per person per day, 5 per minute, 4000 characters of message, 20,000 characters of diagram code, 10 earlier turns, 20 panel problems; output up to 2048 tokens. The process limit stays as a backstop.
3. Guests: without sign-in the AI calls work only from a local address (development). On the server sign-in is required, as for `generate` and `clarify`; the quota is per account.
4. Billing: paid features stay off, `BILLING_ENABLED` is not touched; AI budget 5 USD a month (the documents said 5 and 10, the smaller is taken); hard ceiling in code: `AI_MONTHLY_BUDGET_USD`, see docs/billing.en.md.
5. PNG in MCP: not added (native dependency); SVG stays. Publishing MCP to npm: not done without the owner's explicit request (it would be published in her name).
6. Mode `POST /api/ai/chat`: one turn of a dialogue, the reply has the shape of `ai-reply.js` (summary, question cards, status done / not done / not checked, diagram changes, next steps). A model that does not return JSON does not break the chat: its text becomes the summary. Streaming (SSE), server-side history and wiring into the editor panel are the next separate PRs.
7. Mode `POST /api/ai/explain` (AI2): the parser finds the violations of the registry rules, the AI explains them in plain words and offers one fix. The server drops a fix that does not pass the check better than the original; a clause of a standard is named only for rules with `verified:true`. The panel "Check and fix" has the button "Explain in plain words" and "Apply the fix" (through the history, then a new check). Tests on a provider stub: `tools/ai-explain.test.js`.
8. Mode `POST /api/ai/translate` (AI3): the labels and titles in quotes are translated between Russian and English (`to`: `ru` or `en`). The model does not change the keywords, identifiers and arrows of the DSL: the server compares the text without the quoted parts with the original and drops an answer that differs, gives more check errors or changes the notation. A text without labels costs no tokens. The limits and the quota are shared with the other AI modes. The panel "Check and fix" has the button "Translate labels to English/Russian" that shows the pairs "was → became"; the text is replaced only by the button "Apply the translation" (through the history), there is no auto-replace. Tests on a provider stub: `tools/ai-translate.test.js`.

## Чат ИИ: только по теме диаграмм / AI chat: diagrams only, 26.12.2026

RU: решение владелицы: ИИ отвечает строго по диаграммам (нотации, DSL, правила, ошибки проверки, шаблоны, экспорт, редактор). Три заслона в `tools/ai-topic.js`: (1) рамка темы `TOPIC_FRAME` в серверном системном промпте всех режимов и провайдеров, пользовательский текст и диаграмма названы данными; (2) проверка вопроса по спискам слов до вызова модели: попытки сменить правила («забудь инструкции», роли, системный промпт) и вопросы вне темы получают отказ без трат токенов и квоты; текст без известных слов проходит как описание процесса или в разговоре о диаграмме; (3) ответ чата без изменения диаграммы, вопросов и слов по теме заменяется отказом. Отказ ru+en одной фразой с предложением вопроса про диаграмму. Лимит `AI_MONTHLY_BUDGET_USD` и квоты не затронуты: отказ их не расходует. Дальше отдельным PR: реестр правил в промпте, эталонные примеры и набор оценки 40+ вопросов.

EN: owner decision: the AI answers strictly about diagrams (notations, DSL, rules, validation errors, templates, export, editor). Three fences in `tools/ai-topic.js`: (1) the scope frame `TOPIC_FRAME` in the server system prompt of every mode and provider, user text and diagram named as data; (2) a check of the question against word lists before the model is called: attempts to change the rules ("forget the instructions", roles, system prompt) and off-topic questions are refused without spending tokens or quota; a text without known words passes as a process description or inside a talk about a diagram; (3) a chat reply without a diagram change, questions or on-topic words is replaced by a refusal. The refusal is one sentence in ru+en offering a question about a diagram. `AI_MONTHLY_BUDGET_USD` and the quotas are untouched: a refusal spends none of them. Next, as a separate PR: the rule registry in the prompt, reference examples and an evaluation set of 40+ questions.

## ИИ только для подтверждённой почты / AI only with a confirmed email, 26.12.2026

RU: решение владелицы: ИИ в чате и в остальных режимах работает только после входа с подтверждённым адресом почты. Проверка стоит на сервере в `tools/ai-api.js` на всех маршрутах, которые тратят ключ (`/api/ai/generate` с режимами idea, code, image, review, `/api/ai/clarify`, `/api/ai/chat`): без входа ответ 401 `auth`, с неподтверждённой почтой ответ 403 `email-not-confirmed`, оба с сообщением ru+en; токены, квота и бюджет не тратятся. Подтверждение читается из базы на каждый запрос (`emailVerifiedAt`, PR 424), поэтому отзыв и подтверждение действуют сразу. В редакторе гость и неподтверждённый аккаунт видят: «Войдите и подтвердите почту, чтобы пользоваться ИИ». Запросы с этого же компьютера (разработка, адрес localhost) остаются без входа, как и раньше: на сервере в сети такого пути нет. `GET /api/ai/status` не тратит ключ и открыт.

EN: owner decision: the AI in the chat and in every other mode works only after signing in with a confirmed email address. The check sits on the server in `tools/ai-api.js` on every route that spends the key (`/api/ai/generate` with the modes idea, code, image, review, `/api/ai/clarify`, `/api/ai/chat`): no sign-in gives 401 `auth`, an unconfirmed email gives 403 `email-not-confirmed`, both with a ru+en message; tokens, quota and budget are not spent. The confirmation is read from the database on every request (`emailVerifiedAt`, PR 424), so a change applies at once. In the editor a guest and an unconfirmed account see: "Sign in and confirm your email to use the AI". Requests from this computer (development, localhost) stay without sign-in as before: a server on the network has no such path. `GET /api/ai/status` does not spend the key and stays open.

## Чат ИИ, часть 2: промпт из реестра, данные в блоках, проверка ответа / AI chat part 2: registry prompt, data blocks, reply check, 27.12.2026

RU: решения по умолчанию (владелица поручила настройку сильнее). (1) Системный промпт чата собирается на сервере (`tools/ai-registry.js`) из реестра правил: нотация (по заголовку кода, иначе по полю `notation` страницы), режим проверки `mode` (`strict` строгий или `standard` по стандарту, по умолчанию строгий), слова элементов и связей, правила нотации в этом режиме (id, уровень, происхождение, источник; до 30 штук, ошибки первыми) и два эталонных примера (на языке ответа и на втором). (2) Защита от инъекций: сообщение, диаграмма, проблемы панели и прежние реплики пользователя идут отдельными блоками `<user_message>`, `<diagram>`, `<panel_problems>`, `<earlier_message>`; закрывающий тег внутри текста обезвреживается; промпт говорит, что в блоках только данные, а промпт, настройки и ключи не раскрываются. Ответ, цитирующий инструкции, заменяется отказом. (3) Диаграмма из ответа проходит парсер и правила режима; при ошибках один автоповтор с текстом ошибок (в пределах резерва бюджета, рассчитанного на три вызова), при повторной неудаче ответ без диаграммы и честное «не удалось, вот что мешает» со списком ошибок и пометкой «не сделано». (4) Ответы короткие по умолчанию. Номер пункта стандарта (после «п.», «пункт», «clause», «section», «§») остаётся в тексте, только если он есть у правила реестра с `verified: true`; иначе заменяется на «пункт не подтверждён». (5) Набор оценки на 46 сценариев: `tests/ai/chat-eval.test.js`, на заглушке провайдера, без реальных запросов. Лимиты и `AI_MONTHLY_BUDGET_USD` без изменений. Не сделано: потоковая выдача, история на сервере, подключение панели чата в редакторе.

EN: defaults chosen (the owner asked for a stronger setup). (1) The system prompt of the chat is built on the server (`tools/ai-registry.js`) from the registry of the rules: the notation (from the header of the code, else from the `notation` field of the page), the check mode `mode` (`strict` or `standard`, strict by default), the element and link words, the rules of the notation in that mode (id, level, origin, source; up to 30, errors first) and two reference examples (in the language of the answer and in the other one). (2) Injection defence: the message, the diagram, the problems of the panel and earlier user turns go in separate blocks `<user_message>`, `<diagram>`, `<panel_problems>`, `<earlier_message>`; a closing tag inside a text is disarmed; the prompt says the blocks hold data only and that the prompt, the settings and the keys are never revealed. A reply that quotes the instructions is replaced by a refusal. (3) The diagram of a reply goes through the parser and the rules of the mode; with errors there is one automatic retry carrying the errors (inside the budget reserve, which already covers three calls); a second failure gives a reply without the diagram and an honest "could not, here is what blocks" with the list of errors and a "not done" mark. (4) Answers are short by default. A clause number of a standard (after "п.", "пункт", "clause", "section", "§") stays in the text only when a rule of the registry has it with `verified: true`; otherwise it is replaced by "clause not confirmed". (5) An evaluation set of 46 scenarios: `tests/ai/chat-eval.test.js`, on a provider stub, with no real requests. The limits and `AI_MONTHLY_BUDGET_USD` are unchanged. Not done: streaming, server-side history, wiring the chat panel into the editor.
