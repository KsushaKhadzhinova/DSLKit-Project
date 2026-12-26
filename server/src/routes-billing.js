'use strict';
const express = require('express');
const { HttpError, conflict } = require('./errors');
const { effectivePlan, limitsFor } = require('./plans');

const DAY = 86_400_000;
const disabled = () => new HttpError(503, 'billing_disabled', 'Payments are not available yet');
const providerFailed = () => new HttpError(502, 'billing_provider_error', 'The payment service did not answer, try again later');

// A plan that was paid keeps working a little past the period end, so a late renewal webhook does not cut it off.
const GRACE_DAYS = 3;

function billingRoutes({ config, db, authenticate, limit, now, provider, logger }) {
  const router = express.Router();
  const { limits, billing } = config;
  const view = (user) => {
    const plan = effectivePlan(user, now());
    return {
      plan,
      status: user.planStatus,
      until: plan === 'pro' ? user.planUntil : null,
      billingEnabled: billing.enabled,
      limits: limitsFor(limits, plan),
      canManage: Boolean(user.billingSubscriptionId),
    };
  };

  const userLimit = limit({ name: 'billing', max: limits.billingRateMax, windowMinutes: limits.billingRateWindowMinutes });
  router.get('/billing/plan', userLimit, authenticate, (req, res) => res.json(view(req.user)));

  router.post('/billing/checkout', userLimit, authenticate, async (req, res) => {
    if (!provider) throw disabled();
    if (effectivePlan(req.user, now()) === 'pro') throw conflict('already_pro', 'The Pro plan is already active');
    try {
      res.json({ url: await provider.createCheckout({ userId: req.user.id, email: req.user.email }) });
    } catch (err) {
      logger.error(`billing checkout failed: ${err.message}`);
      throw providerFailed();
    }
  });

  router.get('/billing/portal', userLimit, authenticate, async (req, res) => {
    if (!provider) throw disabled();
    if (!req.user.billingSubscriptionId) throw conflict('no_subscription', 'There is no subscription to manage');
    try {
      res.json({ url: await provider.portalUrl(req.user.billingSubscriptionId) });
    } catch (err) {
      logger.error(`billing portal failed: ${err.message}`);
      throw providerFailed();
    }
  });

  async function apply(event, transaction) {
    const { User } = db;
    let user = null;
    if (event.subscriptionId) user = await User.findOne({ where: { billingSubscriptionId: event.subscriptionId }, transaction });
    if (!user && event.userId) user = await User.findByPk(event.userId, { transaction });
    if (!user) return null;
    const at = now();
    const patch = {};
    if (event.customerId) patch.billingCustomerId = event.customerId;
    if (event.subscriptionId) patch.billingSubscriptionId = event.subscriptionId;
    if (event.kind === 'activate') {
      patch.plan = 'pro';
      patch.planStatus = 'active';
      const keep = user.planUntil && user.planUntil.getTime() > at ? user.planUntil : null;
      patch.planUntil = event.periodEnd ? new Date(event.periodEnd.getTime() + GRACE_DAYS * DAY) : (keep ?? new Date(at + 35 * DAY));
    } else if (event.kind === 'cancel') {
      // Paid time is not taken back: the plan runs to the end of the period.
      patch.planStatus = 'cancelled';
      if (event.periodEnd) patch.planUntil = event.periodEnd;
    } else if (event.kind === 'past_due') {
      patch.planStatus = 'past_due';
    } else {
      // expire and refund: back to Free at once.
      patch.plan = 'free';
      patch.planStatus = event.kind === 'refund' ? 'refunded' : 'expired';
      patch.planUntil = null;
    }
    await user.update(patch, { transaction });
    return user;
  }

  const hookLimit = limit({ name: 'billing-hook', max: limits.billingWebhookRateMax, windowMinutes: limits.billingWebhookRateWindowMinutes });
  // Needs the raw body for the signature, which app.js keeps in req.rawBody for this path only.
  router.post('/billing/webhook', hookLimit, async (req, res) => {
    if (!provider) throw disabled();
    if (!provider.signatureMatches(req.rawBody, req.get(provider.signatureHeader))) throw new HttpError(401, 'bad_signature', 'Signature is not valid');
    const event = provider.parse(req.rawBody, req.body);
    // Events that mean nothing for the plan are accepted so the provider stops retrying them.
    if (!event) return res.json({ received: true, ignored: true });
    // A test event must not change a live account and the other way round.
    if (event.test === billing.live) throw new HttpError(409, 'mode_mismatch', 'Event mode does not match the server mode');
    const duplicate = await db.transaction(async (transaction) => {
      if (await db.BillingEvent.findByPk(event.id, { transaction })) return true;
      const user = await apply(event, transaction);
      await db.BillingEvent.create({ id: event.id, type: event.name, userId: user?.id ?? null }, { transaction });
      return false;
    });
    // Only the event name and the id of the account are logged, never an address or a card detail.
    logger.info(`billing event ${event.name}${duplicate ? ' (repeat)' : ''}`);
    return res.json({ received: true, duplicate });
  });
  return router;
}

module.exports = { billingRoutes, GRACE_DAYS };
