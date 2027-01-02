# Комментарии и роль «Комментатор»: состояние на 2027-01-02

Только исследование, код не менялся. Проверено по `origin/main` (c6b768ca) и головам PR 557, 583, 604 (`refs/pull/N/head`).

## 1. Что есть на main

- Роль `commenter` выдаётся: окно участников (`site/js/components/share-dialog.js`, подпись «Комментатор»), сервер принимает роль (`server/src/schema.js`, миграция `014-project-member-roles.js`, письма в `mail-text.js`).
- Право `comment` есть в таблице прав (`server/src/permissions.js`: owner, editor, commenter = true; viewer = false) и в `server/ROLES.md`.
- Интерфейса комментариев в клиенте нет: в `site/js/` нет компонента комментариев, нет вызовов API комментариев в `site/js/storage/server-api.js`.
- На сервере нет таблицы, маршрутов и схемы комментариев: `server/src` и `server/migrations` комментариев проекта не содержат (есть только комментарии листа ожидания, это другое).
- Итог: комментатор сейчас получает роль без единого действия, которое эта роль разрешает. Это и есть дефект из UX-аудита.

## 2. Что закрывают открытые PR

| PR  | Ветка                                  | Содержимое                                                                                                                                                                                                                                                                                                                                                                         | Состояние                                                  |
| --- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| 557 | `cw2-canvas-comments`                  | Вся функция CW2: миграция `016-project-comments.js`, `server/src/routes-comments.js` (GET, POST, PATCH resolve, DELETE), письма-уведомления, OpenAPI, тесты сервера, `site/js/components/comments-panel.js` (панель, ветки на элементах, маркеры, кнопка «решено»), подключение в `script.js`, методы в `server-api.js`. Для `canComment = false` (читатель) панель только читает. | открыт, основа от свежего main (c6b768ca)                  |
| 604 | та же линия CW2 (старая база bbcf8de2) | Те же файлы функции плюс коммит 08261601: одно письмо на человека и проект в окне времени, письма только на подтверждённые адреса, более строгое удаление. Не содержит 557 целиком: 557 ушёл вперёд (`230584d2`, `c642c6f7`, `fd398628`), 604 отстаёт.                                                                                                                             | открыт, база устарела, пересекается с 557 по тем же файлам |
| 583 | `contest-d-share-comments`             | Стек на 557 (содержит все его коммиты) плюс необязательные тесты сборки Contest D: `tests/contest-d/share-comments.contest.cjs`, workflow, правки документации. Без коммита 08261601.                                                                                                                                                                                              | открыт, по данным GitHub конфликтует                       |

Вывод: интерфейс для комментатора появится только после слияния 557. 604 и 583 сами по себе его не дают: 604 дублирует 557 и несёт только доработку, 583 несёт только тесты.

## 3. Порядок слияния и зависимости

1. 557 первым. От него зависят остальные. Перед слиянием обновить от main.
2. Доработку 604 (коммит 08261601) перенести поверх 557: либо cherry-pick в ветку 557 и закрыть 604, либо пересобрать 604 от main после 557. Сливать 604 как есть нельзя: та же миграция и те же файлы дадут конфликт, а старая база вернёт устаревшие куски (diff к 557 показывает массовые откаты).
3. 583 последним: он стек на 557, конфликтует, после 1 и 2 нужен rebase. Тесты необязательные, на функцию не влияют.

## 4. Риски и проверки перед слиянием

- Коллизия номера миграции: на main уже есть `016-project-text-style.js`, а PR добавляют `016-project-comments.js`. Также заняты 017, 018, 019. Миграцию комментариев нужно переименовать в `020-` (или следующий свободный номер) и проверить `server/tests/migrations.test.js`.
- После слияния 557 сверить таблицу прав: `commenter` пишет и решает комментарии, `viewer` только читает, удаление чужого только у владельца и администратора (по `ROLES.md`); добавить строку про комментарии в UX-аудит как закрытую.
- Письма-уведомления без лимита на человека (до 08261601) дают риск спама: пункт 2 порядка обязателен до выкладки.
- Проверка на живом сайте после деплоя: войти комментатором по приглашению, открыть общий проект, оставить комментарий на элементе, увидеть его у владельца.

## English summary

- **On main:** the Commenter role can be granted (share dialog, server schema, `comment` permission in `permissions.js`), but there is no comments UI in the client and no comments table or routes on the server. A commenter has a role with nothing to do.
- **PR 557** (`cw2-canvas-comments`) delivers the whole feature: migration, REST routes, notification mail, OpenAPI, server tests, a comments panel with element markers, and resolve. Viewers get a read-only panel.
- **PR 604** is an older-based copy of the same lineage plus one hardening commit (`08261601`: one mail per person per window, confirmed addresses only, stricter delete). It lacks later 557 commits. **PR 583** is stacked on 557 and only adds optional Contest D tests; it conflicts now.
- **Order:** merge 557, then port the 604 hardening commit on top of it (cherry-pick, close 604), then rebase and merge 583.
- **Blocker:** main already has `016-project-text-style.js`; the comments migration is also numbered 016 and must be renumbered (next free number after 019).
