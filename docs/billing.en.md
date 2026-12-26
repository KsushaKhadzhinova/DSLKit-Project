# DSLKit payments: Free + Pro

Status: server side only (stage 1) plus stage 2 step 1 (AI limits per plan). The interface (plans page, button, upgrade prompt, legal pages) comes in separate PRs. Paid features stay off: `BILLING_ENABLED` is `false` by default and every billing route answers 503 `billing_disabled`. Lemon Squeezy is used in test mode only.

The full description of the provider, limits, routes, webhook events and the owner's setup steps is in the Russian version: [billing.md](billing.md). Numbers live in `server/limits.json`.

## AI limits per plan (stage 2, step 1)

The AI proxy (`tools/ai-api.js`) receives `quotaFor(userId)` from `createApp` through `server/src/server.js`. It returns `{plan, aiPerDay, aiPerMinute}`.

- Pro account: `aiPerDayPro` (200 a day) and `aiPerMinutePro` (15 a minute).
- Free or unknown account: the environment values `AI_USER_DAILY_LIMIT` and `AI_USER_PER_MINUTE` stay.
- Without `quotaFor` (local run) nothing changes.

## Still open

Plans page, upgrade prompt, e2e, lifting the export limit for Pro. Legal pages exist as drafts (`site/terms.html`, `offer.html`, `refund.html`, `privacy.html` and the English ones in `site/en/`); the "FILL IN" places (operator, seller details, refund period, governing law) are for the owner to fill and a lawyer to check before going live.
