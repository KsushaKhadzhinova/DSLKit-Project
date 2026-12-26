# DSLKit payments: Free + Pro

Status: server side only (stage 1) plus stage 2 step 1 (AI limits per plan). The interface (plans page, button, upgrade prompt, legal pages) comes in separate PRs. Paid features stay off: `BILLING_ENABLED` is `false` by default and every billing route answers 503 `billing_disabled`. Lemon Squeezy is used in test mode only.

The full description of the provider, limits, routes, webhook events and the owner's setup steps is in the Russian version: [billing.md](billing.md). Numbers live in `server/limits.json`.

## AI limits per plan (stage 2, step 1)

The AI proxy (`tools/ai-api.js`) receives `quotaFor(userId)` from `createApp` through `server/src/server.js`. It returns `{plan, aiPerDay, aiPerMinute}`.

- Pro account: `aiPerDayPro` (200 a day) and `aiPerMinutePro` (15 a minute).
- Free or unknown account: the environment values `AI_USER_DAILY_LIMIT` and `AI_USER_PER_MINUTE` stay.
- Without `quotaFor` (local run) nothing changes.

## Storefront

The price guideline is 5 USD a month. The yearly price is TO FILL IN: the old docs said 48 USD and the site said 36 USD, there is no price in the code or in `limits.json`, so the owner decides. The pages `site/pricing.html` (ru and en) and the pricing section of the home page show only Free and "Pro soon"; the quota numbers equal `server/limits.json` (checked by `labs/05-javascript-interactivity/pricing-showcase.test.js`). Team, Enterprise, the student plan, EUR and BYN prices and the tax calculator are removed: the code has only Free and Pro and nothing can be bought yet.

## Still open

Plans page, upgrade prompt, legal pages, e2e, lifting the export limit for Pro.
