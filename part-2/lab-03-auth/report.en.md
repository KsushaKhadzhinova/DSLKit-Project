# Lab 3. Authentication and Authorization

## 1 Purpose of the Work

The purpose is to learn authentication and authorization on the DSLKit diagram editor: registration, login, password hashing, tokens, protected routes and access rights.

The work continues lab 2 with the same PostgreSQL database and `Sequelize`. The repository is https://github.com/KsushaKhadzhinova/DSLKit-Project and the branch is 23. Role-based access control is the additional mechanism.

## 2 Brief Theory

Authentication tells who sends a request, authorization tells what is allowed. Wrong credentials give 401 and a missing right gives 403.

A `JWT` has a header, a payload and a signature. The signature is made with the server key, so the payload cannot be changed unnoticed. The payload is not encrypted. The `exp` claim sets the lifetime.

Passwords are stored as `bcrypt` hashes with a random salt. Only 72 bytes count, so longer values are refused. A token travels in the `Authorization` header with the `Bearer` scheme.

## 3 Work Progress

The models came first, then login and the token check, then roles, the journal and the verification.

### 3.1 Models and migrations

Migrations create `Users`, `Roles` and `RolePermissions`. The `toPublic` method returns a user without the hash. The model is listed in appendix A. The output of the migration and seed commands is shown in figure 1.

![Output of migrations and seed](figures/01-migrate-seed.png)

Figure 1 – Output of migrations and seed

The server starts with `npm start` after `.env` is filled. Its console is shown in figure 2.

![Server console after the start](figures/02-server-start.png)

Figure 2 – Server console after the start

The connection string comes from `DATABASE_URL`.

### 3.2 Registration and login

`POST /auth/register` normalizes the email, checks the data, hashes the password and answers 201. A repeated email gets 409. The answers are shown in figure 3.

![Registration answers 201, 409 and 400](figures/03-register.png)

Figure 3 – Registration answers 201, 409 and 400

The requests are recorded by a script. `POST /auth/login` issues a 15 minute access token and a single-use refresh token, as shown in figure 4.

![Answer 200 with a token and answer 401](figures/04-login.png)

Figure 4 – Answer 200 with a token and answer 401

A reused refresh token revokes the session. The controller is listed in appendix C.

### 3.3 Protected routes

The middleware checks the scheme, signature and lifetime and reads the user from the database, so a deleted user loses access at once. It is listed in appendix B. The answers are listed in table 1.

Table 1 – Answers of a protected route

| Token | Code | Meaning |
| --- | --- | --- |
| Missing | 401 | No token |
| Changed | 401 | Bad signature |
| Expired | 401 | Refresh needed |
| Valid | 200 | User data |

Profile requests with different tokens are shown in figure 5.

![Profile requests with various tokens](figures/05-profile-401.png)

Figure 5 – Profile requests with various tokens

Only the first request gets data. A browser request without a header is shown in figure 6.

![Refusal 401 in the browser](figures/06-browser-401.png)

Figure 6 – Refusal 401 in the browser

The browser gets a designed page with the request number.

### 3.4 Roles and rights

Every route names a right, and the rights of the role are read from the database. Custom roles can be created. The routes are listed in table 2.

Table 2 – Routes and rights

| Route | Access | Codes |
| --- | --- | --- |
| `GET /profile` | logged in | 200, 401 |
| `GET /users` | list right | 200, 403 |
| `PATCH /users/:id/role` | role right | 200, 400, 403 |
| `GET /admin/audit` | audit right | 200, 403 |

The last administrator cannot be demoted or deleted. Work with a diagram is shown in figure 7.

![Creating and patching a diagram](figures/07-diagrams-patch.png)

Figure 7 – Creating and patching a diagram

An empty patch gets 400. The difference of rights is shown in figure 8.

![Refusal 403 and administrator access](figures/08-roles-403.png)

Figure 8 – Refusal 403 and administrator access

The list never holds password hashes.

### 3.5 Diagram lists

The list accepts `limit`, `offset`, `sort`, `order` and `search` with a whitelist and limits. A page is shown in figure 9.

![A sorted page of the list](figures/10-paging.png)

Figure 9 – A sorted page of the list

Without parameters the whole list is returned.

### 3.6 Journal and error pages

Requests are journaled in `RequestLogs` and security events in `AuditEvents`. An event shares a transaction with its action, so a failed write gives 500 and the action does not happen. The code is in appendix D. A stopped database gives 503. A real failure is shown in figure 10.

![Page 500 after a real failure](figures/11-real-500.png)

Figure 10 – Page 500 after a real failure

The page has no paths or SQL text. Details stay in the console, as shown in figure 11.

![Server console after the failure](figures/12-server-console.png)

Figure 11 – Server console after the failure

The error handler is listed in appendix E.

### 3.7 Verification

All 252 application tests pass on PostgreSQL 16. Line, branch and function coverage is 100 %. The end of the test output is shown in figure 12.

![Test totals and coverage](figures/09-tests.png)

Figure 12 – Test totals and coverage

The failure counters live in process memory, so several instances need a shared store.

### 3.8 Answers to the Control Questions

For variant 26 the questions 9, 10 and 11 are answered.

9. How can the number of active sessions of a user be limited?

   A session table is needed because the server does not remember the token itself. A login creates a family of refresh tokens, and its number goes into the access token. The number of active sessions is limited by `limits.json`, and the oldest one is closed. The token check rejects a revoked session at once.
10. How can an API be protected against password guessing?

   The defence has layers. A rate limiter allows 20 login requests per address in 15 minutes and answers 429 with `Retry-After`. After five failures the pair of client address and email is locked for 15 minutes. A wrong password and an unknown email get one answer. Passwords are stored as slow hashes, and the second factor stops a login by password alone.
11. What happens if the JWT secret key leaks?

   The holder of the key can sign a token for any user, and the server accepts it. The only remedy is a new key, after which every issued token fails. The key is read from the environment, is not stored in the repository, and a short key is refused at startup. The damage is limited by the 15 minute lifetime of the access token, and rights are read from the database.

## Conclusion

DSLKit has password hashes, access and refresh tokens, protected routes, roles, a mandatory journal and described errors. The migrations, tests and a run from scratch are verified on PostgreSQL 16.

## Appendix A (mandatory) User model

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

## Appendix B (mandatory) Token check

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

## Appendix C (mandatory) Login controller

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

## Appendix D (mandatory) Shared transaction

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

## Appendix E (mandatory) Error handler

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
