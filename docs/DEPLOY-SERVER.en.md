# Deploying the editor server

Today `render.yaml` and `pages.yml` publish static files only. There is no service for `server/`, so on a site built from these files the request form ends with an error, and sign-in and password reset through the server do not work. If `/api` is proxied by a setting outside the repository, this does not apply: check `https://dslkit.app/api/health`, the expected answer is `{"status":"ok","mail":true}`; `mail:false` means `RESEND_API_KEY` is not set.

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
