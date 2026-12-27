'use strict';
const crypto = require('node:crypto');
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('../src/config');
const { createBePaid } = require('../src/billing/bepaid');
const { createProvider } = require('../src/billing/provider');
const { startServer, randomSecret } = require('./helpers');

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const PUBLIC_PEM = publicKey.export({ type: 'spki', format: 'pem' });
const SHOP = { shopId: '123', secretKey: randomSecret(), planId: 'pln_test', publicKey: PUBLIC_PEM };
const sign = (raw) => crypto.sign('sha256', Buffer.from(raw), privateKey).toString('base64');
const baseEnv = { NODE_ENV: 'test', DATABASE_URL: 'postgres://h/db', JWT_SECRET: randomSecret() };
const BEPAID_ENV = {
  BILLING_ENABLED: 'true',
  BILLING_PROVIDER: 'bepaid',
  BEPAID_SHOP_ID: SHOP.shopId,
  BEPAID_SECRET_KEY: SHOP.secretKey,
  BEPAID_PLAN_ID: SHOP.planId,
  BEPAID_PUBLIC_KEY: PUBLIC_PEM.replace(/\n/g, '\\n'),
};

describe('bepaid config and provider choice', () => {
  test('the shop settings are required, the key may carry escaped line breaks, and the provider is chosen by name', () => {
    assert.throws(() => loadConfig({ ...baseEnv, BILLING_ENABLED: 'true', BILLING_PROVIDER: 'bepaid' }), /BEPAID_SHOP_ID/);
    const config = loadConfig({ ...baseEnv, ...BEPAID_ENV });
    assert.equal(config.billing.bepaid.publicKey, PUBLIC_PEM);
    assert.equal(config.billing.live, false);
    assert.equal(createProvider(config.billing, 'https://x.test').name, 'bepaid');
    assert.equal(createProvider({ ...config.billing, enabled: false }, 'https://x.test'), null);
    assert.equal(loadConfig(baseEnv).billing.bepaid.shopId, '');
  });
});

describe('bepaid adapter', () => {
  const make = (extra = {}) => createBePaid({ ...SHOP, live: false, siteUrl: 'https://dslkit.test', ...extra });

  test('a checkout creates a subscription in test mode with the account id as tracking id and gives the redirect address', async () => {
    const calls = [];
    const fetchImpl = async (url, init) => (calls.push({ url, init }), { ok: true, json: async () => ({ redirect_url: 'https://pay.example.test/x' }) });
    const url = await make({ fetchImpl }).createCheckout({ userId: 'u1', email: 'a@b.test' });
    assert.equal(url, 'https://pay.example.test/x');
    assert.equal(calls[0].url, 'https://api.bepaid.by/subscriptions');
    const body = JSON.parse(calls[0].init.body);
    assert.deepEqual([body.test, body.tracking_id, body.plan.id, body.customer.email], [true, 'u1', 'pln_test', 'a@b.test']);
    assert.equal(body.notification_url, 'https://dslkit.test/api/billing/webhook');
    assert.equal(calls[0].init.headers.authorization, `Basic ${Buffer.from(`${SHOP.shopId}:${SHOP.secretKey}`).toString('base64')}`);
    const live = [];
    await make({
      live: true,
      fetchImpl: async (u, init) => (live.push(JSON.parse(init.body)), { ok: true, json: async () => ({ redirect_url: 'r' }) }),
    }).createCheckout({ userId: 'u', email: 'e' });
    assert.equal(live[0].test, false);
  });

  test('an error of the provider or an answer without an address is an error, and there is no portal', async () => {
    await assert.rejects(make({ fetchImpl: async () => ({ ok: false, status: 422 }) }).createCheckout({ userId: 'u', email: 'e' }), /provider_422/);
    await assert.rejects(
      make({ fetchImpl: async () => ({ ok: true, json: async () => ({}) }) }).createCheckout({ userId: 'u', email: 'e' }),
      /provider_no_url/,
    );
    await assert.rejects(make().portalUrl('s'), /provider_no_portal/);
  });

  test('only a valid RSA signature of the raw body passes', () => {
    const provider = make();
    const raw = Buffer.from('{"a":1}');
    assert.equal(provider.signatureMatches(raw, sign(raw)), true);
    assert.equal(provider.signatureMatches(Buffer.from('{"a":2}'), sign(raw)), false);
    for (const bad of [undefined, '', 'not base64 at all!!', 5]) assert.equal(provider.signatureMatches(raw, bad), false);
    assert.equal(provider.signatureMatches('{"a":1}', sign(raw)), false);
    assert.equal(createBePaid({ ...SHOP, publicKey: 'broken', siteUrl: 's' }).signatureMatches(raw, sign(raw)), false);
  });

  test('payments and subscription states become the five kinds, the rest is ignored', () => {
    const provider = make();
    const parse = (json) => provider.parse(Buffer.from(JSON.stringify(json)), json);
    const tx = (type, status, extra = {}) => ({ transaction: { uid: 'x', type, status, tracking_id: 'u1', test: true, ...extra } });
    assert.deepEqual(
      [parse(tx('payment', 'successful')).kind, parse(tx('payment', 'failed')).kind, parse(tx('refund', 'successful')).kind],
      ['activate', 'past_due', 'refund'],
    );
    const paid = parse(tx('payment', 'successful', { subscription_id: 7 }));
    assert.deepEqual([paid.userId, paid.subscriptionId, paid.test, paid.name, paid.id.length], ['u1', '7', true, 'transaction_payment_successful', 64]);
    assert.equal(parse(tx('payment', 'incomplete')), null);
    assert.equal(parse({ transaction: { type: 'payment', status: 'successful' } }).test, false);
    assert.equal(parse({ transaction: { type: 'payment', status: 'successful' } }).userId, null);
    assert.equal(parse({ transaction: { type: 'payment', status: 'successful' } }).subscriptionId, null);
    const states = {
      active: 'activate',
      trial: 'activate',
      failed_attempt: 'past_due',
      rescuing: 'past_due',
      canceled: 'cancel',
      failed: 'expire',
      error: 'expire',
      expired: 'expire',
    };
    for (const [state, kind] of Object.entries(states)) assert.equal(parse({ id: 'sbs_1', state, tracking_id: 'u1' }).kind, kind, state);
    const sub = parse({ id: 'sbs_1', state: 'active', tracking_id: 'u1', test: true });
    assert.deepEqual([sub.subscriptionId, sub.userId, sub.test, sub.subscriptionStatus], ['sbs_1', 'u1', true, 'active']);
    const bare = parse({ state: 'active' });
    assert.deepEqual([bare.subscriptionId, bare.userId, bare.test], [null, null, false]);
    assert.equal(parse({ state: 'pending' }), null);
    assert.equal(parse(null), null);
  });
});

describe('webhook of bePaid through the routes', () => {
  let s;
  before(async () => {
    s = await startServer({ env: BEPAID_ENV });
  });
  after(() => s.close());

  test('the signature comes in the Content-Signature header; a payment makes the account Pro', async () => {
    const u = await s.signup();
    const raw = JSON.stringify({ transaction: { uid: 'x1', type: 'payment', status: 'successful', tracking_id: u.id, test: true } });
    const bad = await s.api('POST', '/api/billing/webhook', { raw, headers: { 'content-type': 'application/json', 'x-signature': sign(raw) } });
    assert.equal(bad.status, 401);
    const ok = await s.api('POST', '/api/billing/webhook', { raw, headers: { 'content-type': 'application/json', 'content-signature': sign(raw) } });
    assert.equal(ok.status, 200);
    assert.equal((await s.api('GET', '/api/billing/plan', { token: u.token })).body.plan, 'pro');
  });
});
