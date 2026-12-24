'use strict';
const { createLemonSqueezy } = require('./lemonsqueezy');

// The only place that knows which provider is used; BILLING_PROVIDER picks it.
function createProvider(billing, siteUrl, fetchImpl) {
  if (!billing.enabled) return null;
  return createLemonSqueezy({ ...billing, siteUrl, fetchImpl });
}

module.exports = { createProvider };
