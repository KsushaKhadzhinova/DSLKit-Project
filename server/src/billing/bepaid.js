'use strict';
const crypto = require('node:crypto');

const API = 'https://api.bepaid.by';

// Subscription states of bePaid mapped to what they mean for the plan (the rest of the code knows only five kinds).
const STATE_KINDS = {
  trial: 'activate',
  active: 'activate',
  failed_attempt: 'past_due',
  rescuing: 'past_due',
  canceled: 'cancel',
  failed: 'expire',
  error: 'expire',
  expired: 'expire',
};

// Provider interface: createCheckout, portalUrl, signatureMatches, parse (and the name of the signature header).
// Written from the public documentation of bePaid, not yet run against a real shop: see docs/billing-bepaid.md for the open questions.
function createBePaid({ shopId, secretKey, planId, publicKey, live, siteUrl, fetchImpl = fetch }) {
  const authorization = `Basic ${Buffer.from(`${shopId}:${secretKey}`).toString('base64')}`;
  const headers = { accept: 'application/json', 'content-type': 'application/json', authorization };
  return {
    name: 'bepaid',
    // The notification of bePaid carries an RSA signature of the raw body in this header.
    signatureHeader: 'content-signature',
    // The account id is the tracking id of the subscription and comes back in its notifications.
    async createCheckout({ userId, email }) {
      const body = {
        test: !live,
        plan: { id: planId },
        customer: { email },
        tracking_id: userId,
        return_url: `${siteUrl}/billing/success`,
        notification_url: `${siteUrl}/api/billing/webhook`,
      };
      const res = await fetchImpl(`${API}/subscriptions`, { method: 'POST', headers, body: JSON.stringify(body) });
      if (!res.ok) throw new Error(`provider_${res.status}`);
      const json = await res.json();
      if (typeof json.redirect_url !== 'string') throw new Error('provider_no_url');
      return json.redirect_url;
    },
    // bePaid has no page for the customer to manage a subscription; cancelling is a call of the merchant (see the open questions).
    async portalUrl() {
      throw new Error('provider_no_portal');
    },
    // RSA signature (SHA-256, Base64) of the raw body, checked with the public key from the back office of the shop.
    signatureMatches(rawBody, signature) {
      if (!Buffer.isBuffer(rawBody) || typeof signature !== 'string' || signature === '') return false;
      try {
        return crypto.verify('sha256', rawBody, publicKey, Buffer.from(signature, 'base64'));
      } catch {
        return false;
      }
    },
    // Notifications of a payment carry `transaction`, those of a subscription carry its `state` at the top.
    parse(rawBody, json) {
      const id = crypto.createHash('sha256').update(rawBody).digest('hex');
      const tx = json?.transaction;
      if (tx && typeof tx === 'object') {
        let kind = null;
        if (tx.type === 'refund' && tx.status === 'successful') kind = 'refund';
        else if (tx.type === 'payment' && tx.status === 'successful') kind = 'activate';
        else if (tx.type === 'payment' && tx.status === 'failed') kind = 'past_due';
        if (!kind) return null;
        return {
          id,
          name: `transaction_${tx.type}_${tx.status}`,
          kind,
          test: tx.test === true,
          userId: tx.tracking_id ?? null,
          subscriptionId: tx.subscription_id ? String(tx.subscription_id) : null,
          customerId: null,
          subscriptionStatus: null,
          periodEnd: null,
        };
      }
      const kind = STATE_KINDS[json?.state];
      if (!kind) return null;
      return {
        id,
        name: `subscription_${json.state}`,
        kind,
        test: json.test === true,
        userId: json.tracking_id ?? null,
        subscriptionId: json.id ? String(json.id) : null,
        customerId: null,
        subscriptionStatus: json.state,
        periodEnd: null,
      };
    },
  };
}

module.exports = { createBePaid, STATE_KINDS };
