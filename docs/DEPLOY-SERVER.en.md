# Deploying the editor server

Today `render.yaml` and `pages.yml` publish static files only. There is no service for `server/`, so on a site built from these files the request form ends with an error, and sign-in and password reset through the server do not work. If `/api` is proxied by a setting outside the repository, this does not apply: check `https://api.dslkit.app/api/health` (`dslkit.app/api/health` is a static file and does not count), the expected answer is `{"status":"ok","mail":true}`; `mail:false` means `RESEND_API_KEY` is not set.

Prepared: a commented-out `dslkit-app` service at the end of `render.yaml`. It serves the site and the API from one address, so the CSP `connect-src 'self'` needs no change. Nothing is deployed.

## What the owner confirms and does

1. Choose the hosting of the site: Render (the `dslkit-app` service) instead of `dslkit-site` or GitHub Pages. GitHub Pages cannot run the server.
2. Create a separate PostgreSQL database. The course project database `dslkit-db` does not fit: the table names clash. The free Render plan gives one database for a limited time, so a cost or another provider is possible.
3. Uncomment the `dslkit-app` block in `render.yaml` and sync the Blueprint in the Render dashboard.
4. Enter `DATABASE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `RESEND_API_KEY`, `MAIL_OWNER_TO` in the dashboard. They go neither into the repository nor into a chat.
5. Verify the sender domain in Resend (`hello@dslkit.app` by default). Without `RESEND_API_KEY` no password reset or application letter is sent, and the server warns about it at start, `/api/health` reports `mail:false`, and in production a password reset request answers 503 `mail_unavailable` instead of a false 202 (SA-33).
6. Decide whether the AI is wanted on the server. The provider key is paid. With a key only people signed in to a server account can use the AI; `AI_ALLOWED_HOSTS` is needed.
7. Point the DNS of `dslkit.app` to the new service.
8. After the start check: `/api/health`, registration, sign-in, saving a project, the request form, the password reset letter, account deletion.
9. Restrict access to the GTM container and use no custom HTML tags: the refresh token is in the `localStorage` of the same origin (SA-04). Moving it to an HttpOnly cookie needs client changes and is deferred; meanwhile the risk is reduced: the refresh retry window is 30 s, at most 10 sessions, and the CSP allows only the listed Google hosts.

Not verified: building and running this block on Render, migrations on the hosted PostgreSQL, a TLS connection to an external database.

## Neon backup

Checked on 19.12.2026 with GET requests: `https://api.dslkit.app/api/health` returns `{"status":"ok","mail":true}`, so the server runs and mail is configured.

1. Automatic protection: Neon keeps change history (point-in-time restore); the depth depends on the plan and is shown in Neon Console, Project settings, Storage. The owner checks it and extends it if needed (a paid feature: not enabled without asking).
2. Manual copy before a risky migration, weekly and before a release, from the owner's machine (the connection string comes from the Neon panel and never goes to the repository or chat):

```powershell
pg_dump --format=custom --no-owner --file dslkit-$(Get-Date -Format yyyy-MM-dd).dump "$env:DSLKIT_DATABASE_URL"
```

3. Keep the file outside the repository (a private disk or encrypted cloud storage). Dumps never go to the repository: they hold password hashes and e-mails.
4. Before a migration that drops or renames columns, create a Neon branch from the current state (Branches, Create branch): an instant copy without moving data.

## Restore

Option A, point in time (faster): Neon Console, Branches, Restore, pick a moment before the failure. Neon keeps the previous state in a backup branch, so the action is reversible. The connection string of the main branch does not change.

Option B, from a dump into a new empty database: create a branch or project, then

```powershell
pg_restore --no-owner --clean --if-exists --dbname "$env:DSLKIT_NEW_DATABASE_URL" dslkit-2026-12-19.dump
```

and put the new string into `DATABASE_URL` of the service in the Render panel (owner), then restart the service.

After any restore check: `/api/health`, sign-in, the project list, the user count in `/api/admin`.

## Render release rollback

1. Render Dashboard, the service, Events (or Deploys): find the last good deploy.
2. Press Rollback on it: Render starts the old build without rebuilding. Auto-deploy is paused until a new deploy is made or it is turned on again.
3. If a migration already changed the schema, rolling back the code without the database may break the service: Neon first (section above), then code. Write migrations in `server/migrations` so that the old code works with the new schema (add, do not drop).
   Migrations run once per deploy through `preDeployCommand` (`render-app.yaml`), not at every start, so several instances never race.
4. After the rollback check `/api/health` and sign-in; then fix the cause in a new small PR instead of reverting `main` by hand.

## Restore to a staging database

Checking a copy without risk to the live database: the dump is restored not into the live database but into a separate Neon branch or project (staging).

1. In Neon create a branch `restore-check` (or a separate project) and take its connection string from the panel; it never goes to chat or the repository.
2. Restore the latest dump with `pg_restore` from the "Restore" section, Option B, using the staging string.
3. Start the server locally or on a Render staging service with `DATABASE_URL` pointing to the `restore-check` branch.
4. Run the post-restore check (next section).
5. Delete the `restore-check` branch and keep the dump file in storage outside the repository.

## Post-restore check

1. `GET /api/health` answers `{"status":"ok", ...}`: the process runs.
2. `GET /api/ready` answers `{"status":"ready","database":"ok"}`: the database is reachable. Code 503 with `"database":"down"` means the server cannot reach the database.
3. Sign-in of an existing account, the project list, and the user count in `/api/admin` match the expected values.

## Monthly restore check

Once a month (on the 1st) the owner runs a restore-check: takes a fresh dump, restores it to staging (section "Restore to a staging database"), goes through the "Post-restore check" and records the date and result in a log outside the repository. If a step fails, fixing the backup takes priority over a new release. No secrets go into the log.

## What the owner does in the panels

- Neon: check the history depth, extend it if wanted (paid), keep the connection string only in panels.
- Render: Rollback and Manual Deploy, variable values (`DATABASE_URL`, `JWT_SECRET`, `RESEND_API_KEY`, `ADMIN_*`). The agent neither reads nor changes them.
- Cloudflare: header rules for `dslkit.app`, DNS, cache (see `docs/audit/SERVER-HEADERS-2026-12-19.md`, a local document).
- T024 (headers): on 2027-01-01 `dslkit.app` sends HSTS, X-Frame-Options, Referrer-Policy, Permissions-Policy, but no `Content-Security-Policy` and no `Cross-Origin-Opener-Policy`, although `render.yaml` (service `dslkit-site`) sets them. Owner: in Render open dslkit-site, Settings, Headers, compare with `render.yaml` (Blueprint sync) and run Manual Deploy; then purge the Cloudflare cache (Purge Everything) and check `curl -sI https://dslkit.app/`. If Cloudflare strips or overrides the headers, add a Transform Rule with the CSP and COOP from `tools/csp.js`. The API (`api.dslkit.app`) now also sends COOP, CORP and Permissions-Policy.
- GitHub: ruleset and Actions secrets.

## Plans, no paid feature enabled

- T024.2, rate limit at the edge: a Cloudflare rate-limiting rule on `/api/auth/*` and `/api/waitlist` (one rule on the free plan). The server limit already exists (`server/src/rate-limit.js`): counters live in PostgreSQL (table `rate_limits`, migration 017, atomic upsert), so they are shared by all server instances; the hourly purge removes expired windows. The edge rule only adds protection. The owner enables it.
- T024.3, monitoring: an external ping of `https://api.dslkit.app/api/health` every 5 minutes (free UptimeRobot or Better Stack) with e-mail to the owner. Treat `mail:false` as an alarm. Do not use `dslkit.app/api/health`: it is a static file.
