# Лабораторная работа №3. Аутентификация и авторизация

## 1 Цель работы

Целью работы является освоение аутентификации и авторизации в веб-приложениях на примере проекта DSLKit, веб-редактора диаграмм как кода. Для достижения цели решены задачи регистрации и входа пользователей, хеширования паролей, выдачи и проверки токенов, защиты маршрутов и разграничения прав.

Работа продолжает 2-ю лабораторную работу и использует ту же базу данных PostgreSQL и библиотеку `Sequelize`. Репозиторий расположен по адресу https://github.com/KsushaKhadzhinova/DSLKit-Project, ветка для сдачи называется 23. В качестве дополнительного механизма безопасности выбрана ролевая модель.

## 2 Краткие теоретические сведения

Аутентификация отвечает на вопрос, кто отправляет запрос, а авторизация определяет, что этому пользователю разрешено. Неверные учетные данные приводят к коду 401, а нехватка прав у известного пользователя к коду 403.

Токен `JWT` состоит из заголовка, полезной нагрузки и подписи, разделенных точками. Подпись вычисляется секретным ключом сервера, поэтому незаметное изменение нагрузки невозможно. Нагрузка не шифруется, и секреты в нее не помещаются. Срок действия задается утверждением `exp`, по истечении которого токен отклоняется.

Пароль хранится только в виде хеша. Алгоритм `bcrypt` добавляет к паролю случайную соль и намеренно работает медленно, что делает подбор по украденной базе дорогим. Учитываются только 72 байта в начале пароля, поэтому более длинные значения отклоняются.

Токен передается в заголовке `Authorization` по схеме `Bearer`. Сервер проверяет подпись и срок, после чего решает, допустим ли запрос к маршруту.

## 3 Ход работы

Работа выполнена в следующем порядке. Сначала описаны модели и миграции, затем реализованы регистрация, вход и проверка токена, добавлены роли и журнал, после чего выполнена проверка.

### 3.1 Модели и миграции

Таблица `Users` создана миграцией и хранит адрес почты с уникальным индексом, хеш пароля и ссылку на роль. Роли и права расположены в таблицах `Roles` и `RolePermissions`. Метод `toPublic` возвращает пользователя без хеша, и все ответы строятся через него. Код модели приведен в приложении А.

Миграции и начальное заполнение выполнены командами `npm run db:migrate` и `npm run db:seed`. Вывод этих команд показан на рисунке 1.

![Вывод миграций и начального заполнения](figures/01-migrate-seed.png)

Рисунок 1 – Вывод миграций и начального заполнения

Сервер запускается командой `npm start` после настройки файла `.env` по образцу. Сообщения консоли сервера показаны на рисунке 2.

![Консоль сервера после запуска](figures/02-server-start.png)

Рисунок 2 – Консоль сервера после запуска

Строка подключения берется из переменной `DATABASE_URL`, а локальный сервер базы данных поднимается командой `docker compose up -d db`.

### 3.2 Регистрация и вход

Маршрут `POST /auth/register` приводит адрес почты к нижнему регистру, проверяет данные, хеширует пароль и сохраняет пользователя с кодом 201. Повторный адрес, в том числе при одновременных запросах, получает код 409. Роль из тела запроса не принимается. Ответы регистрации показаны на рисунке 3.

![Ответы регистрации 201, 409 и 400](figures/03-register.png)

Рисунок 3 – Ответы регистрации 201, 409 и 400

Снимки запросов получены сценарием, а не окном программы `Postman`. Маршрут `POST /auth/login` сравнивает пароль с хешем и выдает токен доступа на 15 минут и одноразовый токен обновления. Для неверного пароля и неизвестной почты ответы совпадают, что показано на рисунке 4.

![Ответ 200 с токеном и ответ 401](figures/04-login.png)

Рисунок 4 – Ответ 200 с токеном и ответ 401

Секретный ключ короче 32 знаков отклоняется при запуске. Маршрут `POST /auth/refresh` меняет токен обновления на новую пару, а повторное предъявление использованного токена отзывает всю сессию. Код контроллера приведен в приложении В.

### 3.3 Защищенные маршруты

Промежуточный обработчик проверяет схему, подпись и срок токена, принимает только алгоритм `HS256` и читает пользователя из базы данных. Поэтому удаление пользователя и смена роли действуют сразу. Код обработчика приведен в приложении Б. Ответы маршрута `GET /profile` перечислены в таблице 1.

Таблица 1 – Ответы защищенного маршрута

| Токен | Код | Пояснение |
| --- | --- | --- |
| Отсутствует или чужая схема | 401 | Не передан токен |
| Изменен или подписан другим ключом | 401 | Подпись неверна |
| Срок действия истек | 401 | Требуется обновление |
| Пользователь удален | 401 | Учетной записи нет |
| Верный | 200 | Данные пользователя |

Запросы профиля с верным, отсутствующим и измененным токеном показаны на рисунке 5.

![Запросы профиля с разными токенами](figures/05-profile-401.png)

Рисунок 5 – Запросы профиля с разными токенами

Данные пользователя получает только запрос с верным токеном, остальные получают код 401. Обращение из браузера без заголовка показано на рисунке 6.

![Отказ 401 в окне браузера](figures/06-browser-401.png)

Рисунок 6 – Отказ 401 в окне браузера

Браузеру возвращается оформленная страница с причиной отказа и номером запроса.

### 3.4 Роли и права

Ролевая модель выбрана, поскольку редактору по подписке нужны администратор и обычный пользователь. Каждый маршрут называет требуемое право, а права роли читаются из базы данных. Кроме трех встроенных ролей администратор создает собственные. Права перечислены в таблице 2.

Таблица 2 – Маршруты и права доступа

| Маршрут | Кому доступен | Коды |
| --- | --- | --- |
| `POST /auth/register` | всем | 201, 400, 409 |
| `GET /profile` | вошедшему | 200, 401 |
| `PUT /diagrams/:id` | владельцу | 200, 403, 404 |
| `GET /users` | с правом списка | 200, 403 |
| `PATCH /users/:id/role` | с правом роли | 200, 400, 403 |
| `GET /admin/audit` | с правом журнала | 200, 403 |
| `POST /admin/roles` | с правом ролей | 201, 403, 409 |

Администратор не изменяет собственную роль, а последнего администратора нельзя понизить или удалить. Работа владельца с диаграммой показана на рисунке 7.

![Создание и частичное изменение диаграммы](figures/07-diagrams-patch.png)

Рисунок 7 – Создание и частичное изменение диаграммы

Частичное изменение меняет только присланные поля, а пустое тело получает код 400. Различие прав показано на рисунке 8.

![Отказ 403 и доступ администратора](figures/08-roles-403.png)

Рисунок 8 – Отказ 403 и доступ администратора

Посторонний пользователь получает код 403, а администратор получает список без хешей паролей.

### 3.5 Списки диаграмм

Список принимает параметры `limit`, `offset`, `sort`, `order` и `search`. Поле сортировки сверяется с белым списком, а числа ограничены, поэтому отрицательные и огромные значения получают код 400. Общее число записей передается в заголовке `X-Total-Count`. Поиск и междоменные запросы используются клиентом лабораторной работы 5. Страница списка показана на рисунке 9.

![Страница списка с сортировкой](figures/10-paging.png)

Рисунок 9 – Страница списка с сортировкой

Без параметров возвращается весь список по возрастанию номера, поэтому прежние клиенты продолжают работать.

### 3.6 Журнал и страницы ошибок

Для варианта 26 журнал запросов ведется в таблице `RequestLogs`, а события безопасности записываются в таблицу `AuditEvents`. Запись журнала обязательна. Событие сохраняется в одной транзакции с действием, поэтому при сбое записи сервер отвечает кодом 500, а регистрация, вход или смена роли не выполняются. Код транзакции приведен в приложении Г.

Для проверки таблица событий переименовывается средствами базы данных, после чего регистрация получает код 500, и новая учетная запись не появляется. Отказ всей базы данных дает код 503. Полный отказ журнала воспроизводится откатом миграций при работающем сервере. Ответ на такой сбой показан на рисунке 10.

![Страница 500 после настоящего сбоя](figures/11-real-500.png)

Рисунок 10 – Страница 500 после настоящего сбоя

Страница называет ошибку, причину, совет и номер запроса без путей файлов и текста запросов к базе. Подробности остаются в консоли, как показано на рисунке 11.

![Консоль сервера после сбоя](figures/12-server-console.png)

Рисунок 11 – Консоль сервера после сбоя

Клиенту в формате данных передаются поля `error`, `code`, `message` и `requestId`. Код обработчика ошибок приведен в приложении Д.

### 3.7 Проверка

Автоматические тесты выполняют настоящие запросы к серверу на временной базе данных с настоящими миграциями. Все 252 теста приложения пройдены на PostgreSQL 16, а база `SQLite` служит быстрым режимом. Проверены подделанные и просроченные токены, перебор паролей, гонки регистрации, огромные значения и сбои базы данных. Покрытие строк, ветвей и функций равно 100 %. Окончание вывода тестов показано на рисунке 12.

![Итоги тестов и покрытие кода](figures/09-tests.png)

Рисунок 12 – Итоги тестов и покрытие кода

Порог покрытия задан в команде `npm test`, и его снижение приводит к ошибке. Запуск с пустой базой данных выполнен по инструкции из файла `README`.

Счетчики неудачных попыток хранятся в памяти процесса, поэтому для нескольких экземпляров сервера требуется общее хранилище.

### 3.8 Ответы на контрольные вопросы

Для варианта 26 даны ответы на вопросы с номерами 9, 10 и 11.

9. Как ограничить количество одновременно действующих сессий для одного пользователя?

   Для ограничения нужна таблица сессий, поскольку сам токен сервер не запоминает. При входе в таблице создается семейство токенов обновления, а его номер помещается в токен доступа. Число действующих сессий пользователя ограничено значением из файла `limits.json`, и при превышении самая старая сессия закрывается. Проверка токена доступа убеждается, что сессия не отозвана, поэтому закрытие действует сразу.
10. Как защититься от атак по подбору пароля (brute force) на уровне API?

   Защита построена слоями. Ограничитель частоты пропускает не более 20 запросов входа с одного адреса за 15 минут и отвечает кодом 429 с заголовком `Retry-After`. После пяти неудачных попыток пара из адреса клиента и адреса почты блокируется на 15 минут. Ответы на неверный пароль и на неизвестную почту одинаковы, поэтому список учетных записей не раскрывается. Пароли хранятся в виде медленно вычисляемых хешей, а двухфакторная защита не дает войти по одному паролю.
11. Что произойдет, если скомпрометирован секретный ключ JWT?

   Владелец ключа способен подписать токен для любого пользователя, и сервер примет подпись как настоящую. Единственное средство заключается в смене ключа, после которой все выданные токены перестают проходить проверку. В работе ключ читается из переменной окружения, в репозитории не хранится, а слишком короткий ключ отклоняется при запуске. Ущерб ограничен сроком жизни токена доступа в 15 минут, а роль и права читаются из базы данных.

## Заключение

В проект DSLKit добавлены пользователи с паролями в виде хешей, регистрация, вход с токенами доступа и обновления, защищенные маршруты и ролевая модель. Обязательный журнал в таблице базы данных не позволяет выполнить действие без записи о нем, а ошибки представлены подробными ответами и страницами.

Миграции, тесты и запуск с нуля проверены на PostgreSQL 16. Автоматические тесты подтверждают как успешные сценарии, так и отказы, а покрытие кода равно 100 %.

## Приложение А (обязательное) Модель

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

## Приложение Б (обязательное) Проверка токена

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

## Приложение В (обязательное) Контроллер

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

## Приложение Г (обязательное) Транзакция

```js
const { AsyncLocalStorage } = require('node:async_hooks');
const { Sequelize } = require('sequelize');

// Sequelize adds the current transaction to every query inside it when it has a context store ("CLS").
// AsyncLocalStorage is that store, so services need no extra { transaction } argument.
const store = new AsyncLocalStorage();
Sequelize.useCLS({
  get: (key) => store.getStore()?.get(key),
  set: (key, value) => store.getStore()?.set(key, value),
  run: (work) => store.run(new Map(store.getStore()), work),
  bind: (work) => AsyncLocalStorage.bind(work),
});

// Runs the work in one transaction: all its writes, the journal row included, are kept or none is.
// SQLite (the quick mode of the tests) has one writer, so there the transactions wait for each other.
const createAtomic = (sequelize) => {
  let queue = Promise.resolve();
  return (work) => {
    // IMMEDIATE takes the SQLite write lock at once, so two writers cannot deadlock half way through.
    const run = () => sequelize.transaction(sequelize.getDialect() === 'sqlite' ? { type: 'IMMEDIATE' } : {}, () => work());
    if (sequelize.getDialect() !== 'sqlite') return run();
    const result = queue.then(run);
    queue = result.catch(() => {});
    return result;
  };
};

module.exports = { createAtomic };
```

## Приложение Д (обязательное) Ошибки

```js
const { randomUUID } = require('node:crypto');
const { ConnectionError } = require('sequelize');
const { notFound } = require('../errors');
const { describe, errorPage } = require('../error-info');

const routeNotFound = (req, _res, next) => next(notFound(`Route ${req.method} ${req.path} not found`));

// A refused or timed-out connection (the database is down, unreachable, or there is no network) is not a bug in the
// request: the client should retry, so it gets 503 with a bilingual message, never a stack trace or a crash.
const DB_UNAVAILABLE_MESSAGE =
  'Service unavailable: the database cannot be reached, try again later. / Сервис недоступен: нет связи с базой данных, повторите попытку позже.';

// The text of the case: server errors never repeat the message of the exception, it goes to the server log only.
const reasonOf = (err, status, dbUnavailable) => {
  if (dbUnavailable) return DB_UNAVAILABLE_MESSAGE;
  if (status >= 500) return 'Internal server error';
  if (isCheckViolation(err)) return 'Value breaks a rule of the database';
  return err.type === 'entity.parse.failed' ? 'Malformed JSON in request body' : err.message;
};

// A row broke a CHECK rule of the database (code 23514 in PostgreSQL, the rule text in SQLite).
const isCheckViolation = (err) => err.original?.code === '23514' || /CHECK constraint failed/.test(err.original?.message ?? '');

// Express treats a function with four parameters as error-handling middleware.
const errorHandler = (err, req, res, next) => {
  // Once the response has started, only Express can close the connection properly.
  if (res.headersSent) return next(err);
  const dbUnavailable = err instanceof ConnectionError;
  const brokenRule = isCheckViolation(err);
  const status = err.type === 'entity.parse.failed' || brokenRule ? 400 : dbUnavailable ? 503 : (err.status ?? 500);
  // The number of the journal row; without a row (the journal failed, or the request was refused before it) a random one.
  const requestId = String(res.locals.requestId ?? randomUUID());
  if (dbUnavailable) console.error(`[request ${requestId}] Database unavailable:`, err.message);
  else if (status >= 500) console.error(`[request ${requestId}]`, err);
  const reason = reasonOf(err, status, dbUnavailable);
  if (err.retryAfter) res.set('Retry-After', String(err.retryAfter));
  res.status(status);
  // A browser asks for HTML and gets a page; API clients (and "any type") get JSON.
  if (req.accepts(['json', 'html']) === 'html') {
    // The page has its own small stylesheet, the policy of the API answers forbids all styles.
    res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'");
    return res.type('html').send(errorPage(status, reason, requestId));
  }
  const { code, message } = describe(status);
  return res.json({ error: reason, code, message, requestId, ...(err.details && { details: err.details }) });
};

module.exports = { routeNotFound, errorHandler };
```
