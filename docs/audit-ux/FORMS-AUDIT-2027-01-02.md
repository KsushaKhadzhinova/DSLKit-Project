# Аудит форм, 02.01.2027

Правила: раздел H спецификации T57. Проверено по коду: `site/app/{login,register,reset}.html`, `site/js/components/{auth,password-reset,report-issue}.js`. Приглашение и настройки экспорта проверены по коду только частично (см. «Не охвачено»).

## Что в порядке

- Вход и регистрация: у каждого поля `label for`/`id`; `autocomplete` (`username`, `current-password`, `new-password`, `email`, `name`, `one-time-code`); `type=email`/`password`, `inputmode=numeric` у кода; ошибка поля связывается через `aria-describedby`, ставится `aria-invalid`; сводка ошибок `role=alert`; проверка по `change`, затем при вводе; фокус на первое неверное поле; счётчик надёжности пароля с `aria-live=polite`.
- Тексты ошибок входа и регистрации есть в ru и en.
- Обратная связь: подписи `for/id`, `aria-describedby` на блоки ошибок, `aria-invalid`, текст не стирается при ошибке отправки.

## Исправлено кодом (с тестом)

| Форма | Дефект | Исправление |
|---|---|---|
| Сброс пароля | Общая строка ошибки не была связана с полем: экранный диктор не читал причину вместе с полем, `aria-invalid` не ставился | Поле с ошибкой получает `aria-invalid` и `aria-describedby` на строку ошибки, при следующей отправке снимаются; тест в `password-reset.test.js` |
| Обратная связь | Тексты «Проверьте email.», «Нужно согласие.», «Опишите проблему.» не говорили, как исправить | Конкретные тексты ru/en (что ввести, что отметить) |

## Предложения по дизайну (A/B/N, без правок в коде)

1. **Сводка ошибок сверху длинной формы (регистрация).** A: сводка со ссылками на поля; B: оставить ошибки рядом с полями (сейчас); N: без изменений. Рекомендация: B, форма короткая.
2. **Пароль после неудачного входа очищается** (`clearPasswords`). A: оставить (безопасность); B: не очищать при ошибке «неверный пароль». Решение за владельцем: правило H «введённое не теряется» конфликтует с гигиеной паролей.
3. **Сброс пароля: ошибки поля и подсказки** только в общей строке сверху. A: ошибка под каждым полем как во входе; B: как сейчас.
4. **Проверка на blur в форме обратной связи.** Сейчас ошибки только при отправке. A: проверять при уходе с поля.

## Не охвачено

Приглашения (серверные, без отдельной страницы формы в `site/`), настройки экспорта (`site/app/settings.html`, 5 форм) и экспертная форма `expert.html`: сверять при следующем проходе. Страница `request.html` (заявка) проверена только по разметке.

# Summary (en)

Login, register and feedback forms already follow the rules (labels, autocomplete, types, aria-describedby, aria-invalid, live regions, ru/en texts). Fixed with tests: reset-password errors were not tied to the field (now `aria-invalid` + `aria-describedby`); feedback error texts did not say how to fix (now specific, ru/en). Visual proposals A/B/N are listed above (password clearing after failed login, per-field errors on reset, blur validation in feedback). Not covered: invitations, export settings, expert form.
