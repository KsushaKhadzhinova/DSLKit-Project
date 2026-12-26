# Payments through bePaid: integration notes and questions for support

Status: the adapter `server/src/billing/bepaid.js` is written from the public documentation (docs.bepaid.by, read on 2026-12-26) and checked with mocks only. There were no real requests, no shop is registered, there are no keys. `BILLING_ENABLED` stays `false`. Lemon Squeezy is untouched and works as before until it is replaced. Russian version: [billing-bepaid.md](billing-bepaid.md).

## How it is turned on

`BILLING_PROVIDER=bepaid` together with `BILLING_ENABLED=true` (only with the owner's permission). Variables (never commit the values):

- `BEPAID_SHOP_ID`, `BEPAID_SECRET_KEY`: shop id and secret key from the back office (Basic authentication).
- `BEPAID_PLAN_ID`: id of the subscription plan (`pln_...`), created in the back office or with `POST /plans`.
- `BEPAID_PUBLIC_KEY`: the public RSA key of the shop for checking the signature of notifications (PEM; line breaks may be written as `\n`).
- Do not set `BILLING_LIVE`: requests carry `test: true` by default. In the bePaid documentation the test mode is a flag of the request, a separate test shop is not needed.

## What the adapter does

| Interface method   | Implementation                                                                                                                                                                                                                                                                        |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createCheckout`   | `POST https://api.bepaid.by/subscriptions` with the plan, e-mail, `tracking_id` = account id, `return_url`, `notification_url`, `test`. The answer has the `redirect_url` of the payment page.                                                                                        |
| `portalUrl`        | bePaid has no page where the customer manages a subscription; the method fails (the route answers 502). Cancelling is a call of the merchant, `POST /subscriptions/{id}/cancel` (not done).                                                                                           |
| `signatureMatches` | the `Content-Signature` header: RSA signature, SHA-256, Base64, of the raw body, checked with the public key. The route reads the header name from the provider (`signatureHeader`).                                                                                                  |
| `parse`            | a successful `payment`: `activate`; a failed one: `past_due`; a successful `refund`: `refund`. A subscription by `state`: `active`, `trial`: `activate`; `failed_attempt`, `rescuing`: `past_due`; `canceled`: `cancel`; `failed`, `error`, `expired`: `expire`. The rest is ignored. |

The account id travels in `tracking_id` and comes back in notifications. Idempotency is the same as for Lemon Squeezy: the event id is the SHA-256 of the body. The mode of the event (`test`) is compared with `BILLING_LIVE` by the route.

## Not done and assumptions

- The end of the paid period was not found in notifications: `periodEnd` is empty, the Pro term is 35 days from the event (the fallback of stage 1) and is renewed by every successful payment.
- The shape of the subscription notification (`state`, `id`, `tracking_id` at the top level) comes from the examples of the documentation and is not verified.
- Cancelling by the customer needs a button on the site and a call of `cancel` (a separate step).
- Prices in BYN or USD are set in the bePaid plan, not in the code.
- Legal questions (sole proprietor or company, taxes, refunds) are for the owner.

## Questions for bePaid support

1. Who can connect: sole proprietor, company of Belarus, self-employed; is a site with an offer and a refund policy required; terms and order of connection; which acquiring banks are open to a sole proprietor.
2. Terms for subscriptions (automatic payments): is the subscription and plan service available on our tariff, does it need a separate activation, is there an extra fee.
3. Currencies: can we accept USD and EUR from cards of non-residents and in which currency is the money paid out; is a separate contract needed; the final fee for each currency and for non-resident cards.
4. Shape of subscription notifications: a full example body (`created.subscription`, a change of state, a successful and a failed payment) and the field that links a payment to a subscription (`subscription_id`?). Is the end date of the paid period in the notification.
5. Signature of notifications: confirm the `Content-Signature` header, the RSA-SHA256 algorithm and where to take the public key; is a Basic check needed in addition.
6. Test mode: is `test: true` on a live shop enough; can we get test subscription notifications with retries of failed payments; how to turn on 3-D Secure in tests.
7. Cancelling: can the customer cancel the subscription (a link in the e-mail or in a back office) or only the merchant through the API; what happens to the paid period after cancelling.
8. Refunds: a refund of a subscription payment and its effect on the subscription (does it stop automatically); time to the card; fee on a refund.
9. Retries of failed payments: the schedule, the number of attempts, the `number_payment_attempts` setting, which states arrive in notifications.
10. Payouts: schedule and minimum amount, tax documents and acts for a sole proprietor on the simplified tax system, receipts for customers.
11. Service status: are there limits for software services and subscriptions for digital goods; requirements to the payment page and to the text of the offer.
