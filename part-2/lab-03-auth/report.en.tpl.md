# Lab 3. Authentication and Authorization

## 1 Purpose of the Work

To learn the mechanisms of authentication and authorization in web applications: user registration and login with JWT tokens, password hashing with bcrypt, and route protection with middleware. The work continues labs 1 and 2 for DSLKit, a web editor for diagrams as code that fits the SaaS direction. Role-based access control (RBAC) is chosen as the additional security mechanism.

## 2 Brief Theory

**Authentication and authorization.** Authentication answers who is making a request, and authorization answers what that user may do. Wrong credentials give a 401 response, and missing rights of a known user give 403.

**JWT.** A token has three parts separated by dots: a header with the algorithm, a payload with claims, and a signature. The signature is computed with the server secret, so the payload cannot be changed unnoticed, and only the holder of the key can verify authenticity. The payload is not encrypted, so passwords and other secrets never go into it. The lifetime is set by the `exp` claim, and an expired token is rejected.

**Password hashing.** A password is stored only as a hash. The bcrypt algorithm adds a random salt to every password and is deliberately slow, which makes guessing from a stolen database expensive. The cost parameter 10 means 2 to the power of 10 iterations. The algorithm only uses the first 72 bytes of a password.

**Bearer token.** The client sends the token in the `Authorization: Bearer <token>` header. The server checks the signature and the expiry, and then decides whether the request may reach the route.

## 3 Work Progress

### 3.1 User model and migration

The `Users` table is created by a migration and extended with the second factor fields. Roles live in the `Roles` and `RolePermissions` tables, and a user refers to a role by `roleId`. The `toPublic` method of the `User` model returns a user without the hash, and every response is built with it. The `bcrypt` and `jsonwebtoken` packages are installed with `npm install`.

### 3.2 Registration and login

The `POST /auth/register` route lowercases the email, checks its format and the password, hashes the password with `bcrypt.hash` and stores the user. The 201 response holds `id`, `email`, `role` and the creation date. Uniqueness is guaranteed by the database index: a violation turns into a 409 response, including for simultaneous requests with the same email. The role at registration is always `user`, and a `role` field in the body is ignored. A password must have at least 8 characters and at most 72 bytes, otherwise bcrypt would silently truncate it.

The `POST /auth/login` route finds the user, compares the password with the hash and issues a token signed with HS256 and a lifetime from the `JWT_EXPIRES_IN` variable, 15 minutes by default. The payload holds `id`, `email`, `role` and the session number. A single-use refresh token comes with it, and `POST /auth/refresh` exchanges it for a new pair. A wrong password and an unknown email get the same 401 response, and when the user does not exist the server compares the password with a spare hash, so the response time does not reveal whether an account exists. The `JWT_SECRET` secret is required and must have at least 32 characters, otherwise the server does not start. Only the `.env.example` template is committed.

The migrations and the seed are run with `npm run db:migrate` and `npm run db:seed`, and the first administrator comes from environment variables made at start. The output is shown in figure 1.

![Migrations and seed](figures/01-migrate-seed.png)

Figure 1 – Console output of the migrations and the seed (process output captured as text)

The server is started with `npm start`, and the console message is shown in figure 2.

![Server console](figures/02-server-start.png)

Figure 2 – Console message after the server starts on port 3000 (process output captured as text)

A browser does not send `POST`, `PUT`, `PATCH` and `DELETE` from the address bar, so the script `shots/shots.mjs` sent such requests, and the real requests and server answers are drawn on a page. Registration, the refusal for a repeated address and the refusal for a weak password are shown in figure 3.

![Registration](figures/03-register.png)

Figure 3 – Registration requests and the answers 201, 409 and 400, recorded by a script (not a Postman window)

Login with a correct and with a wrong password is shown in figure 4.

![Login](figures/04-login.png)

Figure 4 – Login requests: the answer 200 with a token and the answer 401 for a wrong password, recorded by a script (not a Postman window)

### 3.3 Middleware and protected routes

The `authenticate` middleware reads the `Authorization` header, checks the `Bearer` scheme, verifies the signature and the expiry, and accepts only the HS256 algorithm, so tokens with the `none` algorithm or HS512 are rejected. Then it reads the user from the database and puts `id`, `email` and `role` into `req.user`. Reading from the database is deliberate: a deleted account and a changed role take effect at once instead of after the old token expires. The price is one extra query per protected call.

The `GET /profile` route, which returns the current user, and all `/diagrams` routes are protected. The results for a missing and a bad token are listed in table 1.

Table 1 – Responses of protected routes for different tokens

| Token                                                       | Status | Message               |
| ----------------------------------------------------------- | ------ | --------------------- |
| No header, another scheme, extra words                      | 401    | Missing Bearer token  |
| Changed payload, foreign signature, algorithm none or HS512 | 401    | Invalid token         |
| Lifetime ended                                              | 401    | Token expired         |
| User deleted                                                | 401    | User no longer exists |
| Valid token                                                 | 200    | requested data        |

Access to the profile with a valid token, without a token and with a changed token is shown in figure 5.

![Protected route](figures/05-profile-401.png)

Figure 5 – GET /profile requests: the answer 200 for a valid token and the answers 401 without a token and with a changed token, recorded by a script (not a Postman window)

The address `http://localhost:3000/profile` opened in the browser without the `Authorization` header gives the answer shown in figure 6.

![Answer 401 in the browser](figures/06-browser-401.png)

Figure 6 – Answer to GET /profile in a browser window without a token: JSON saying that the token is missing (code 401)

### 3.4 Additional mechanism: roles

Role-based access control is chosen because a SaaS editor needs an administrator and an ordinary user. Every route names the permission it needs, and the permissions of the role are read from the database on every request. Besides the built-in `user`, `moderator` and `admin` roles an administrator can create custom ones. A missing permission gives 403. The rights are listed in table 2. In addition, a diagram can be changed and deleted only by its owner or an administrator: the owner becomes the calling user, and an `ownerId` field in the request body is ignored. Any logged-in user can read diagrams.

Table 2 – Routes and access rights

| Route                                                  | Who may call it | Responses                 |
| ------------------------------------------------------ | --------------- | ------------------------- |
| `POST /auth/register`, `POST /auth/login`              | everyone        | 201 or 200, 400, 401, 409 |
| `GET /profile`                                         | logged-in user  | 200, 401                  |
| `GET /diagrams`, `GET /diagrams/:id`, `POST /diagrams` | logged-in user  | 200 or 201, 400, 401, 404 |
| `PUT /diagrams/:id`, `DELETE /diagrams/:id`            | owner or admin  | 200 or 204, 403, 404      |
| `GET /users`                                           | admin           | 200, 401, 403             |
| `PATCH /users/:id/role`                                | admin           | 200, 400, 404             |
| `DELETE /users/:id`                                    | admin           | 204, 400, 404             |
| `/admin/roles`, `/admin/permissions` | role:read or role:manage | 200, 201, 204, 403, 409 |

An administrator cannot change their own role or delete themselves, so the system never ends up without administrators. The first administrator is created by a seed from the `ADMIN_EMAIL` and `ADMIN_PASSWORD` variables, so no password is stored in the repository. If the variables are not set, the seed is skipped.

Creating a diagram by a signed-in user, a partial change and the refusal for an empty body are shown in figure 7.

![Diagrams of the owner](figures/07-diagrams-patch.png)

Figure 7 – POST and PATCH requests with the owner token and the answers 201, 200 and 400, recorded by a script (not a Postman window)

The rights of the owner, of an outsider and of the administrator are shown in figure 8.

![Roles](figures/08-roles-403.png)

Figure 8 – Answers 403 for an outsider and the answer 200 for the administrator, recorded by a script (not a Postman window)

### 3.5 Verification

The work is verified by automated tests on a real PostgreSQL 16 in a container and on a temporary SQLite database, with the real migrations and real HTTP requests. The tests start the server on a free port, and bcrypt uses four rounds for speed. They cover: registration with email normalization, no hash in the response and a check that the database holds a bcrypt hash rather than the password, duplicate emails in any letter case, data validation errors, login and the token contents, the same response for a wrong password and an unknown email, tampered, unsigned, expired and foreign-signed tokens, user deletion and a role change with an old token, the rights of an administrator, an owner and an outsider, migrations with rollback, the seeds of the administrator, the demo users and the demo diagrams. All 252 application tests pass on PostgreSQL 16. Line, branch and function coverage is 100 %, and `npm test` enforces this threshold.

The result of the `npm test` command with the number of tests and the code coverage is shown in figure 9.

![Test result](figures/09-tests.png)

Figure 9 – End of the npm test output: the number of passed tests and the coverage table (process output captured as text)

### 3.6 Limitations

Logout revokes the refresh tokens of the session, and its access token stops being accepted. The login limits come from `limits.json`: after 5 failed attempts the pair of address and email is locked for 15 minutes. The counters are kept in process memory, so several instances need a shared store. The token is kept on the client side, and the choice between localStorage and an httpOnly cookie is made in the client lab.

Listing of user.js is given in appendix A. Listing of the Users table migration is given in appendix B. Listing of auth.js is given in appendix C. Listing of auth.controller.js is given in appendix D. Listing of validate-auth.js is given in appendix E. Listing of users.routes.js is given in appendix F. Listing of diagrams.controller.js is given in appendix G. Listing of validate.js is given in appendix I.

### 3.7 Paging and sorting

The list accepts the `limit`, `offset`, `sort` and `order` parameters. `limit` sets the page size from 1 to 100, `offset` sets the shift from 0 to 1000000, `sort` picks a field from a whitelist and `order` takes `asc` or `desc`. Without parameters the whole list is returned in ascending `id` order, so the clients of the earlier works keep working. The answer stays an array and the full size of the selection comes in the `X-Total-Count` header. Numbers are read as strings of at most nine digits, so `-1`, `1e9`, `0x10` and huge numbers get a 400 answer with a list of errors by field. The sort field name is checked against the whitelist and never reaches the database query unchecked. Equal values are ordered by `id`, so pages do not overlap. Parsing of the parameters is moved to a separate module, it is given in Appendix H. The `notation` parameter keeps the records of one notation, and the `q` parameter searches a part of the title ignoring case with `instr` in SQLite or `strpos` in PostgreSQL. An invalid value gives 400. The number of failed logins before the lock, the lock time and the request limits for login and registration live in `limits.json`, not in the code.

The request `GET /diagrams?limit=2&offset=0&sort=title&order=desc` with a token returns a page of two records, as in figure 10.

![A page of the list](figures/10-paging.png)

Figure 10 – A list request with the limit, offset, sort and order parameters, recorded by a script (not a Postman window)

### 3.8 The PATCH method

The `PATCH /diagrams/:id` route changes only the fields that are sent. The check lives in `validatePartial`, which is given in appendix I. Every sent field goes through the same rule as in `POST` and `PUT`, a body without a single known field gives 400, and the owner field cannot be sent. The rights are the same as for `PUT`: the owner or an administrator may change a diagram, everyone else gets 403. The `PUT` method replaces the record as a whole and requires all required fields, while `PATCH` leaves omitted fields untouched. That is why `PUT` is idempotent, while `PATCH` does not have to be by definition.

### 3.9 How to trigger a 500 response with a real failure

A 500 response is caused by a database failure, not by a button. For SQLite, start the server with `npm start`, then run `npx sequelize-cli db:migrate:undo:all` in a second window. The tables vanish under the running server, and the very first request cannot write a row to the `RequestLogs` log. The client gets 500 with the body `{ "error": "Internal server error" }`, and the details stay only in the server console. For PostgreSQL it is enough to stop the database service or container: requests give 500, and `GET /health` answers 503. The commands `npm run db:migrate` and `npm run db:seed` restore the work. The same failure is reproduced in an automated test by dropping the `Diagrams` table while the server runs.

The migrations are undone with `npx sequelize-cli db:migrate:undo:all` under the running server, and the very first request to `http://localhost:3000/diagrams` gets the answer 500, as in figure 11.

![Answer 500](figures/11-real-500.png)

Figure 11 – Answer to GET /diagrams after a real database failure: JSON with a general message without details (code 500)

The details of the failure stay only in the console of the server and are shown in figure 12.

![Server console](figures/12-server-console.png)

Figure 12 – Console of the server after the failure: the error about the missing table RequestLogs (process output captured as text)

### 3.10 Journal and error pages

Requests are journaled in the `RequestLogs` table and security events in `AuditEvents`. The journal is mandatory. An event is written in one transaction with its action, so when the write fails the server answers 500 and the registration, login or role change does not happen. To reproduce it, rename the events table with `ALTER TABLE "AuditEvents" RENAME TO ae_off`: registration then gets 500 and no user appears in the database.

An error answer holds `error`, `code`, `message` and `requestId`. A browser gets a designed page with the name of the error, the cause, an advice and the request number. Stack traces, file paths and SQL text stay in the server console.

### 3.11 Answers to the control questions

9. How do you limit the number of simultaneously active sessions of one user?

   A JWT is stateless and the server does not remember it, so a session table is needed. In this work a login creates a family of refresh tokens, and its number goes into the access token. The number of active sessions is limited by `limits.json`, and the oldest one is closed. The token check makes sure the session is not revoked. Another approach is a `tokenVersion` counter on the user, whose increase revokes every token at once.

10. How do you protect against password guessing (brute force) at the API level?

    The protection works in layers. A rate limiter lets through at most 20 login requests per address in 15 minutes and at most 10 registrations per hour, and answers 429 with a `Retry-After` header when the limit is exceeded. After 5 failed attempts for one email the login is blocked for a set time, the `loginLockMs` setting. The answer for a wrong password and for an unknown email is the same, so nobody can find out which addresses are registered. Passwords are stored as bcrypt hashes, which are slow to compute, and the password length requirement narrows the search space. The counters live in process memory, and with several server instances they move to a shared store such as Redis. Captcha and two-factor login are added on top.

11. What happens if the JWT secret key is compromised?

    Whoever knows the key can sign a token for any user and any role, an administrator included, and the server accepts it as genuine. Tokens cannot be told apart by signature, so the only remedy is to change the key: every issued token stops passing the check at once, and users log in again. In the work the key comes from an environment variable, is not stored in the repository, and a key that is too short is refused at startup. The damage is limited by the short access token lifetime of 15 minutes. Keys with a `kid` identifier for a smooth change and the RS256 algorithm add protection: the private key signs and the public key verifies, so a service that only verifies cannot forge a token.

### 3.12 Architecture and trade-offs

A security layer is added to the layers of the second lab: the token check, the role check and the rate limiters stand as separate middleware before the controllers. Controllers do not know how a token is checked, they receive a ready user in `req.user`. This follows the dependency rule from Martin's Clean Architecture: details such as the JWT library sit in the outer layer, while the business rule "a record can be changed by its owner or an admin" is written as one function `mayChange` and is checked by a simple test.

The main trade-off concerns state. A JWT is not stored on the server, which makes scaling simpler, but a token cannot be revoked before it expires. So the lifetime is short and the role is read from the database on every request, and a deleted user loses access at once. The login attempt counters live in process memory. This is fast and simple, but with several server instances the counters are not shared. The decision is recorded in the report, and a production system would move the counters to a shared store. In Fowler's Patterns of Enterprise Application Architecture this is the usual price of choosing between simplicity and distributed state.

Sources: Martin R. Clean Architecture: A Craftsman's Guide to Software Structure and Design. Prentice Hall, 2017. Fowler M. Patterns of Enterprise Application Architecture. Addison-Wesley, 2002. Fowler M. Refactoring: Improving the Design of Existing Code, 2nd ed. Addison-Wesley, 2018.

### 3.13 Database

PostgreSQL is the main database. A local server is started with `docker compose up -d db`, and the connection string lives in the variable `DATABASE_URL` of the `.env` file. A SQLite file is only the quick mode of the automatic tests. The migrations, the seed and the server ran on a real PostgreSQL 16 in a container: registration, login, creating a diagram, the notation filter and the title search work the same as on SQLite, and the user list answers 403 to an ordinary user.

## Conclusion

DSLKit now has users with bcrypt password hashes, registration, login with a JWT token, a token-checking middleware and protected routes, including the profile of the current user. The additional role-based mechanism separates the rights of an administrator, a diagram owner and an outsider. The tests confirm both the successful scenarios and the rejections of tampered, expired and foreign tokens. The migrations, the tests and the run from scratch are verified on PostgreSQL 16. The requests are confirmed by browser screenshots and by an exchange recorded with a script. The methods now include a partial `PATCH` with the same rights as `PUT`.

## Appendix A (mandatory) Listing of user.js

{{code:part-2/lab-03-auth/src/models/user.js}}

## Appendix B (mandatory) Listing of the Users table migration

{{code:part-2/lab-03-auth/migrations/20261016000001-create-users.js}}

## Appendix C (mandatory) Listing of auth.js

{{code:part-2/lab-03-auth/src/middleware/auth.js}}

## Appendix D (mandatory) Listing of auth.controller.js

{{code:part-2/lab-03-auth/src/controllers/auth.controller.js}}

## Appendix E (mandatory) Listing of validate-auth.js

{{code:part-2/lab-03-auth/src/middleware/validate-auth.js}}

## Appendix F (mandatory) Listing of users.routes.js

{{code:part-2/lab-03-auth/src/routes/users.routes.js}}

## Appendix G (mandatory) Listing of diagrams.controller.js

{{code:part-2/lab-03-auth/src/controllers/diagrams.controller.js}}

## Appendix H (mandatory) Listing of list-query.js

{{code:part-2/lab-03-auth/src/middleware/list-query.js}}

## Appendix I (mandatory) Listing of validate.js

{{code:part-2/lab-03-auth/src/middleware/validate.js}}
