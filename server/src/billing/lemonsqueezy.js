'use strict';
const crypto = require('node:crypto');

const API = 'https://api.lemonsqueezy.com/v1';

// Event names of the provider mapped to what they mean for the plan (the rest of the code knows only these five).
const KINDS = {
  subscription_created: 'activate',
  subscription_resumed: 'activate',
  subscription_unpaused: 'activate',
  subscription_payment_success: 'activate',
  subscription_payment_recovered: 'activate',
  subscription_updated: 'sync',
  subscription_cancelled: 'cancel',
  subscription_payment_failed: 'past_due',
  subscription_expired: 'expire',
  subscription_paused: 'expire',
  subscription_payment_refunded: 'refund',
  order_refunded: 'refund',
};

// subscription_updated carries the state of the subscription itself.
const STATUS_KINDS = {
  active: 'activate',
  on_trial: 'activate',
  cancelled: 'cancel',
  past_due: 'past_due',
  unpaid: 'past_due',
  expired: 'expire',
  paused: 'expire',
};

// Provider interface: createCheckout, portalUrl, signatureMatches, parse. Another provider (Paddle) implements the same four.
function createLemonSqueezy({ apiKey, storeId, variantId, webhookSecret, live, siteUrl, fetchImpl = fetch }) {
  const headers = { accept: 'application/vnd.api+json', 'content-type': 'application/vnd.api+json', authorization: `Bearer ${apiKey}` };
  async function call(path, init) {
    const res = await fetchImpl(`${API}${path}`, { ...init, headers });
    if (!res.ok) throw new Error(`provider_${res.status}`);
    return res.json();
  }
  return {
    name: 'lemonsqueezy',
    signatureHeader: 'x-signature',
    // The account id travels in custom data and comes back in every webhook of the subscription.
    async createCheckout({ userId, email }) {
      const body = {
        data: {
          type: 'checkouts',
          attributes: {
            test_mode: !live,
            checkout_data: { email, custom: { user_id: userId } },
            product_options: { redirect_url: `${siteUrl}/billing/success` },
          },
          relationships: { store: { data: { type: 'stores', id: String(storeId) } }, variant: { data: { type: 'variants', id: String(variantId) } } },
        },
      };
      const json = await call('/checkouts', { method: 'POST', body: JSON.stringify(body) });
      return json.data.attributes.url;
    },
    async portalUrl(subscriptionId) {
      const json = await call(`/subscriptions/${encodeURIComponent(subscriptionId)}`, { method: 'GET' });
      return json.data.attributes.urls.customer_portal;
    },
    // HMAC-SHA256 of the raw body with the signing secret, compared in constant time.
    signatureMatches(rawBody, signature) {
      if (!Buffer.isBuffer(rawBody) || typeof signature !== 'string' || !/^[0-9a-f]{64}$/i.test(signature)) return false;
      const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest();
      return crypto.timingSafeEqual(expected, Buffer.from(signature, 'hex'));
    },
    // The provider repeats the same body on a retry, so its hash is the id of the event.
    parse(rawBody, json) {
      const name = json?.meta?.event_name;
      let kind = KINDS[name];
      if (kind === 'sync') kind = STATUS_KINDS[json.data?.attributes?.status];
      if (!kind) return null;
      const attrs = json.data?.attributes ?? {};
      const type = json.data?.type;
      const date = (v) => (v ? new Date(v) : null);
      const end = date(attrs.ends_at) ?? date(attrs.renews_at);
      return {
        id: crypto.createHash('sha256').update(rawBody).digest('hex'),
        name,
        kind,
        test: json.meta.test_mode === true,
        userId: json.meta.custom_data?.user_id ?? null,
        subscriptionId:
          type === 'subscriptions' ? String(json.data.id) : type === 'subscription-invoices' && attrs.subscription_id ? String(attrs.subscription_id) : null,
        customerId: attrs.customer_id ? String(attrs.customer_id) : null,
        subscriptionStatus: attrs.status ?? null,
        periodEnd: end && !Number.isNaN(end.getTime()) ? end : null,
      };
    },
  };
}

module.exports = { createLemonSqueezy, KINDS };
