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

{{answers}}
1. How do authentication and authorization differ?

   –
2. What parts does a JWT have?

   –
3. Why are passwords hashed?

   –
4. Where is a token safer on the client?

   –
5. How is an administrator route protected?

   –
6. How is logout done with JWT?

   –
7. What is wrong with localStorage?

   –
8. How do refresh tokens work?

   –
9. How can the number of active sessions of a user be limited?

   A session table is needed because the server does not remember the token itself. A login creates a family of refresh tokens, and its number goes into the access token. The number of active sessions is limited by `limits.json`, and the oldest one is closed. The token check rejects a revoked session at once.
10. How can an API be protected against password guessing?

   The defence has layers. A rate limiter allows 20 login requests per address in 15 minutes and answers 429 with `Retry-After`. After five failures the pair of client address and email is locked for 15 minutes. A wrong password and an unknown email get one answer. Passwords are stored as slow hashes, and the second factor stops a login by password alone.
11. What happens if the JWT secret key leaks?

   The holder of the key can sign a token for any user, and the server accepts it. The only remedy is a new key, after which every issued token fails. The key is read from the environment, is not stored in the repository, and a short key is refused at startup. The damage is limited by the 15 minute lifetime of the access token, and rights are read from the database.
12. How is a temporary lock done?

   –
13. Which header carries a token?

   –
14. How does a token expire?

   –
15. Can a token be revoked early?

   –
16. Sessions or JWT?

   –
{{/answers}}

## Conclusion

DSLKit has password hashes, access and refresh tokens, protected routes, roles, a mandatory journal and described errors. The migrations, tests and a run from scratch are verified on PostgreSQL 16.

## Appendix A (mandatory) User model

{{code:part-2/lab-03-auth/src/models/user.js}}

## Appendix B (mandatory) Token check

{{code:part-2/lab-03-auth/src/middleware/auth.js}}

## Appendix C (mandatory) Login controller

{{code:part-2/lab-03-auth/src/controllers/auth.controller.js}}

## Appendix D (mandatory) Shared transaction

{{code:part-2/lab-03-auth/src/transaction.js}}

## Appendix E (mandatory) Error handler

{{code:part-2/lab-03-auth/src/middleware/error-handler.js}}
