# Сообщить о проблеме (Report a problem)

Кнопка «Сообщить о проблеме» стоит в подвале сайта (ru и en) и в строке состояния редактора. Открывает короткую форму: тип (ошибка, предложение, вопрос), описание до 2000 символов, необязательный email для ответа, отметка «приложить техническую информацию» (включена), в редакторе ещё «приложить мою диаграмму» (выключена) и согласие.

Технические данные: версия, нотация, язык, размер экрана, браузер. Текст диаграммы не уходит без отдельной отметки (до 20 000 символов).

## Сервер

`POST /api/feedback` (без входа; токен, если есть, привязывает письмо к аккаунту). Ответ всегда `202 {"status":"received"}` или `400 validation_failed`, `429 rate_limited`, без подробностей.

- Лимиты: по адресу `feedbackRateMax` за `feedbackRateWindowMinutes` (5 за 30 минут), по аккаунту `feedbackPerUserMax` (10), всё в `server/limits.json`.
- Ловушка: заполненное скрытое поле `website` даёт обычный ответ `202`, но ничего не сохраняется.
- Хранение: таблица `feedback_reports` (миграция `007-feedback`), срок хранения `feedbackRetentionDays` (365); при удалении аккаунта записи удаляются.
- Письмо владельцу: тот же Resend и `MAIL_OWNER_TO`, что у формы контактов; очередь с повторами (`server/src/feedback-mail.js`), в тему письма текст пользователя не попадает.
- Issue в GitHub автоматически не создаётся (нужен токен, только с разрешения владельца).

## Проверки

`server/tests/feedback.test.js`, `labs/05-javascript-interactivity/report-issue.test.js`, `testing-course/full/feedback-e2e.py`.

---

# Report a problem

The button sits in the site footer (ru and en) and in the editor status bar. It opens a short form: type, description (up to 2000 characters), optional reply email, "attach technical info" (on), in the editor also "attach my diagram" (off), and consent. Technical info is version, notation, language, screen size and browser; diagram text is never sent without its own checkbox.

Server: `POST /api/feedback`, guests allowed, optional bearer token links the report to the account. Limits per IP and per account live in `server/limits.json`; a filled `website` honeypot is answered `202` and stored nowhere; reports go to table `feedback_reports` (migration `007-feedback`) and to the owner by the existing Resend queue. No GitHub issue is created automatically.
