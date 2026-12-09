# Security hardening: summary of changes

English version. Русская версия: [SECURITY-HARDENING.md](SECURITY-HARDENING.md).

- **Publishing.** `pages.yml` publishes the site from `main` only. Every GitHub Action is pinned by commit SHA, updates arrive through Dependabot.
- **Render.** The API runs with `NODE_ENV=production` and `DATABASE_PRIVATE_NETWORK=true` (the database is reached only through the private network, `ipAllowList` is empty). For an external database remove that variable and set `DATABASE_SSL=true` and `DATABASE_SSL_CA`. Seeders do not run at start: run `npm run db:seed` once in the shell of the service.
- **Headers.** The CSP is built in `tools/csp.js` and shared by the local server, `render.yaml` (services `dslkit-site` and `dslkit-web`) and the `meta` tag of the GitHub Pages build. The Google Tag Manager and Google Analytics hosts are allowed only because the tag loads after the visitor agrees. `tools/csp.test.js` checks the policy string. The service `dslkit-site` describes the public site: if it was created by hand on Render, link it to this definition or copy the headers into the dashboard.
- **Dependencies.** `course-project/app/server` and `course-project/app/client` are updated and audited in CI (`npm audit --omit=dev --audit-level=high`). Moderate findings in `sequelize-cli` (glob) and `uuid` inside `sequelize` remain: no fix exists without a downgrade.
- **Consent.** Withdrawing consent after the tag loaded sends `analytics_storage: denied`, removes every `_ga*`, `_gid` and `_gat` cookie and blocks further `dataLayer` pushes.
- **SVG.** An imported drawing is cleaned with an allowlist of elements and attributes; `url()` pointing outside in `fill`, `stroke`, `filter`, `mask`, `clip-path`, markers and `href` outside `a` links is removed.
- **Sign-in.** Failed sign-ins per address are capped (`loginFailedPerIpMax` per `loginFailedPerIpWindowMinutes`), so one address cannot lock many accounts. Registration timing no longer depends on whether the email exists, and the reset mail is sent in the background. Behind the Render proxy one proxy is trusted by default (`RENDER=true`).
- **Registration.** A taken email gets the same 201 answer as a new one, with a session of an account that does not exist: its tokens fail verification. The owner of the email just signs in as usual; the 'email taken' message is no longer returned.
- **Site address.** The server `SITE_URL` defaults to `https://dslkit.app` in production; the site pages use `dslkit.app` for the address and the mailbox instead of `dslkit.io`.
