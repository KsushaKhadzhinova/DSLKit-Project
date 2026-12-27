'use strict';
const { createLemonSqueezy } = require('./lemonsqueezy');
const { createBePaid } = require('./bepaid');

// The only place that knows which provider is used; BILLING_PROVIDER picks it.
function createProvider(billing, siteUrl, fetchImpl) {
  if (!billing.enabled) return null;
  if (billing.provider === 'bepaid') return createBePaid({ ...billing.bepaid, live: billing.live, siteUrl, fetchImpl });
  return createLemonSqueezy({ ...billing, siteUrl, fetchImpl });
}

module.exports = { createProvider };
