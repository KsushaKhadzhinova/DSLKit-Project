# Аудит ЛР3 (T37)

| Требование                                            | Где выполнено                         | Доказательство                                   | Статус                                                                          |
| ----------------------------------------------------- | ------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------- |
| Модель User, хеш пароля, PostgreSQL и Sequelize       | `src/models`, `migrations`            | 252 теста на PostgreSQL 16                       | исправлено (миграции не проходили на PostgreSQL)                                |
| Регистрация, вход, JWT, bcrypt                        | `src/controllers/auth.controller.js`  | `tests/auth.test.js`                             | выполнено                                                                       |
| Проверка токена, защищенные маршруты, `/profile`      | `src/middleware/auth.js`              | `tests/security.test.js`, `tests/attack.test.js` | выполнено                                                                       |
| Дополнительный механизм (роли и права)                | `src/permissions.js`, роли в БД       | `tests/users.test.js`, `tests/roles.test.js`     | выполнено                                                                       |
| Последнего администратора нельзя удалить или понизить | `users.controller.js`                 | `tests/branches.test.js`                         | исправлено (считались строки прав, а не пользователи)                           |
| Сбой журнала дает 500, действие отменяется            | `src/transaction.js`, `src/audit.js`  | `tests/journal.test.js`, проверка на PostgreSQL  | исправлено                                                                      |
| Подробные ответы и страницы ошибок                    | `src/error-info.js`                   | `tests/journal.test.js`                          | исправлено                                                                      |
| Лимиты в `limits.json`, `.env.example`, без секретов  | корень работы                         | `tests/config.test.js`                           | выполнено                                                                       |
| Покрытие 100% строк, ветвей, функций                  | порог в `npm test`                    | прогон на SQLite                                 | исправлено                                                                      |
| CORS и `?search=` для ЛР5                             | `src/middleware/cors.js`              | `tests/cors-search.test.js`                      | выполнено                                                                       |
| Контрольные вопросы 9, 10, 11 из 16                   | `report.md`                           | линтер отчета                                    | выполнено                                                                       |
| Отчет DOCX на русском                                 | `report.docx`                         | собран; `npm run test:docx` не проходит          | не выполнено: заполнение части страниц меньше 85%, три рисунка на краю страницы |
| Рисунок 12 (итоги тестов)                             | `figures/09-tests.png`                | снимок от прежнего прогона                       | не выполнено: переснять `node shots/shots.mjs`                                  |
| SQLite или PostgreSQL                                 | оба через `.env`, основной PostgreSQL | README                                           | решено: PostgreSQL                                                              |

## Только владелец

Postman (сервер `npm start`, коллекция `postman_collection.json`): 1) `POST /auth/register` (201); 2) `POST /auth/login` (200); 3) `GET /profile` с токеном (200) и без него (401); 4) `PATCH /users/:id/role` администратором (200) и пользователем (403); 5) `DELETE /users/:id` (204); 6) `POST /auth/refresh` (200). Структура таблиц `Users`, `Roles`, `RolePermissions`, `RequestLogs`, `AuditEvents` в pgAdmin или DBeaver.
