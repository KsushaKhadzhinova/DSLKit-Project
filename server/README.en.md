# DSLKit editor server: accounts, roles, projects

Русская версия: [README.md](README.md). Role × action matrix: [ROLES.en.md](ROLES.en.md).

Express 5 + Sequelize + JWT. Server-side storage of diagram projects. The editor without a server works as before (the Guest role, local storage).

## Run

```powershell
cd server
npm install
copy .env.example .env   # set JWT_SECRET (at least 32 characters), optionally ADMIN_EMAIL and ADMIN_PASSWORD
npm start
npm test                 # tests and coverage thresholds
npm run lint
```

PostgreSQL is the only database: the server (`DATABASE_URL`) and the tests both run on it, there is no SQLite. For the tests set `TEST_PG_URL` (an admin connection string, e.g. a `postgres:16` container); every test server gets and drops its own database. Without `TEST_PG_URL` the tests fail at once with a clear message. A container: `docker run -d --rm -e POSTGRES_HOST_AUTH_METHOD=trust -p 127.0.0.1:55432:5432 postgres:16-alpine`.

```powershell
$env:TEST_PG_URL = "postgres://postgres:<password>@127.0.0.1:55432/postgres"; npm test
```

`.env` is never committed. All settings: `.env.example`. Limits (lengths, rates, token lifetimes): `limits.json`. The browser store limit (200 projects) lives there too as `clientProjectsMax`; the test `tests/site/projects-limit-parity.test.js` compares it with `LIMIT` in `site/js/storage/projects.js`. The server `projectsPerUser` (500, Pro 5000) is larger on purpose: it is another store (the account) and the quota tests rely on it.

## Run the website and API on one origin

Build with `npm run build` at the repository root. Set `SITE_ROOT=../dist` and `JWT_SECRET` in your local `server/.env`. Run `npm start` from `server/`. Set `DATABASE_URL` (a local PostgreSQL). Run `npm run migrate` before startup when `DB_SYNC` is disabled. Guests work in the browser. After sign-in, they can choose whether to transfer their guest projects.

## Contact requests and mail

The `request.html` form is open to guests without registration and sends `POST /api/waitlist`. Protection: a limit of 20 requests per 30 minutes per address and a hidden honeypot field `website` (a bot-filled field gets a 202 answer and nothing is stored). Resubmitting the same email does not create a second record. Only an administrator reads the list: `GET /api/waitlist`, shown in the website settings as "Contact requests".

The application is stored in the database before any mail is sent. Mail goes through a queue over the Resend HTTPS API (no SMTP ports needed). The queue sends the applicant confirmation and the owner notification separately. On a failure only the unsent message is retried with a growing delay (up to 8 attempts), and the application is never lost.

| Variable         | What it is                                                        | Where to change it                                                      | Real value                                                  |
| ---------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------- |
| `RESEND_API_KEY` | Resend API key. Empty or `change-me` keeps mail off               | local `server/.env`, service environment variables on the host (Render) | The key from the Resend dashboard (API Keys), like `re_...` |
| `MAIL_FROM`      | Sender. Defaults to `DSLKit <hello@dslkit.app>`                   | same                                                                    | An address on a domain verified in Resend                   |
| `MAIL_OWNER_TO`  | Where the new-application notice goes. Required when a key is set | same                                                                    | The owner's real mailbox                                    |

Values live only in `.env` or the environment. The repository holds names with `change-me` values only (`server/.env.example`).

## Database

The only database is PostgreSQL (`DATABASE_URL`), the same in development, tests and production. Tables: `users` (role in the `role` column), `projects`, `project_members`, `refresh_tokens` (hashes only), `request_logs` (request log: method, path without query, status, user, IP, duration). Tables: outside production they are created by `sequelize.sync()` (`DB_SYNC` defaults to `true`); in production `DB_SYNC` defaults to `false` and the schema comes from the migration: `npm run migrate` (applies `migrations/*.js` in order, tracked in `schema_migrations`, a second run does nothing). A test checks that the migration yields the same schema as the models (SQLite and PostgreSQL).

Search uses the precomputed `searchText` column (lower case and NFC computed in code), so Cyrillic and letter case do not depend on the collation of the database.

## API (prefix `/api`, errors: `{"error":{"code","message","details?"}}`)

| Method and path                                  | Access                                                                                   | Purpose                                                                                                                                                                                      |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /health`                                    | anyone                                                                                   | liveness                                                                                                                                                                                     |
| `POST /auth/register`                            | anyone                                                                                   | starts a registration without a password (email and name): the 202 answer is the same for a new and a taken address; a new one gets a confirmation link, a taken one a notice of the attempt |
| `POST /auth/confirm-email`                       | anyone                                                                                   | the link of the letter (24 hours, once) and the password chosen by the owner of the mailbox: activates the account and returns a session                                                     |
| `POST /auth/confirm-email/resend`                | anyone                                                                                   | sends the link again; the 202 answer is always the same, one letter per account in 2 minutes, rate limited                                                                                   |
| `POST /auth/login`                               | anyone                                                                                   | sign in, returns access (10 min) and refresh (7 days) tokens                                                                                                                                 |
| `POST /auth/refresh`                             | anyone                                                                                   | refresh with rotation                                                                                                                                                                        |
| `POST /auth/logout`                              | anyone                                                                                   | revoke a refresh token                                                                                                                                                                       |
| `POST /auth/password-reset/request`              | anyone                                                                                   | mail a link; the 202 answer is always the same, rate limited                                                                                                                                 |
| `POST /auth/password-reset/confirm`              | anyone                                                                                   | new password with a one-time link (30 minutes); all sessions end                                                                                                                             |
| `GET /me`                                        | signed in                                                                                | own profile                                                                                                                                                                                  |
| `DELETE /me`                                     | signed in                                                                                | delete the account and its data; body `{"password"}`                                                                                                                                         |
| `GET /projects`                                  | signed in                                                                                | list: `page`, `pageSize`, `q`, `sort`, `order`, `mine`, `visibility`                                                                                                                         |
| `POST /projects`                                 | signed in                                                                                | create                                                                                                                                                                                       |
| `GET/PATCH/DELETE /projects/:id`                 | per the matrix                                                                           | read, update, delete                                                                                                                                                                         |
| `GET /projects/:id/members`                      | owner, admin                                                                             | members and their roles                                                                                                                                                                      |
| `PUT /projects/:id/members/:userId`              | owner, admin                                                                             | change a member's role (`editor`, `commenter`, `viewer`)                                                                                                                                     |
| `DELETE /projects/:id/members/:userId`           | owner, admin; a member for themself                                                      | remove a member or leave the project                                                                                                                                                         |
| `GET/POST /projects/:id/invitations`             | owner, admin                                                                             | invitations; only an account with a confirmed email may send one, the limit of people follows the plan of the owner                                                                          |
| `DELETE /projects/:id/invitations/:invitationId` | owner, admin                                                                             | revoke an invitation                                                                                                                                                                         |
| `GET /invitations`                               | signed in                                                                                | invitations to the own email (empty while the email is unconfirmed)                                                                                                                          |
| `POST /invitations/:id/accept`, `/decline`       | the invited                                                                              | accept (the email is confirmed and equal) or decline                                                                                                                                         |
| `GET/POST /projects/:id/comments`                | any participant reads; owner, editor, commenter write                                    | comments on the canvas: on an element of the diagram (`elementId`) or on the whole diagram, a reply in a thread (`parentId`); the other participants get a letter                            |
| `PATCH/DELETE /projects/:id/comments/:commentId` | commenter and above; the author (while still allowed to comment), owner or admin deletes | `resolved` marks a thread resolved, only the author edits `body`                                                                                                                             |
| `GET /users`                                     | admin                                                                                    | users with emails, paging and search                                                                                                                                                         |
| `PATCH /users/:id`                               | admin                                                                                    | change a role (not one's own)                                                                                                                                                                |
| `POST /users/:id/unlock`                         | admin                                                                                    | clear a login lockout                                                                                                                                                                        |
| `GET /logs`                                      | admin                                                                                    | request log                                                                                                                                                                                  |

## Security

- Passwords: bcrypt (cost from `BCRYPT_ROUNDS`, at least 10 in production), 8 characters minimum, a letter and a digit, at most 72 bytes.
- Tokens: access JWT (HS256, `iss`, `aud`, 10 minutes); the refresh token is opaque and stored only as SHA-256; rotation; a retry of an old token within `refreshGraceSeconds` (30 s, a lost response) gets a fresh token, a later replay revokes every session of the user (theft); at most 10 sessions.
- Sign-in: 5 wrong passwords lock the account for 15 minutes. The counter is atomic (parallel requests cannot dodge the lock). A locked account answers like a wrong password (401), so the lock does not reveal that the account exists; an admin can unlock. Remaining risk: someone else's email can be locked by guessing, softened by per-IP limits. Per-IP limits: general traffic, login, registration, refresh.
- Input is validated strictly at the boundary (schema in `src/schema.js`): types, lengths, unknown fields rejected (no mass assignment of role or owner), search escapes `%` and `_`, SQL only through Sequelize parameters.
- Permissions are enforced on the server on every request from the role in the database (a role change applies at once). A foreign private project, a missing one and a malformed id all give the same 404.
- Parallel DELETEs of one project: one answers 204, the rest 404; trash and restore of a deleted project give 404. The member list is capped by `membersMax` (200), the version list by `versionsKept` (30).
- Email is visible only to its owner and to admins. The log never holds bodies, passwords or tokens.
- CORS only from the `CORS_ORIGINS` list (no `*`); the access token travels in the `Authorization` header (kept in memory only on the client); the refresh token is in the `dslkit_rt` cookie (HttpOnly, SameSite=Lax, Secure and `Domain=.dslkit.app` in production, path `/api/auth`; the domain is set by `COOKIE_DOMAIN`). CORS sends `Access-Control-Allow-Credentials` to listed origins only; the `Retry-After` and `X-Request-Id` headers are exposed to the browser (`Access-Control-Expose-Headers`). When an invitation letter fails, the log holds a masked address (`o***@domain`). CSRF guard for `/auth/refresh` and `/auth/logout`: a token taken from the cookie needs the header `X-Requested-With: dslkit` (else 403); with that header the refresh token is not repeated in the response body. An older client that sends the token in the body works as before; a session saved in the browser with an old token is used once and then replaced by the cookie. Headers: `nosniff`, `X-Frame-Options`, `no-store`, strict CSP.
- Known trade-offs: duplicate registration returns 409 (reveals a taken email); rate limits are shared by all instances (table `rate_limits` in PostgreSQL); set `TRUST_PROXY` (number of proxies) behind a reverse proxy, otherwise the limit is counted per proxy address.
- HTTPS: the server does not terminate TLS itself, keep it behind a TLS reverse proxy; in production it sends `Strict-Transport-Security`.
- Retention: the request log is kept `logRetentionDays` (30) days, expired refresh tokens are deleted hourly.
- `title` and `description` are stored verbatim, including `<` and `>`: the client must render them with `textContent`, never `innerHTML`.

## Quotas (SA-19, SA-22, SA-46)

- At most `projectsPerDay` (20) new projects per rolling day per account, except `admin`: 429 `daily_limit` with `Retry-After`. A retry with the same `clientId` is not counted.
- The text of projects and their versions is at most `storageBytesPerUser` (50,000,000 characters) per account: 413 `storage_quota`.
- Request body: at most `publicBodyBytes` (16 KB) on every route except `/api/projects*` and `/api/jobs*` (there `bodyBytes`, 6.2 MB): 413 `payload_too_large`.
- A `PATCH /projects/:id` that changes nothing does not raise `rev` and adds no version.
- `GET /projects` accepts `updatedSince` (ISO date) for incremental sync; answers over 1 KB are gzip-compressed when the client asks.

## API description

The full list of routes, parameters and response codes is in `server/openapi.json` (OpenAPI 3.0). The test `server/tests/openapi.test.js` checks it against the server routes. Participants (CW1): a member role is `editor`, `commenter` or `viewer` (the owner is `ownerId`), the table of rights per role is in [ROLES.en.md](ROLES.en.md); an invitation lives in `project_invitations` until accepted, revoked or expired (`invitationDays`, 14). The limit of people, waiting invitations included, is `membersPerProject` (Free, 3) and `proMembersPerProject` (Pro, 20), by the plan of the owner. The `access` column (`read`/`write`) stays for compatibility and mirrors the role. Migration 006 repeats the value rules (role, visibility, `rev >= 1`, non-empty name and title, member access) in the database itself.

Comments (CW2): table `project_comments` (migration 020); a thread is the first comment with its replies, the "resolved" mark sits on the first comment, deleting the first comment deletes its replies. The owner, editor and commenter write, the viewer only reads. Limits: `commentMax` (2000 characters), `commentsPerProject` (1000), `commentRateMax` per `commentRateWindowMinutes`. Notification: a letter to the owner and the participants except the author, at most `commentNoticeMax` (10) recipients, only to a confirmed address and at most one letter per person and project per `commentNoticeWindowMinutes` (30); `commentRateMax` is 30 per 10 minutes; a failed letter is logged and does not cancel the comment.

The password reset letter is sent in the interface language: the `language` field (`ru` or `en`, default `ru`) of `POST /api/auth/password-reset/request`; for `en` the link points to `/en/app/reset.html`.
