# Лабораторная работа №3. Реализация системы аутентификации и авторизации

## 1 Цель работы

Освоить механизмы аутентификации и авторизации в веб-приложениях: регистрацию и вход пользователей с токенами JWT, хеширование паролей с помощью bcrypt и защиту маршрутов промежуточным обработчиком. Работа продолжает лабораторные работы 1 и 2 для проекта DSLKit, веб-редактора диаграмм как кода, тематика которого соответствует направлению SaaS. В качестве дополнительного механизма безопасности выбрана ролевая модель RBAC.

## 2 Краткие теоретические сведения

**Аутентификация и авторизация.** Аутентификация отвечает на вопрос, кто делает запрос, авторизация на вопрос, что этому пользователю разрешено. Неверные учётные данные дают ответ 401, а нехватка прав у известного пользователя ответ 403.

**JWT.** Токен состоит из трёх частей, разделённых точками: заголовок с алгоритмом, полезная нагрузка с утверждениями и подпись. Подпись вычисляется секретным ключом сервера, поэтому изменить нагрузку незаметно нельзя, а проверить подлинность может только владелец ключа. Нагрузка не шифруется, поэтому пароли и другие секреты в неё не кладут. Срок жизни задаётся утверждением `exp`, и по его истечении токен отклоняется.

**Хеширование паролей.** Пароль хранят только в виде хеша. Алгоритм bcrypt добавляет к каждому паролю случайную соль и намеренно работает медленно, что делает подбор по украденной базе дорогим. Параметр стоимости 10 означает 2 в степени 10 итераций. Алгоритм учитывает только первые 72 байта пароля.

**Bearer-токен.** Клиент передаёт токен в заголовке `Authorization: Bearer <токен>`. Сервер проверяет подпись и срок, а затем решает, пускать ли запрос к маршруту.

## 3 Ход работы

### 3.1 Модель пользователя и миграция

Таблица `Users` создана миграцией и дополнена полями второго фактора. Роли хранятся в таблицах `Roles` и `RolePermissions`, а пользователь ссылается на роль полем `roleId`. Метод `toPublic` модели `User` возвращает пользователя без хеша, и все ответы строятся через него. Пакеты `bcrypt` и `jsonwebtoken` установлены командой `npm install`.

### 3.2 Регистрация и вход

Маршрут `POST /auth/register` приводит email к нижнему регистру, проверяет его формат и пароль, хеширует пароль вызовом `bcrypt.hash` и сохраняет пользователя. Ответ 201 содержит `id`, `email`, `role` и дату создания. Уникальность обеспечивает индекс базы: нарушение превращается в ответ 409, в том числе при одновременных запросах с одним email. Роль при регистрации всегда `user`, поле `role` из тела запроса игнорируется. Пароль должен содержать от 8 символов и не больше 72 байт, иначе bcrypt молча обрезал бы его.

Маршрут `POST /auth/login` находит пользователя, сравнивает пароль с хешем и выдаёт токен, подписанный алгоритмом HS256, со сроком жизни из переменной `JWT_EXPIRES_IN`, по умолчанию 15 минут. В нагрузку входят `id`, `email`, `role` и номер сессии. Вместе с токеном доступа выдаётся одноразовый токен обновления, а маршрут `POST /auth/refresh` меняет его на новую пару. Для неверного пароля и для неизвестного email сервер возвращает одинаковый ответ 401, а при отсутствии пользователя сравнивает пароль с запасным хешем, чтобы время ответа не выдавало существование учётной записи. Секрет `JWT_SECRET` обязателен и должен содержать не меньше 32 символов, иначе сервер не запускается. В репозитории лежит только образец `.env.example`.

Миграции и сид выполнены командами `npm run db:migrate` и `npm run db:seed`, первый администратор взят из переменных окружения, созданных при запуске. Вывод показан на рисунке 1.

![Миграции и сид](figures/01-migrate-seed.png)

Рисунок 1 – Вывод миграций и сида в консоли (вывод процессов, снятый как текст)

Сервер запущен командой `npm start`, сообщение консоли показано на рисунке 2.

![Консоль сервера](figures/02-server-start.png)

Рисунок 2 – Сообщение консоли после запуска сервера на порту 3000 (вывод процесса, снятый как текст)

Браузер не отправляет запросы `POST`, `PUT`, `PATCH` и `DELETE` из адресной строки, поэтому такие запросы отправил скрипт `shots/shots.mjs`, а настоящие запросы и ответы сервера выведены на странице. Регистрация, отказ при повторе адреса и отказ при слабом пароле показаны на рисунке 3.

![Регистрация](figures/03-register.png)

Рисунок 3 – Запросы регистрации и ответы 201, 409 и 400, записанные скриптом (не окно Postman)

Вход с верным и неверным паролем показан на рисунке 4.

![Вход](figures/04-login.png)

Рисунок 4 – Запросы входа: ответ 200 с токеном и ответ 401 при неверном пароле, записанные скриптом (не окно Postman)

### 3.3 Промежуточный обработчик и защищённые маршруты

Обработчик `authenticate` читает заголовок `Authorization`, проверяет схему `Bearer`, проверяет подпись и срок токена и принимает только алгоритм HS256, поэтому токены с алгоритмом `none` или HS512 отклоняются. Затем он читает пользователя из базы и кладёт в `req.user` значения `id`, `email` и `role`. Чтение из базы выбрано сознательно: удалённая учётная запись и изменённая роль начинают действовать сразу, а не после истечения старого токена. Цена решения один дополнительный запрос на каждый защищённый вызов.

Защищены маршрут `GET /profile`, возвращающий текущего пользователя, и все маршруты `/diagrams`. Результаты проверки без токена и с неверным токеном перечислены в таблице 1.

Таблица 1 – Ответы защищённых маршрутов при разных токенах

| Токен                                                     | Код | Сообщение             |
| --------------------------------------------------------- | --- | --------------------- |
| Нет заголовка, чужая схема, лишние слова                  | 401 | Missing Bearer token  |
| Изменена нагрузка, чужая подпись, алгоритм none или HS512 | 401 | Invalid token         |
| Срок жизни истёк                                          | 401 | Token expired         |
| Пользователь удалён                                       | 401 | User no longer exists |
| Верный токен                                              | 200 | данные запроса        |

Доступ к профилю с верным токеном, без токена и с изменённым токеном показан на рисунке 5.

![Защищённый маршрут](figures/05-profile-401.png)

Рисунок 5 – Запросы GET /profile: ответ 200 с верным токеном и ответы 401 без токена и с изменённым токеном, записанные скриптом (не окно Postman)

Адрес `http://localhost:3000/profile`, открытый в браузере без заголовка `Authorization`, даёт ответ, показанный на рисунке 6.

![Ответ 401 в браузере](figures/06-browser-401.png)

Рисунок 6 – Ответ GET /profile в окне браузера без токена: JSON с сообщением об отсутствии токена (код 401)

### 3.4 Дополнительный механизм: роли

Выбрана ролевая модель, потому что в SaaS-редакторе нужны администратор и обычный пользователь. Каждый маршрут называет требуемое право, а набор прав роли читается из базы при каждом запросе. Кроме встроенных ролей `user`, `moderator` и `admin` администратор создаёт собственные. Нехватка права даёт 403. Права перечислены в таблице 2.

Таблица 2 – Маршруты и права доступа

| Маршрут                                                | Кто может             | Ответы                     |
| ------------------------------------------------------ | --------------------- | -------------------------- |
| `POST /auth/register`, `POST /auth/login`              | все                   | 201 или 200, 400, 401, 409 |
| `GET /profile`                                         | вошедший пользователь | 200, 401                   |
| `GET /diagrams`, `GET /diagrams/:id`, `POST /diagrams` | вошедший пользователь | 200 или 201, 400, 401, 404 |
| `PUT /diagrams/:id`, `DELETE /diagrams/:id`            | владелец или admin    | 200 или 204, 403, 404      |
| `GET /users`                                           | admin                 | 200, 401, 403              |
| `PATCH /users/:id/role`                                | admin                 | 200, 400, 404              |
| `DELETE /users/:id`                                    | admin                 | 204, 400, 404              |
| `/admin/roles`, `/admin/permissions` | право role:read или role:manage | 200, 201, 204, 403, 409 |

Администратор не может изменить собственную роль или удалить себя, а последнего администратора нельзя понизить или удалить. Первый администратор создаётся сидом из переменных `ADMIN_EMAIL` и `ADMIN_PASSWORD`, поэтому пароль не хранится в репозитории. Если переменные не заданы, сид пропускается.

Создание диаграммы вошедшим пользователем, частичное изменение и отказ при пустом теле показаны на рисунке 7.

![Диаграммы владельца](figures/07-diagrams-patch.png)

Рисунок 7 – Запросы POST и PATCH с токеном владельца и ответы 201, 200 и 400, записанные скриптом (не окно Postman)

Права владельца, постороннего пользователя и администратора показаны на рисунке 8.

![Роли](figures/08-roles-403.png)

Рисунок 8 – Ответы 403 постороннему пользователю и ответ 200 администратору, записанные скриптом (не окно Postman)

### 3.5 Проверка

Работа проверена автоматическими тестами на настоящем PostgreSQL 16 в контейнере и на временной базе SQLite с настоящими миграциями и настоящими HTTP-запросами. Тесты запускают сервер на свободном порту, а bcrypt использует четыре раунда для скорости. Покрыто следующее: регистрация с нормализацией email, отсутствие хеша в ответе и проверка, что в базе лежит хеш bcrypt, а не пароль, дубликаты email в любом регистре, ошибки проверки данных, вход и содержимое токена, одинаковый ответ на неверный пароль и неизвестный email, подделанные, неподписанные, просроченные и подписанные чужим ключом токены, удаление пользователя и смена роли при старом токене, права администратора, владельца и постороннего пользователя, миграции с откатом, сид администратора, демонстрационных пользователей и диаграмм. Выполнено 252 теста приложения, и все они пройдены на PostgreSQL 16. Покрытие строк, ветвей и функций равно 100 %, порог задан в команде `npm test`.

Результат команды `npm test` с числом тестов и покрытием кода показан на рисунке 9.

![Результат тестов](figures/09-tests.png)

Рисунок 9 – Конец вывода команды npm test: число пройденных тестов и таблица покрытия (вывод процесса, снятый как текст)

### 3.6 Ограничения

Выход отзывает токены обновления сессии, и токен доступа этой сессии перестаёт приниматься. Число попыток входа ограничено значениями из файла `limits.json`. После 5 неудачных попыток пара из адреса и email блокируется на 15 минут. Счётчики хранятся в памяти процесса, поэтому для нескольких экземпляров сервера нужно общее хранилище.

Листинг файла user.js приведён в приложении А. Листинг миграции создания таблицы Users приведён в приложении Б. Листинг файла auth.js приведён в приложении В. Листинг файла auth.controller.js приведён в приложении Г. Листинг файла validate-auth.js приведён в приложении Д. Листинг файла users.routes.js приведён в приложении Е. Листинг файла diagrams.controller.js приведён в приложении Ж. Листинг файла validate.js приведён в приложении К.

### 3.7 Постраничный вывод и сортировка

Список принимает параметры `limit`, `offset`, `sort` и `order`. Параметр `limit` задаёт размер страницы от 1 до 100, `offset` задаёт смещение от 0 до 1000000, `sort` выбирает поле из белого списка, а `order` принимает значения `asc` и `desc`. Без параметров возвращается весь список по возрастанию `id`, поэтому клиенты прежних работ продолжают работать. Ответ остаётся массивом, а полный размер выборки приходит в заголовке `X-Total-Count`. Числа читаются как строки не длиннее девяти цифр, поэтому значения `-1`, `1e9`, `0x10` и огромные числа получают ответ 400 со списком ошибок по полям. Имя поля сортировки проверяется по белому списку и не попадает в запрос к базе без проверки. Равные значения упорядочены по `id`, поэтому страницы не пересекаются. Разбор параметров вынесен в отдельный модуль, он приведён в приложении И. Параметр `notation` оставляет записи одной нотации, а параметр `q` ищет часть названия без учёта регистра функцией `instr` в SQLite или `strpos` в PostgreSQL. Недопустимое значение даёт ответ 400. Число неудачных входов до блокировки, срок блокировки и пределы запросов на вход и регистрацию лежат в файле `limits.json`, а не в коде.

Запрос `GET /diagrams?limit=2&offset=0&sort=title&order=desc` с токеном возвращает страницу из двух записей, как на рисунке 10.

![Страница списка](figures/10-paging.png)

Рисунок 10 – Запрос списка с параметрами limit, offset, sort и order, записанные скриптом (не окно Postman)

### 3.8 Метод PATCH

Маршрут `PATCH /diagrams/:id` меняет только присланные поля. Проверка вынесена в `validatePartial`, она приведена в приложении К. Каждое присланное поле проходит то же правило, что в `POST` и `PUT`, тело без единого известного поля даёт 400, а поле владельца прислать нельзя. Права такие же, как у `PUT`: менять диаграмму может владелец или администратор, остальные получают 403. Метод `PUT` заменяет запись целиком и требует все обязательные поля, а `PATCH` оставляет пропущенные поля как есть. Поэтому `PUT` идемпотентен, а `PATCH` по определению не обязан быть таким.

### 3.9 Как вызвать ответ 500 настоящим сбоем

Ответ 500 вызывается сбоем базы, а не кнопкой. Для SQLite нужно запустить сервер командой `npm start`, затем во втором окне выполнить `npx sequelize-cli db:migrate:undo:all`. Таблицы исчезают под работающим сервером, и первый же запрос не может записать строку в журнал `RequestLogs`. Клиент получает 500 с телом `{ "error": "Internal server error" }`, а подробности остаются только в консоли сервера. Для PostgreSQL достаточно остановить службу базы или контейнер: запросы дают 500, а `GET /health` отвечает 503. Работу восстанавливают команды `npm run db:migrate` и `npm run db:seed`. В автоматическом тесте тот же сбой воспроизведён удалением таблицы `Diagrams` при работающем сервере.

Миграции откатаны командой `npx sequelize-cli db:migrate:undo:all` под работающим сервером, и первый же запрос `http://localhost:3000/diagrams` получает ответ 500, как на рисунке 11.

![Ответ 500](figures/11-real-500.png)

Рисунок 11 – Ответ GET /diagrams после настоящего сбоя базы: JSON с общим сообщением без подробностей (код 500)

Подробности сбоя остаются только в консоли сервера и показаны на рисунке 12.

![Консоль сервера](figures/12-server-console.png)

Рисунок 12 – Консоль сервера после сбоя: ошибка отсутствия таблицы RequestLogs (вывод процесса, снятый как текст)

### 3.10 Журнал и страницы ошибок

Журнал запросов хранится в таблице `RequestLogs`, а события безопасности в таблице `AuditEvents`. Запись журнала обязательна. Событие пишется в одной транзакции с действием, поэтому при отказе записи сервер отвечает 500, а регистрация, вход или смена роли не выполняются. Для проверки таблицу событий переименовывают командой `ALTER TABLE "AuditEvents" RENAME TO ae_off`, после чего регистрация получает 500, и новый пользователь в базе не появляется.

Ответ об ошибке содержит поля `error`, `code`, `message` и `requestId`. Браузеру вместо JSON отдаётся оформленная страница с названием ошибки, причиной, советом и номером запроса. Стек, пути файлов и текст SQL остаются только в консоли сервера.

### 3.11 Ответы на контрольные вопросы

9. Как ограничить количество одновременно действующих сессий для одного пользователя?

   JWT без состояния сервер не запоминает, поэтому нужна таблица сессий. В работе при входе создаётся семейство токенов обновления, а его номер кладётся в токен доступа. Число действующих сессий пользователя ограничено значением из файла `limits.json`, и при превышении закрывается самая старая. Проверка токена убеждается, что сессия не отозвана. Другой подход заключается в счётчике `tokenVersion` у пользователя, увеличение которого отзывает все токены сразу.

10. Как защититься от атак по подбору пароля (brute force) на уровне API?

    Защита идёт слоями. Ограничитель частоты пропускает не более 20 запросов входа с одного адреса за 15 минут и не более 10 регистраций в час, и при превышении отвечает 429 с заголовком `Retry-After`. После 5 неудачных попыток для одного email вход блокируется на заданный срок, настройка `loginLockMs`. Ответ на неверный пароль и на неизвестный email одинаков, поэтому нельзя узнать, какие адреса зарегистрированы. Пароли хранятся как хеши bcrypt, которые медленно вычисляются, а требования к длине пароля сужают пространство перебора. Счётчики лежат в памяти процесса, при нескольких экземплярах сервера их переносят в общее хранилище, например Redis. Дополнительно применяют капчу и двухфакторный вход.

11. Что произойдёт, если скомпрометирован секретный ключ JWT?

    Тот, кто знает ключ, подпишет токен с любым пользователем и любой ролью, в том числе администратора, и сервер примет его как настоящий. Токены нельзя отличить по подписи, поэтому единственное средство это смена ключа: все выданные токены сразу перестают проходить проверку, и пользователи входят заново. В работе ключ берётся из переменной окружения, не хранится в репозитории, а слишком короткий ключ отклоняется при запуске. Ущерб ограничивает короткий срок жизни токена доступа, всего 15 минут. Дополнительную защиту дают ключи с идентификатором `kid` для плавной смены и алгоритм RS256, где подписывает закрытый ключ, а проверяет открытый, поэтому служба, которая только проверяет, подделать токен не может.

### 3.12 Архитектура и компромиссы

К слоям второй лабораторной добавлен слой безопасности: проверка токена, проверка роли и ограничители частоты стоят отдельными промежуточными обработчиками перед контроллерами. Контроллеры не знают, как проверяется токен, они получают готового пользователя в `req.user`. Это следует правилу зависимостей из «Чистой архитектуры» Мартина: детали, например библиотека JWT, лежат во внешнем слое, а бизнес-правило «менять запись может владелец или администратор» записано одной функцией `mayChange` и проверяется простым тестом.

Главный компромисс связан с состоянием. Токен JWT не хранится на сервере, это упрощает масштабирование, но токен нельзя отозвать до истечения срока. Поэтому срок выбран коротким, а роль берётся из базы при каждом запросе, и удалённый пользователь теряет доступ сразу. Счётчики попыток входа лежат в памяти процесса. Это быстро и просто, но при нескольких экземплярах сервера счётчики не общие. Решение зафиксировано в отчёте, а для боевой системы счётчики переносят в общее хранилище. По Фаулеру («Шаблоны корпоративных приложений») это обычная цена выбора между простотой и распределённым состоянием.

Источники: Мартин Р. Чистая архитектура. Искусство разработки программного обеспечения. СПб.: Питер, 2018. Фаулер М. Шаблоны корпоративных приложений. М.: Вильямс, 2016. Фаулер М. Рефакторинг. Улучшение существующего кода. 2-е изд. СПб.: Питер, 2019.

### 3.13 База данных

Основной базой выбран PostgreSQL. Локальный сервер поднимается командой `docker compose up -d db`, строка подключения лежит в переменной `DATABASE_URL` файла `.env`. Файл SQLite служит только быстрым режимом автоматических тестов. Миграции, сид и сервер проверены на настоящем PostgreSQL 16 в контейнере: регистрация, вход, создание диаграммы, фильтр по нотации и поиск по названию работают так же, как на SQLite, а чужому пользователю список пользователей отвечает 403.

## Заключение

В проект DSLKit добавлены пользователи с паролями в виде хешей bcrypt, регистрация, вход с токеном JWT, промежуточный обработчик проверки токена и защищённые маршруты, включая профиль текущего пользователя. Дополнительный механизм ролевой модели разделяет права администратора, владельца диаграммы и постороннего пользователя. Тесты подтверждают как успешные сценарии, так и отказы на подделанных, просроченных и чужих токенах. К методам добавлен частичный `PATCH` с теми же правами, что у `PUT`. Миграции, тесты и запуск с нуля проверены на PostgreSQL 16. Запросы подтверждены снимками браузера и записью обмена, снятой скриптом.

## Приложение А (обязательное) Листинг файла user.js

```js
const { DataTypes } = require('sequelize');

const defineUser = (sequelize) => {
  const User = sequelize.define('User', {
    // Lowercased on the way in, the database also checks it, so one address is one account.
    email: {
      type: DataTypes.STRING(254),
      allowNull: false,
      unique: true,
      set(value) {
        this.setDataValue('email', typeof value === 'string' ? value.trim().toLowerCase() : value);
      },
    },
    passwordHash: { type: DataTypes.STRING(100), allowNull: false },
    // Encrypted with AES-256-GCM (see crypto-box.js); never leaves the server.
    twoFactorSecret: { type: DataTypes.STRING(255), allowNull: true },
    twoFactorEnabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    twoFactorLastStep: { type: DataTypes.INTEGER, allowNull: true },
    passwordChangedAt: { type: DataTypes.DATE, allowNull: true },
    // The role lives in the Roles table. roleId is the foreign key; role is the name, read from the loaded Role. Setting it by name
    // (User.create({ role: 'admin' }), User.update({ role }, ...)) is resolved to roleId by the hooks in roles.js.
    roleId: { type: DataTypes.INTEGER, allowNull: false },
    role: {
      type: DataTypes.VIRTUAL,
      get() {
        return this.Role ? this.Role.name : this.getDataValue('role');
      },
      set(value) {
        this.setDataValue('role', value);
      },
    },
  });

  // The permissions of the role, from the rows loaded with the user (see the default scope in roles.js).
  User.prototype.permissionList = function permissionList() {
    return (this.Role?.RolePermissions ?? []).map((row) => row.permission);
  };
  // The hash must never leave the server, so the public view is built in one place.
  User.prototype.toPublic = function toPublic() {
    return { id: this.id, email: this.email, role: this.role, createdAt: this.createdAt };
  };
  // Whatever serializes a User by accident (res.json(user), logs, JSON.stringify) still cannot show the hash.
  User.prototype.toJSON = function toJSON() {
    return this.toPublic();
  };
  return User;
};

module.exports = { defineUser };
```

## Приложение Б (обязательное) Листинг миграции создания таблицы Users

```js
// A migration is a snapshot, so the allowed values are copied here instead of imported.
const ROLES = ['user', 'admin'];

module.exports = {
  async up(queryInterface, Sequelize) {
    const { fn, col, where, Op } = Sequelize;
    await queryInterface.createTable('Users', {
      id: { allowNull: false, autoIncrement: true, primaryKey: true, type: Sequelize.INTEGER },
      email: { allowNull: false, unique: true, type: Sequelize.STRING(254) },
      // A bcrypt hash is 60 characters; 100 leaves room for a stronger variant.
      passwordHash: { allowNull: false, type: Sequelize.STRING(100) },
      role: { allowNull: false, type: Sequelize.STRING(10), defaultValue: 'user' },
      createdAt: { allowNull: false, type: Sequelize.DATE },
      updatedAt: { allowNull: false, type: Sequelize.DATE },
    });
    await queryInterface.addConstraint('Users', {
      type: 'check',
      fields: ['role'],
      name: 'users_role_check',
      where: { role: { [Op.in]: ROLES } },
    });
    // Emails are stored lowercased, so the unique index cannot be dodged with another letter case.
    await queryInterface.addConstraint('Users', {
      type: 'check',
      fields: ['email'],
      name: 'users_email_lowercase_check',
      where: where(fn('lower', col('email')), col('email')),
    });
    // SQLite does not enforce VARCHAR length, so the length and the empty value are checked explicitly.
    await queryInterface.addConstraint('Users', {
      type: 'check',
      fields: ['email'],
      name: 'users_email_length',
      where: where(fn('length', col('email')), { [Op.between]: [3, 254] }),
    });
    await queryInterface.addConstraint('Users', {
      type: 'check',
      fields: ['passwordHash'],
      name: 'users_password_hash_not_empty',
      where: where(fn('length', col('passwordHash')), { [Op.gt]: 0 }),
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('Users');
  },
};
```

## Приложение В (обязательное) Листинг файла auth.js

```js
const { unauthorized } = require('../errors');

const bearerToken = (req) => {
  const [scheme, token, ...rest] = (req.get('Authorization') || '').split(' ');
  return scheme === 'Bearer' && token && rest.length === 0 ? token : undefined;
};

// Verifies the Bearer token (HS256 only, issuer and audience checked, 5 seconds of clock tolerance), then loads the user so a
// deleted account or a changed role takes effect at once. A token issued at login carries the id of its session (sid); once that
// session is revoked (logout, password change, reuse of a refresh token) the access token stops working before it expires.
// req.user holds { id, email, role, permissions, sessionId } taken from the database, not from the token.
const createAuthenticate =
  ({ User }, tokens) =>
  async (req, _res, next) => {
    const token = bearerToken(req);
    if (!token) return next(unauthorized('Missing Bearer token'));
    let payload;
    try {
      payload = tokens.verifyAccess(token);
    } catch (error) {
      return next(unauthorized(error.name === 'TokenExpiredError' ? 'Token expired' : 'Invalid token'));
    }
    // A signed token without a usable integer id cannot name a user; it is refused like any other bad token.
    if (!Number.isSafeInteger(payload.id)) return next(unauthorized('Invalid token'));
    if (payload.sid !== undefined && typeof payload.sid !== 'string') return next(unauthorized('Invalid token'));
    const user = await User.findByPk(payload.id);
    if (!user) return next(unauthorized('User no longer exists'));
    if (payload.sid && !(await tokens.isActive(user.id, payload.sid))) return next(unauthorized('Session was ended'));
    req.user = { id: user.id, email: user.email, role: user.role, permissions: user.permissionList(), sessionId: payload.sid };
    return next();
  };

module.exports = { createAuthenticate };
```

## Приложение Г (обязательное) Листинг файла auth.controller.js

```js
const { randomBytes } = require('node:crypto');
const bcrypt = require('bcrypt');
const { Op } = require('sequelize');
const { unauthorized, conflict, tooManyRequests, badRequest, notFound } = require('../errors');
const { sha256 } = require('../security/crypto-box');
const { passwordProblem } = require('../security/password-policy');
const LIMITS = require('../../limits.json');

const MINUTE = 60 * 1000;
const ctxOf = (req) => ({ ip: req.ip, userAgent: req.get('User-Agent'), label: typeof req.body?.deviceName === 'string' ? req.body.deviceName.slice(0, 80) : undefined });

// Keys of the failure counter: the login uses address and email; the other checks use the account id, so an administrator can lift them all.
const loginKey = (req, email) => `${req.ip}|${email}`;
const accountKey = (kind, req, user) => `${kind}|${req.ip}|u:${user.id}`;

const createAuthController = (models, config, loginGuard, { tokens, secondFactor, audit, mailer, atomic }) => {
  const { User, PasswordReset } = models;
  const { bcryptRounds } = config;
  // Compared when the email is unknown, so a missing account costs the same time as a wrong password.
  const dummyHash = bcrypt.hashSync('not-a-real-password', bcryptRounds);

  const sessionAnswer = (session) => ({
    token: session.accessToken,
    accessToken: session.accessToken,
    tokenType: 'Bearer',
    expiresIn: config.jwtExpiresIn,
    refreshToken: session.refreshToken,
    refreshExpiresAt: session.refreshExpiresAt,
    sessionId: session.sessionId,
  });

  // Called inside a transaction: without the journal row there is no session.
  const openSession = async (user, req, how) => {
    const session = await tokens.startSession(user, ctxOf(req));
    await audit.record('login_success', { userId: user.id, actorId: user.id, ip: req.ip, detail: how });
    return session;
  };

  // Checks the current password with the same failure counter as the login, so a stolen access token cannot be used to guess it.
  const confirmPassword = async (req, user, password) => {
    const key = accountKey('pw', req, user);
    const wait = loginGuard.retryAfter(key);
    if (wait > 0) throw tooManyRequests('Too many wrong passwords, try again later', wait);
    if (!(await bcrypt.compare(password, user.passwordHash))) {
      if (loginGuard.fail(key)) await audit.record('account_locked', { userId: user.id, ip: req.ip, detail: 'password confirmation' });
      throw unauthorized('Invalid password');
    }
    loginGuard.succeed(key);
  };

  return {
    register: async (req, res, next) => {
      const { email, password } = req.credentials;
      const passwordHash = await bcrypt.hash(password, bcryptRounds);
      try {
        const user = await atomic(async () => {
          const created = await User.create({ email, passwordHash, passwordChangedAt: new Date() });
          await audit.record('register', { userId: created.id, actorId: created.id, ip: req.ip });
          return created;
        });
        res.status(201).location('/profile').json(user.toPublic());
      } catch (error) {
        if (error.name !== 'SequelizeUniqueConstraintError') throw error;
        next(conflict('A user with this email already exists'));
      }
    },

    login: async (req, res, next) => {
      const { email, password } = req.credentials;
      // A locked email is refused before the password is looked at, so guessing cannot continue and the answer does not depend on the account.
      // The counter is kept per address and email: someone elsewhere cannot lock the account of the real owner.
      const guardKey = loginKey(req, email);
      const wait = loginGuard.retryAfter(guardKey);
      if (wait > 0) return next(tooManyRequests('Too many failed logins, try again later', wait));
      const user = await User.findOne({ where: { email } });
      const matches = await bcrypt.compare(password, user ? user.passwordHash : dummyHash);
      if (!user || !matches) {
        const locked = loginGuard.fail(guardKey);
        await audit.record(locked ? 'account_locked' : 'login_failed', { userId: user?.id, ip: req.ip, detail: user ? '' : 'unknown email' });
        return next(unauthorized('Invalid email or password'));
      }
      loginGuard.succeed(guardKey);
      if (user.twoFactorEnabled) {
        await audit.record('login_2fa_challenge', { userId: user.id, ip: req.ip });
        return res.json({ twoFactorRequired: true, challengeToken: secondFactor.signChallenge(user), expiresIn: `${LIMITS.twoFactorChallengeMinutes}m` });
      }
      return res.json(sessionAnswer(await atomic(() => openSession(user, req, 'password'))));
    },

    // Second step of a login with two-factor authentication: the challenge from the login plus a TOTP or a recovery code.
    verifyTwoFactor: async (req, res, next) => {
      const user = await User.findByPk(secondFactor.verifyChallenge(req.challengeToken));
      if (!user || !user.twoFactorEnabled) return next(unauthorized('Invalid or expired challenge'));
      const key = accountKey('2fa', req, user);
      const wait = loginGuard.retryAfter(key);
      if (wait > 0) return next(tooManyRequests('Too many wrong codes, try again later', wait));
      // The code is used up only together with the new session and its journal row.
      const session = await atomic(async () => {
        const kind = await secondFactor.check(user, req.code);
        return kind && openSession(user, req, kind === 'recovery' ? '2fa recovery code' : '2fa');
      });
      if (!session) {
        const locked = loginGuard.fail(key);
        await audit.record(locked ? 'account_locked' : '2fa_failed', { userId: user.id, ip: req.ip, detail: 'login' });
        return next(unauthorized('Invalid code'));
      }
      loginGuard.succeed(key);
      return res.json(sessionAnswer(session));
    },

    refresh: async (req, res, next) => {
      const result = await atomic(async () => {
        const rotated = await tokens.rotate(req.refreshToken, ctxOf(req));
        if (!rotated.reused) await audit.record('token_refreshed', { userId: rotated.user.id, ip: req.ip });
        return rotated;
      });
      // The revocation of a copied token stays even if the journal fails afterwards: undoing it would help the thief.
      if (result.reused) {
        await audit.record('refresh_reuse', { userId: result.userId, ip: req.ip, detail: 'session family revoked' });
        return next(unauthorized('Invalid refresh token'));
      }
      return res.json(sessionAnswer(result));
    },

    // Always 204: the answer does not tell whether the token existed.
    logout: async (req, res) => {
      const row = await tokens.familyOf(req.refreshToken);
      if (row) {
        await atomic(async () => {
          await tokens.revokeFamily(row.familyId);
          await audit.record('logout', { userId: row.userId, ip: req.ip });
        });
      }
      res.status(204).end();
    },

    logoutAll: async (req, res) => {
      await atomic(async () => {
        const count = await tokens.revokeAll(req.user.id);
        await audit.record('logout_all', { userId: req.user.id, actorId: req.user.id, ip: req.ip, detail: `${count} tokens` });
      });
      res.status(204).end();
    },

    sessions: async (req, res) => res.json(await tokens.listSessions(req.user.id, req.user.sessionId)),

    // The id belongs to the caller or the session does not exist: another user's session id gets the same 404.
    revokeSession: async (req, res, next) => {
      const count = await atomic(async () => {
        const revoked = await tokens.revokeFamily(req.params.id, req.user.id);
        if (revoked > 0) await audit.record('session_revoked', { userId: req.user.id, actorId: req.user.id, ip: req.ip });
        return revoked;
      });
      if (count === 0) return next(notFound('Session not found'));
      return res.status(204).end();
    },

    changePassword: async (req, res) => {
      const user = await User.findByPk(req.user.id);
      await confirmPassword(req, user, req.body.currentPassword);
      const passwordHash = await bcrypt.hash(req.body.newPassword, bcryptRounds);
      await atomic(async () => {
        await user.update({ passwordHash, passwordChangedAt: new Date() });
        // Every other device has to log in again with the new password; the session that made the change stays.
        const count = await tokens.revokeAll(user.id, req.user.sessionId);
        await audit.record('password_changed', { userId: user.id, actorId: user.id, ip: req.ip, detail: `${count} other tokens revoked` });
      });
      return res.status(204).end();
    },

    // The answer is the same for a known and an unknown address, and the same work is done, so neither the text nor the time shows which exist.
    requestPasswordReset: async (req, res) => {
      const user = await User.findOne({ where: { email: req.resetEmail } });
      const plain = randomBytes(32).toString('base64url');
      const tokenHash = sha256(plain);
      // An unknown address runs a query of the same shape, so the time is alike.
      const recent = user ? await PasswordReset.count({ where: { userId: user.id, usedAt: null, createdAt: { [Op.gt]: new Date(Date.now() - MINUTE) } } }) : await PasswordReset.count({ where: { id: 0 } });
      if (user && recent === 0) {
        await atomic(async () => {
          await PasswordReset.create({ userId: user.id, tokenHash, expiresAt: new Date(Date.now() + LIMITS.resetTokenMinutes * MINUTE) });
          await audit.record('password_reset_requested', { userId: user.id, ip: req.ip });
        });
        // Not awaited: a slow mail server must not make a known address slower than an unknown one.
        Promise.resolve(
          mailer({
            to: user.email,
            subject: 'DSLKit password reset',
            text: `Reset token (valid ${LIMITS.resetTokenMinutes} minutes, use it once): ${plain}\nSend it with the new password to POST /auth/password-reset/confirm.`,
          }),
        ).catch((error) => console.error('Cannot send the reset mail:', error.message));
      } else {
        await audit.record('password_reset_requested', { ip: req.ip, detail: user ? 'throttled' : 'unknown email' });
      }
      res.status(202).json({ message: 'If this address has an account, a reset message was sent.' });
    },

    confirmPasswordReset: async (req, res, next) => {
      const row = await PasswordReset.findOne({ where: { tokenHash: sha256(req.resetToken), usedAt: null, expiresAt: { [Op.gt]: new Date() } } });
      if (!row) return next(badRequest('Invalid or expired reset token'));
      const user = await User.findByPk(row.userId);
      const problem = passwordProblem(req.newPassword, { email: user.email });
      if (problem) return next(badRequest('Invalid password', [{ field: 'newPassword', message: problem }]));
      const passwordHash = await bcrypt.hash(req.newPassword, bcryptRounds);
      const done = await atomic(async () => {
        // The token is claimed first with one conditional update, so it works once even for two parallel requests.
        const [claimed] = await PasswordReset.update({ usedAt: new Date() }, { where: { id: row.id, usedAt: null } });
        if (claimed === 0) return false;
        await PasswordReset.update({ usedAt: new Date() }, { where: { userId: user.id, usedAt: null } });
        await user.update({ passwordHash, passwordChangedAt: new Date() });
        await tokens.revokeAll(user.id);
        await audit.record('password_reset_done', { userId: user.id, ip: req.ip });
        return true;
      });
      if (!done) return next(badRequest('Invalid or expired reset token'));
      loginGuard.clearWhere((name) => name.endsWith(`|${user.email}`));
      return res.status(204).end();
    },

  };
};

module.exports = { createAuthController };
```

## Приложение Д (обязательное) Листинг файла validate-auth.js

```js
const { badRequest, unauthorized } = require('../errors');
const { PERMISSIONS } = require('../permissions');
const { passwordProblem } = require('../security/password-policy');
const LIMITS = require('../../limits.json');

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// bcrypt ignores everything after the 72nd byte, so longer passwords would silently weaken (the policy refuses them).
const MAX_PASSWORD_BYTES = LIMITS.passwordMaxBytes;

const objectBody = (body) => body !== null && typeof body === 'object' && !Array.isArray(body);
const normalizeEmail = (email) => (typeof email === 'string' ? email.trim().toLowerCase() : email);

// Control characters (NUL, tab, escape) are not part of an address; NUL also breaks the SQL text of a query.
const CONTROL = /[\u0000-\u001F\u007F]/;

const validEmail = (email) => typeof email === 'string' && email.length <= LIMITS.email && EMAIL.test(email) && !CONTROL.test(email);

const reject = (next, details) => next(badRequest('Invalid credentials data', details));

const validateRegistration = (req, _res, next) => {
  if (!objectBody(req.body)) return next(badRequest('Request body must be a JSON object'));
  const email = normalizeEmail(req.body.email);
  const details = [];
  if (!validEmail(email)) details.push({ field: 'email', message: 'must be a valid email address' });
  const problem = passwordProblem(req.body.password, { email });
  if (problem) details.push({ field: 'password', message: problem });
  if (details.length > 0) return reject(next, details);
  req.credentials = { email, password: req.body.password };
  return next();
};

// Login only needs the two values to exist; the rules above would leak which part of a wrong password is fine.
const validateLogin = (req, _res, next) => {
  if (!objectBody(req.body)) return next(badRequest('Request body must be a JSON object'));
  const { email, password } = req.body;
  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password.trim()) {
    return reject(next, [{ field: 'email, password', message: 'both are required strings' }]);
  }
  // A value longer than any stored one cannot match an account, so it gets the usual answer without hashing it.
  if (email.length > LIMITS.email || CONTROL.test(email) || Buffer.byteLength(password) > MAX_PASSWORD_BYTES) {
    return next(unauthorized('Invalid email or password'));
  }
  req.credentials = { email: normalizeEmail(email), password };
  return next();
};

const ROLE_NAME = /^[a-z][a-z0-9_-]{0,29}$/;

const validateRole = (req, _res, next) => {
  const role = objectBody(req.body) ? req.body.role : undefined;
  // Only the form is checked here; the controller looks the name up in the Roles table.
  if (typeof role !== 'string' || !ROLE_NAME.test(role)) return next(badRequest('Invalid role data', [{ field: 'role', message: 'must be the name of an existing role' }]));
  req.newRole = role;
  return next();
};

const text = (value, max) => typeof value === 'string' && value.trim() !== '' && value.length <= max;
const bad = (next, field, message) => next(badRequest('Invalid data', [{ field, message }]));

const validateRefreshToken = (req, _res, next) => {
  const refreshToken = objectBody(req.body) ? req.body.refreshToken : undefined;
  if (!text(refreshToken, 200)) return bad(next, 'refreshToken', 'must be a non-empty string');
  req.refreshToken = refreshToken;
  return next();
};

const validateChangePassword = (req, _res, next) => {
  if (!objectBody(req.body)) return next(badRequest('Request body must be a JSON object'));
  const { currentPassword, newPassword } = req.body;
  if (!text(currentPassword, 1000)) return bad(next, 'currentPassword', 'must be a non-empty string');
  const problem = passwordProblem(newPassword, { email: req.user.email });
  if (problem) return bad(next, 'newPassword', problem);
  if (newPassword === currentPassword) return bad(next, 'newPassword', 'must differ from the current password');
  return next();
};

const validateResetRequest = (req, _res, next) => {
  const email = objectBody(req.body) ? normalizeEmail(req.body.email) : undefined;
  // A value that cannot be an address still gets the neutral answer, not a hint, so only the form is checked.
  if (!validEmail(email)) return bad(next, 'email', 'must be a valid email address');
  req.resetEmail = email;
  return next();
};

const validateResetConfirm = (req, _res, next) => {
  if (!objectBody(req.body)) return next(badRequest('Request body must be a JSON object'));
  const { token } = req.body;
  if (!text(token, 200)) return bad(next, 'token', 'must be a non-empty string');
  req.resetToken = token;
  req.newPassword = req.body.newPassword;
  return next();
};

// A TOTP code is six digits, a recovery code is letters, digits and a dash; both are short.
const validateCode = (req, _res, next) => {
  const code = objectBody(req.body) ? req.body.code : undefined;
  if (!text(code, 32)) return bad(next, 'code', 'must be a non-empty string');
  req.code = code.trim();
  return next();
};

const validatePasswordField = (req, _res, next) => {
  const password = objectBody(req.body) ? req.body.password : undefined;
  if (!text(password, 1000)) return bad(next, 'password', 'must be a non-empty string');
  req.password = password;
  return next();
};

const validateChallenge = (req, _res, next) => {
  const challengeToken = objectBody(req.body) ? req.body.challengeToken : undefined;
  if (!text(challengeToken, 2000)) return bad(next, 'challengeToken', 'must be a non-empty string');
  req.challengeToken = challengeToken;
  return validateCode(req, _res, next);
};

// A custom role: a name, a short description and a list of known permissions without repeats.
const validateNewRole = (req, _res, next) => {
  if (!objectBody(req.body)) return next(badRequest('Request body must be a JSON object'));
  const { name, description = '', permissions } = req.body;
  const details = [];
  if (typeof name !== 'string' || !ROLE_NAME.test(name)) details.push({ field: 'name', message: 'must be 1 to 30 characters: a lower case letter, then letters, digits, - or _' });
  if (typeof description !== 'string' || description.length > 200 || CONTROL.test(description)) details.push({ field: 'description', message: 'must be text of at most 200 characters' });
  if (!Array.isArray(permissions) || permissions.length > Object.keys(PERMISSIONS).length) details.push({ field: 'permissions', message: 'must be a list of permission names' });
  else {
    const unknown = permissions.filter((permission) => typeof permission !== 'string' || !(permission in PERMISSIONS));
    if (unknown.length > 0) details.push({ field: 'permissions', message: 'unknown permission in the list' });
    else if (new Set(permissions).size !== permissions.length) details.push({ field: 'permissions', message: 'must not repeat a permission' });
  }
  if (details.length > 0) return next(badRequest('Invalid role data', details));
  req.newRoleData = { name, description, permissions };
  return next();
};

module.exports = { validateNewRole, validateRegistration, validateLogin, validateRole, validateRefreshToken, validateChangePassword, validateResetRequest, validateResetConfirm, validateCode, validatePasswordField, validateChallenge };
```

## Приложение Е (обязательное) Листинг файла users.routes.js

```js
const { Router } = require('express');
const { requirePermission } = require('../permissions');
const { parseId } = require('../middleware/validate');
const { validateRole, validateNewRole } = require('../middleware/validate-auth');
const { allowMethods } = require('../middleware/http');

// Every route here needs a valid token; the /users routes also need the admin role.
// The 405 and OPTIONS answers come without a token, because they say nothing about the data.
const createUsersRouter = (controller, authenticate, roles) => {
  const router = Router();
  // Each route names the permission it needs (see permissions.js); no role name appears here.
  const guard = (permission) => [authenticate, requirePermission(permission)];
  router
    .route('/profile')
    .get(authenticate, controller.profile)
    .all(allowMethods(['GET']));
  router
    .route('/users')
    .get(...guard('user:list'), controller.list)
    .all(allowMethods(['GET']));
  router
    .route('/users/:id/role')
    .patch(...guard('user:role'), parseId('userId', 'User'), validateRole, controller.setRole)
    .all(allowMethods(['PATCH']));
  router
    .route('/users/:id')
    .delete(...guard('user:delete'), parseId('userId', 'User'), controller.remove)
    .all(allowMethods(['DELETE']));
  router
    .route('/users/:id/unlock')
    .post(...guard('user:unlock'), parseId('userId', 'User'), controller.unlock)
    .all(allowMethods(['POST']));
  router
    .route('/admin/audit')
    .get(...guard('audit:read'), controller.audit)
    .all(allowMethods(['GET']));
  router
    .route('/admin/roles')
    .get(...guard('role:read'), roles.list)
    .post(...guard('role:manage'), validateNewRole, roles.create)
    .all(allowMethods(['GET', 'POST']));
  router
    .route('/admin/roles/:id')
    .delete(...guard('role:manage'), parseId('roleId', 'Role'), roles.remove)
    .all(allowMethods(['DELETE']));
  router
    .route('/admin/permissions')
    .get(...guard('role:read'), roles.permissions)
    .all(allowMethods(['GET']));
  return router;
};

module.exports = { createUsersRouter };
```

## Приложение Ж (обязательное) Листинг файла diagrams.controller.js

```js
const { notFound, forbidden, badRequest } = require('../errors');
const { mayModifyDiagram } = require('../permissions');
const { Op, fn, col, where } = require('sequelize');
const { parseListQuery } = require('../middleware/list-query');
const { NOTATIONS, LIMITS } = require('../models/diagram.constants');

const missing = (id) => notFound(`Diagram ${id} not found`);

const SORTABLE = ['id', 'title', 'notation', 'priority', 'ownerId', 'createdAt'];

// A part of the title is searched with instr (SQLite) or strpos (PostgreSQL) on the lowercased title, not with LIKE,
// so the characters % and _ in the search text are plain characters and need no escaping.
const filterFor = (dialect, { notation, q }) => {
  const conditions = [];
  if (notation !== undefined) conditions.push({ notation });
  if (q !== undefined) conditions.push(where(fn(dialect === 'sqlite' ? 'instr' : 'strpos', fn('lower', col('title')), q), { [Op.gt]: 0 }));
  return conditions.length > 0 ? { [Op.and]: conditions } : {};
};

// Only the owner or an admin may change or delete a diagram.
const mayChange = mayModifyDiagram;

// Express 5 forwards a rejected promise to the error handler, so no try/catch is needed here.
const createDiagramsController = ({ Diagram }) => ({
  // ?limit=&offset=&sort=&order= (see list-query.js) page and sort the result, the answer stays an array and X-Total-Count holds the full size.
  list: async (req, res, next) => {
    // The client of lab 5 sends the search text as ?search=. It means the same as ?q=, but a blank text keeps every diagram.
    const { search, ...rest } = req.query;
    if (search !== undefined && (typeof search !== 'string' || search.trim().length > LIMITS.title)) {
      return next(badRequest(`search must be a string of at most ${LIMITS.title} characters`));
    }
    const term = (search ?? '').trim();
    const query = term && rest.q === undefined ? { ...rest, q: term } : rest;
    const { limit, offset, sort, order, notation, q } = parseListQuery(query, SORTABLE, { notations: NOTATIONS, maxQuery: LIMITS.title });
    const { count, rows } = await Diagram.findAndCountAll({
      where: filterFor(Diagram.sequelize.getDialect(), { notation, q }),
      order: [
        [sort, order.toUpperCase()],
        ['id', 'ASC'],
      ],
      limit,
      offset,
    });
    res.set('X-Total-Count', String(count));
    return res.json(rows);
  },

  get: async (req, res, next) => {
    const diagram = await Diagram.findByPk(req.diagramId);
    return diagram ? res.json(diagram) : next(missing(req.diagramId));
  },

  create: async (req, res) => {
    const diagram = await Diagram.create({ ...req.diagramFields, ownerId: req.user.id });
    res.status(201).location(`/diagrams/${diagram.id}`).json(diagram);
  },

  replace: async (req, res, next) => {
    const diagram = await Diagram.findByPk(req.diagramId);
    if (!diagram) return next(missing(req.diagramId));
    if (!mayChange(req.user, diagram)) return next(forbidden('Only the owner or an admin can change this diagram'));
    return res.json(await diagram.update(req.diagramFields));
  },

  // PATCH: only the sent fields change, the same owner-or-admin rule as PUT applies.
  update: async (req, res, next) => {
    const diagram = await Diagram.findByPk(req.diagramId);
    if (!diagram) return next(missing(req.diagramId));
    if (!mayChange(req.user, diagram)) return next(forbidden('Only the owner or an admin can change this diagram'));
    return res.json(await diagram.update(req.diagramFields));
  },

  remove: async (req, res, next) => {
    const diagram = await Diagram.findByPk(req.diagramId);
    if (!diagram) return next(missing(req.diagramId));
    if (!mayChange(req.user, diagram)) return next(forbidden('Only the owner or an admin can delete this diagram'));
    await diagram.destroy();
    return res.status(204).end();
  },
});

module.exports = { createDiagramsController };
```

## Приложение И (обязательное) Листинг файла list-query.js

```js
const { badRequest } = require('../errors');

// Limits of the list query. The page size is capped so one request cannot ask for the whole table,
// and the numbers are read as short digit strings, so 1e9, -1, 0x10 or a huge value are refused with 400.
const MAX_LIMIT = 100;
const MAX_OFFSET = 1000000;
const ORDERS = ['asc', 'desc'];
// A control character such as NUL cannot be in a title, and some databases fail on it inside a query text, so the search refuses it.
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

// Reads ?limit=, ?offset=, ?sort=, ?order=, ?notation= and ?q= from req.query.
// sortable: the field names a client may sort by (a whitelist, so a field name never reaches the database unchecked).
// Without limit the whole list is returned (the clients of the earlier labs expect that), without sort the order is by id.
// A bad value throws the 400 error with the list of problems, Express 5 passes it to the error handler.
// filters: { notations: allowed values of ?notation=, maxQuery: longest ?q= }. ?q= is a case-insensitive part of the title.
const parseListQuery = (query, sortable, filters = {}) => {
  const problems = [];
  const integer = (name, min, max) => {
    const value = query[name];
    if (value === undefined) return undefined;
    if (typeof value !== 'string' || !/^\d{1,9}$/.test(value) || Number(value) < min || Number(value) > max) {
      problems.push({ field: name, message: `${name} must be an integer from ${min} to ${max}` });
      return undefined;
    }
    return Number(value);
  };
  const limit = integer('limit', 1, MAX_LIMIT);
  const offset = integer('offset', 0, MAX_OFFSET) ?? 0;

  const sort = query.sort ?? 'id';
  if (typeof sort !== 'string' || !sortable.includes(sort)) {
    problems.push({ field: 'sort', message: `sort must be one of: ${sortable.join(', ')}` });
  }
  const order = typeof query.order === 'string' ? query.order.toLowerCase() : (query.order ?? 'asc');
  if (!ORDERS.includes(order)) problems.push({ field: 'order', message: 'order must be asc or desc' });

  const { notations = [], maxQuery = 80 } = filters;
  let notation;
  if (query.notation !== undefined) {
    if (typeof query.notation !== 'string' || !notations.includes(query.notation)) problems.push({ field: 'notation', message: `notation must be one of: ${notations.join(', ')}` });
    else notation = query.notation;
  }
  let q;
  if (query.q !== undefined) {
    const text = typeof query.q === 'string' ? query.q.trim() : '';
    if (text === '' || text.length > maxQuery || CONTROL.test(text)) problems.push({ field: 'q', message: `q must be text of 1 to ${maxQuery} characters without control characters` });
    else q = text.toLowerCase();
  }

  if (problems.length) throw badRequest('Invalid list query', problems);
  return { limit, offset, sort, order, notation, q };
};

module.exports = { parseListQuery, MAX_LIMIT, MAX_OFFSET };
```

## Приложение К (обязательное) Листинг файла validate.js

```js
const { badRequest } = require('../errors');
const { NOTATIONS, PRIORITIES, DEFAULT_PRIORITY, LIMITS, MAX_ID } = require('../models/diagram.constants');

// Spaces of every kind plus zero-width characters (joiners, word joiner, BOM) look empty, so they count as empty.
const INVISIBLE = /[\s\u200B-\u200D\u2060\uFEFF]/g;
// Control characters (NUL, bell, escape) are not text; a single-line field must not carry them.
const CONTROL = /[\u0000-\u001F\u007F]/;

// Text is checked after trimming, so the stored value is what was measured.
const text =
  (name, singleLine = false) =>
  (v) => {
    if (typeof v !== 'string' || v.replace(INVISIBLE, '') === '') return 'must be a non-empty string';
    if (singleLine && CONTROL.test(v)) return 'must not contain control characters';
    return v.trim().length <= LIMITS[name] || `must be at most ${LIMITS[name]} characters`;
  };

const checks = {
  title: text('title', true),
  notation: (v) => NOTATIONS.includes(v) || `must be one of ${NOTATIONS.join(', ')}`,
  sourceCode: text('sourceCode'),
  priority: (v) => PRIORITIES.includes(v) || `must be one of ${PRIORITIES.join(', ')}`,
};

// Builds the id check for a route param. The raw text is checked first because Number() would accept '0x1', '1e0' and ' 1'.
const parseId =
  (key = 'diagramId', label = 'Diagram') =>
  (req, _res, next) => {
    const id = Number(req.params.id);
    // Ids above the INTEGER column range would make PostgreSQL fail with a 500, so they are rejected here.
    if (!/^[1-9]\d*$/.test(req.params.id) || id > MAX_ID) return next(badRequest(`${label} id must be a positive integer up to ${MAX_ID}`));
    req[key] = id;
    return next();
  };

// POST and PUT both carry the whole diagram, so one validator serves both.
// The owner is never taken from the body: the controller sets it from the token. The title is trimmed before saving.
// Priority is optional and falls back to the default; unknown fields are dropped.
const isObject = (body) => body !== null && typeof body === 'object' && !Array.isArray(body);

const validateDiagram = (req, _res, next) => {
  const body = req.body;
  if (!isObject(body)) {
    return next(badRequest('Request body must be a JSON object'));
  }
  const fields = { ...body, priority: body.priority ?? DEFAULT_PRIORITY };
  const details = Object.entries(checks)
    .map(([name, check]) => ({ field: name, result: check(fields[name]) }))
    .filter(({ result }) => result !== true)
    .map(({ field, result }) => ({ field, message: result }));
  if (details.length > 0) return next(badRequest('Invalid diagram data', details));
  req.diagramFields = Object.fromEntries(Object.keys(checks).map((name) => [name, name === 'title' ? fields[name].trim() : fields[name]]));
  return next();
};

// PATCH carries only the fields to change. Each sent field gets the same check as in POST and PUT,
// missing fields are left alone, and a body without a single known field is refused. The owner cannot be sent at all.
const validatePartial = (req, _res, next) => {
  const body = req.body;
  if (!isObject(body)) return next(badRequest('Request body must be a JSON object'));
  const names = Object.keys(checks).filter((name) => Object.hasOwn(body, name));
  if (names.length === 0) return next(badRequest(`Send at least one of: ${Object.keys(checks).join(', ')}`));
  const details = names
    .map((name) => ({ field: name, result: checks[name](body[name]) }))
    .filter(({ result }) => result !== true)
    .map(({ field, result }) => ({ field, message: result }));
  if (details.length > 0) return next(badRequest('Invalid diagram data', details));
  req.diagramFields = Object.fromEntries(names.map((name) => [name, name === 'title' ? body[name].trim() : body[name]]));
  return next();
};

module.exports = { parseId, validateDiagram, validatePartial };
```
