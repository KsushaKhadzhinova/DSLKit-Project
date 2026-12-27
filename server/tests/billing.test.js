'use strict';
const crypto = require('node:crypto');
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('../src/config');
const { effectivePlan, limitsFor } = require('../src/plans');
const { startServer, validProject, randomSecret } = require('./helpers');

const SECRET = randomSecret();
const PAYMENT_TEST_SETUP = {
  BILLING_ENABLED: 'true',
  LEMONSQUEEZY_API_KEY: randomSecret(),
  LEMONSQUEEZY_STORE_ID: '11',
  LEMONSQUEEZY_VARIANT_ID: '22',
  LEMONSQUEEZY_WEBHOOK_SECRET: SECRET,
};
const baseEnv = { NODE_ENV: 'test', DATABASE_URL: 'postgres://h/db', JWT_SECRET: randomSecret() };

describe('billing config', () => {
  test('payments are off by default and in test mode', () => {
    const c = loadConfig(baseEnv);
    assert.equal(c.billing.enabled, false);
    assert.equal(c.billing.live, false);
  });
  test('enabling payments without keys, or with another provider, is refused', () => {
    assert.throws(() => loadConfig({ ...baseEnv, BILLING_ENABLED: 'true' }), /LEMONSQUEEZY_API_KEY/);
    assert.throws(() => loadConfig({ ...baseEnv, ...PAYMENT_TEST_SETUP, LEMONSQUEEZY_WEBHOOK_SECRET: 'short' }), /LEMONSQUEEZY_WEBHOOK_SECRET/);
    assert.throws(() => loadConfig({ ...baseEnv, ...PAYMENT_TEST_SETUP, BILLING_PROVIDER: 'other' }), /BILLING_PROVIDER/);
    assert.equal(loadConfig({ ...baseEnv, ...PAYMENT_TEST_SETUP, BILLING_LIVE: 'true' }).billing.live, true);
  });
});

describe('plans', () => {
  const at = Date.now();
  test('pro counts only while paid for', () => {
    assert.equal(effectivePlan({ plan: 'free' }, at), 'free');
    assert.equal(effectivePlan({ plan: 'pro', planUntil: null }, at), 'pro');
    assert.equal(effectivePlan({ plan: 'pro', planUntil: new Date(at + 1000) }, at), 'pro');
    assert.equal(effectivePlan({ plan: 'pro', planUntil: new Date(at - 1000) }, at), 'free');
  });
  test('limits come from the config', () => {
    const l = loadConfig(baseEnv).limits;
    assert.equal(limitsFor(l, 'free').aiPerDay, 20);
    assert.equal(limitsFor(l, 'free').aiPerMinute, 5);
    assert.ok(limitsFor(l, 'pro').aiPerDay > 20);
    assert.ok(limitsFor(l, 'pro').projectsPerDay > limitsFor(l, 'free').projectsPerDay);
  });
});

describe('billing off', () => {
  let s;
  before(async () => {
    s = await startServer();
  });
  after(() => s.close());
  test('plan is free, checkout, portal and webhook answer 503', async () => {
    const u = await s.signup();
    const plan = await s.api('GET', '/api/billing/plan', { token: u.token });
    assert.equal(plan.body.plan, 'free');
    assert.equal(plan.body.billingEnabled, false);
    assert.equal(plan.body.limits.aiPerDay, 20);
    assert.equal((await s.api('POST', '/api/billing/checkout', { token: u.token })).body.error.code, 'billing_disabled');
    assert.equal((await s.api('GET', '/api/billing/portal', { token: u.token })).status, 503);
    assert.equal((await s.api('POST', '/api/billing/webhook', { body: {} })).status, 503);
    assert.equal((await s.api('GET', '/api/billing/plan')).status, 401);
  });

  test('the plan route is rate limited like the others', async () => {
    const l = await startServer({ limits: { billingRateMax: 2 } });
    try {
      const u = await l.signup();
      const get = () => l.api('GET', '/api/billing/plan', { token: u.token });
      assert.equal((await get()).status, 200);
      assert.equal((await get()).status, 200);
      assert.equal((await get()).status, 429);
    } finally {
      await l.close();
    }
  });
});

describe('checkout and portal', () => {
  let s;
  let calls;
  let fail;
  before(async () => {
    calls = [];
    fail = false;
    const billingFetch = async (url, init) => {
      calls.push({ url, init });
      if (fail) return { ok: false, status: 500, json: async () => ({}) };
      const body = url.endsWith('/checkouts')
        ? { data: { attributes: { url: 'https://pay.example.test/c/1' } } }
        : { data: { attributes: { urls: { customer_portal: 'https://pay.example.test/portal' } } } };
      return { ok: true, status: 200, json: async () => body };
    };
    s = await startServer({ env: PAYMENT_TEST_SETUP, billingFetch });
  });
  after(() => s.close());

  test('checkout sends the account id and the test flag, and returns the link', async () => {
    const u = await s.signup();
    const res = await s.api('POST', '/api/billing/checkout', { token: u.token });
    assert.equal(res.body.url, 'https://pay.example.test/c/1');
    const sent = JSON.parse(calls.at(-1).init.body);
    assert.equal(sent.data.attributes.test_mode, true);
    assert.equal(sent.data.attributes.checkout_data.custom.user_id, u.id);
    assert.equal(sent.data.relationships.variant.data.id, '22');
  });
  test('a provider failure is a clean 502 without details', async () => {
    const u = await s.signup();
    fail = true;
    const res = await s.api('POST', '/api/billing/checkout', { token: u.token });
    assert.equal(res.status, 502);
    assert.equal(res.body.error.code, 'billing_provider_error');
    await s.db.User.update({ billingSubscriptionId: '77' }, { where: { id: u.id } });
    assert.equal((await s.api('GET', '/api/billing/portal', { token: u.token })).status, 502);
    fail = false;
  });
  test('portal needs a subscription; an active Pro cannot buy again', async () => {
    const u = await s.signup();
    assert.equal((await s.api('GET', '/api/billing/portal', { token: u.token })).body.error.code, 'no_subscription');
    await s.db.User.update({ plan: 'pro', billingSubscriptionId: '78' }, { where: { id: u.id } });
    assert.equal((await s.api('POST', '/api/billing/checkout', { token: u.token })).body.error.code, 'already_pro');
    const portal = await s.api('GET', '/api/billing/portal', { token: u.token });
    assert.equal(portal.body.url, 'https://pay.example.test/portal');
    assert.equal(calls.at(-1).url.endsWith('/subscriptions/78'), true);
    assert.equal((await s.api('GET', '/api/billing/plan', { token: u.token })).body.canManage, true);
  });
});

describe('webhook', () => {
  let s;
  before(async () => {
    s = await startServer({ env: PAYMENT_TEST_SETUP });
  });
  after(() => s.close());

  const sign = (raw) => crypto.createHmac('sha256', SECRET).update(raw).digest('hex');
  const sid = (userId) => `s-${userId.slice(0, 8)}`;
  const subscription = (name, userId, attrs = {}, extra = {}) => ({
    meta: { event_name: name, test_mode: true, custom_data: { user_id: userId }, ...extra },
    data: {
      type: 'subscriptions',
      id: sid(userId),
      attributes: { customer_id: 9, status: 'active', renews_at: '2027-02-01T00:00:00Z', ends_at: null, ...attrs },
    },
  });
  const send = (payload, { signature, raw = JSON.stringify(payload) } = {}) =>
    s.api('POST', '/api/billing/webhook', {
      raw,
      headers: { 'content-type': 'application/json', 'x-signature': signature ?? sign(raw) },
    });
  const planOf = async (u) => (await s.api('GET', '/api/billing/plan', { token: u.token })).body;

  test('a wrong, missing or malformed signature is refused and changes nothing', async () => {
    const u = await s.signup();
    const payload = subscription('subscription_created', u.id);
    assert.equal((await send(payload, { signature: 'a'.repeat(64) })).status, 401);
    assert.equal((await send(payload, { signature: 'zz' })).status, 401);
    const raw = JSON.stringify(payload);
    const res = await s.api('POST', '/api/billing/webhook', { raw, headers: { 'content-type': 'application/json' } });
    assert.equal(res.status, 401);
    assert.equal((await planOf(u)).plan, 'free');
  });

  test('a signed creation makes the account Pro; a repeat of the same body is not applied twice', async () => {
    const u = await s.signup();
    const payload = subscription('subscription_created', u.id);
    const first = await send(payload);
    assert.equal(first.status, 200);
    assert.equal(first.body.duplicate, false);
    const plan = await planOf(u);
    assert.equal(plan.plan, 'pro');
    assert.equal(plan.status, 'active');
    assert.equal(plan.canManage, true);
    // cancel by hand in the database, then the repeat must not undo it
    await s.db.User.update({ plan: 'free' }, { where: { id: u.id } });
    assert.equal((await send(payload)).body.duplicate, true);
    assert.equal((await planOf(u)).plan, 'free');
  });

  test('cancel keeps Pro to the end of the period, expire and refund return to Free', async () => {
    const u = await s.signup();
    await send(subscription('subscription_created', u.id));
    await send(subscription('subscription_cancelled', u.id, { status: 'cancelled', ends_at: '2027-03-01T00:00:00Z' }));
    let plan = await planOf(u);
    assert.deepEqual([plan.plan, plan.status], ['pro', 'cancelled']);
    await send(subscription('subscription_expired', u.id, { status: 'expired' }));
    plan = await planOf(u);
    assert.deepEqual([plan.plan, plan.status, plan.until], ['free', 'expired', null]);

    const v = await s.signup();
    await send(subscription('subscription_created', v.id));
    const refund = {
      meta: { event_name: 'subscription_payment_refunded', test_mode: true, custom_data: {} },
      data: { type: 'subscription-invoices', id: '1', attributes: { subscription_id: sid(v.id) } },
    };
    await send(refund);
    assert.deepEqual([(await planOf(v)).plan, (await planOf(v)).status], ['free', 'refunded']);
  });

  test('renewal extends the period; a failed payment marks past_due but keeps the plan', async () => {
    const u = await s.signup();
    await send(subscription('subscription_created', u.id));
    const invoice = (name) => ({
      meta: { event_name: name, test_mode: true, custom_data: {} },
      data: { type: 'subscription-invoices', id: String(Math.random()), attributes: { subscription_id: sid(u.id) } },
    });
    await send(invoice('subscription_payment_failed'));
    assert.deepEqual([(await planOf(u)).plan, (await planOf(u)).status], ['pro', 'past_due']);
    await send(invoice('subscription_payment_success'));
    assert.equal((await planOf(u)).status, 'active');
    await send(subscription('subscription_updated', u.id, { status: 'past_due' }));
    assert.equal((await planOf(u)).status, 'past_due');
    await send(subscription('subscription_updated', u.id, { status: 'active', renews_at: '2028-01-01T00:00:00Z' }));
    assert.ok(new Date((await planOf(u)).until).getUTCFullYear() >= 2028);
  });

  test('a first payment without a period gets a bounded plan, not an endless one', async () => {
    const u = await s.signup();
    await send({
      meta: { event_name: 'subscription_payment_success', test_mode: true, custom_data: { user_id: u.id } },
      data: { type: 'subscription-invoices', id: '2', attributes: { subscription_id: 'solo-600' } },
    });
    const plan = await planOf(u);
    assert.equal(plan.plan, 'pro');
    assert.ok(plan.until);
  });

  test('unrelated events, live events in test mode and unknown accounts are handled quietly', async () => {
    const u = await s.signup();
    assert.equal(
      (await send({ meta: { event_name: 'order_created', test_mode: true }, data: { type: 'orders', id: '1', attributes: {} } })).body.ignored,
      true,
    );
    assert.equal((await send(subscription('subscription_updated', u.id, { status: 'weird' }))).body.ignored, true);
    const live = await send(subscription('subscription_created', u.id, {}, { test_mode: false }));
    assert.equal(live.status, 409);
    assert.equal((await planOf(u)).plan, 'free');
    const unknown = await send(subscription('subscription_created', crypto.randomUUID(), { customer_id: null }, {}));
    assert.equal(unknown.status, 200);
    const bad = await send({ meta: { event_name: 'order_refunded', test_mode: true }, data: { type: 'orders', id: '3' } });
    assert.equal(bad.status, 200);
  });
});

describe('webhook rate limit', () => {
  test('requests over the limit answer 429, signed or not', async () => {
    const s = await startServer({ env: PAYMENT_TEST_SETUP, limits: { billingWebhookRateMax: 2 } });
    try {
      const post = () => s.api('POST', '/api/billing/webhook', { body: {} });
      assert.equal((await post()).status, 401);
      assert.equal((await post()).status, 401);
      const res = await post();
      assert.equal(res.status, 429);
      assert.equal(res.body.error.code, 'rate_limited');
    } finally {
      await s.close();
    }
  });
});

describe('limits by plan', () => {
  let s;
  before(async () => {
    s = await startServer({
      limits: { projectsPerDay: 1, proProjectsPerDay: 3, projectsPerUser: 2, proProjectsPerUser: 4, storageBytesPerUser: 400, proStorageBytesPerUser: 4000 },
    });
    s.clock.now = Date.now();
  });
  after(() => s.close());
  const create = (u, over) => s.api('POST', '/api/projects', { token: u.token, body: validProject(over) });

  test('Free is stopped by the daily limit, Pro goes further, an expired Pro is Free again', async () => {
    const u = await s.signup();
    assert.equal((await create(u)).status, 201);
    assert.equal((await create(u)).body.error.code, 'daily_limit');
    await s.db.User.update({ plan: 'pro', planUntil: new Date(s.clock.now + 86_400_000) }, { where: { id: u.id } });
    assert.equal((await create(u)).status, 201);
    assert.equal((await create(u)).status, 201);
    assert.equal((await create(u)).body.error.code, 'daily_limit');
    await s.db.User.update({ planUntil: new Date(s.clock.now - 1000) }, { where: { id: u.id } });
    assert.equal((await create(u)).body.error.code, 'project_limit');
  });

  test('the total number of diagrams and the storage follow the plan', async () => {
    const u = await s.signup();
    const big = 'x'.repeat(250);
    assert.equal((await create(u, { source: big })).status, 413);
    await s.db.User.update({ plan: 'pro' }, { where: { id: u.id } });
    assert.equal((await create(u, { source: big })).status, 201);
  });

  test('confirmed tells whether the account has confirmed its email (the AI needs it)', async () => {
    const u = await s.signup();
    assert.equal(await s.confirmed(u.id), true);
    await s.db.User.update({ emailVerifiedAt: null }, { where: { id: u.id } });
    assert.equal(await s.confirmed(u.id), false);
    assert.equal(await s.confirmed(crypto.randomUUID()), false);
  });

  test('quotaFor gives the AI limits of the plan', async () => {
    const u = await s.signup();
    assert.deepEqual(await s.quotaFor(u.id), { plan: 'free', aiPerDay: 20, aiPerMinute: 5 });
    await s.db.User.update({ plan: 'pro' }, { where: { id: u.id } });
    assert.equal((await s.quotaFor(u.id)).plan, 'pro');
    assert.equal(await s.quotaFor(crypto.randomUUID()), null);
  });
});
