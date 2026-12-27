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

Plans page, upgrade prompt, e2e, lifting the export limit for Pro. Legal pages exist as drafts (`site/terms.html`, `offer.html`, `refund.html`, `privacy.html` and the English ones in `site/en/`); the "FILL IN" places (operator, seller details, refund period, governing law) are for the owner to fill and a lawyer to check before going live.

## Monthly spending ceiling of the AI

A hard limit in money, not in requests: `AI_MONTHLY_BUDGET_USD` (5 USD per UTC calendar month by default; the documents said both 5 and 10, the smaller one is taken). The cost of every answer is counted from the tokens the provider reports (Anthropic, OpenAI-compatible, Gemini) and the price per million tokens `AI_PRICE_INPUT_USD` (default 3) and `AI_PRICE_OUTPUT_USD` (default 15); an answer without tokens is counted at its worst case. The sum, in millionths of a dollar, is kept in the table `ai_spend` (migration 013), in memory without a database. Before a request its worst case (three attempts) is reserved; after the answer the reservation is replaced by the real cost. At 80% of the month one warning goes to the log; at 100% every AI request gets 429 `budget-exhausted` with a text in Russian and English and `resetAt` (the 1st of next month); the rest of the site and `/api/ai/status` keep working. The prices and the budget on Render are set by the owner.
