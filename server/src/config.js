'use strict';
const defaultLimits = require('../limits.json');

// Config errors carry only a variable name and a fixed reason, so they are safe to print.
class ConfigError extends Error {
  name = 'ConfigError';
  variable = '';
}

const fail = (name, why) => {
  const error = new ConfigError(`${name}: ${why}`);
  error.variable = name;
  throw error;
};

const parseInteger = (name, raw, fallback, min, max) => {
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) fail(name, `must be an integer from ${min} to ${max}`);
  return n;
};

// Only the known site domains may be put into the cookie: the value comes from this list, not from the environment text.
const COOKIE_DOMAINS = ['.dslkit.app', 'dslkit.app'];
function cookieDomain(requested, production) {
  if (!requested) return production ? COOKIE_DOMAINS[0] : '';
  const known = COOKIE_DOMAINS.find((d) => d === requested);
  if (!known) fail('COOKIE_DOMAIN', `must be one of ${COOKIE_DOMAINS.join(', ')} or empty`);
  return known;
}

// Reads the environment once and refuses to start with a weak or missing setup.
function loadConfig(env, limitsOverride = {}) {
  const production = env.NODE_ENV === 'production';
  const dialect = env.DB_DIALECT || 'sqlite';
  if (!['sqlite', 'postgres'].includes(dialect)) fail('DB_DIALECT', 'must be sqlite or postgres');
  if (dialect === 'postgres' && !env.DATABASE_URL) fail('DATABASE_URL', 'is required for postgres');

  const jwtSecret = env.JWT_SECRET || '';
  if (jwtSecret.length < 32) fail('JWT_SECRET', 'must be at least 32 characters');

  const bcryptRounds = parseInteger('BCRYPT_ROUNDS', env.BCRYPT_ROUNDS, 12, 4, 15);
  if (production && bcryptRounds < 10) fail('BCRYPT_ROUNDS', 'must be at least 10 in production');

  const corsOrigins = (env.CORS_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  if (corsOrigins.some((o) => o === '*' || o === 'null')) fail('CORS_ORIGINS', 'must be an explicit list, no wildcard');

  const siteUrl = (env.SITE_URL || (production ? 'https://dslkit.app' : 'http://localhost:5173')).replace(/\/+$/, '');
  if (!/^https?:\/\/[^\s/]+(\/[^\s]*)?$/.test(siteUrl)) fail('SITE_URL', 'must be an http or https address');

  // Payments are off unless BILLING_ENABLED=true; they run in the provider's test mode unless BILLING_LIVE=true.
  const billing = {
    enabled: env.BILLING_ENABLED === 'true',
    live: env.BILLING_LIVE === 'true',
    provider: env.BILLING_PROVIDER || 'lemonsqueezy',
    apiKey: env.LEMONSQUEEZY_API_KEY || '',
    storeId: env.LEMONSQUEEZY_STORE_ID || '',
    variantId: env.LEMONSQUEEZY_VARIANT_ID || '',
    webhookSecret: env.LEMONSQUEEZY_WEBHOOK_SECRET || '',
    // bePaid (local acquiring for Belarus): the shop, its secret key, the plan of the subscription, the public key for notifications.
    bepaid: {
      shopId: env.BEPAID_SHOP_ID || '',
      secretKey: env.BEPAID_SECRET_KEY || '',
      planId: env.BEPAID_PLAN_ID || '',
      publicKey: (env.BEPAID_PUBLIC_KEY || '').replace(/\\n/g, '\n'),
    },
  };
  if (billing.enabled) {
    if (!['lemonsqueezy', 'bepaid'].includes(billing.provider)) fail('BILLING_PROVIDER', 'must be lemonsqueezy or bepaid');
    const bepaid = billing.provider === 'bepaid';
    for (const [name, value] of bepaid
      ? [
          ['BEPAID_SHOP_ID', billing.bepaid.shopId],
          ['BEPAID_SECRET_KEY', billing.bepaid.secretKey],
          ['BEPAID_PLAN_ID', billing.bepaid.planId],
          ['BEPAID_PUBLIC_KEY', billing.bepaid.publicKey],
        ]
      : [
          ['LEMONSQUEEZY_API_KEY', billing.apiKey],
          ['LEMONSQUEEZY_STORE_ID', billing.storeId],
          ['LEMONSQUEEZY_VARIANT_ID', billing.variantId],
        ])
      if (!value) fail(name, 'is required when BILLING_ENABLED=true');
    if (!bepaid && billing.webhookSecret.length < 16) fail('LEMONSQUEEZY_WEBHOOK_SECRET', 'must be at least 16 characters when BILLING_ENABLED=true');
  }

  return {
    billing,
    production,
    siteUrl,
    port: parseInteger('PORT', env.PORT, 4100, 0, 65535),
    host: env.HOST || '127.0.0.1',
    dialect,
    storage: env.DB_STORAGE || './data/dslkit.sqlite',
    databaseUrl: env.DATABASE_URL || '',
    // Outside production tables may be created by sync(); production must use `npm run migrate`.
    dbSync: env.DB_SYNC === undefined || env.DB_SYNC === '' ? !production : env.DB_SYNC === 'true',
    jwtSecret,
    bcryptRounds,
    corsOrigins,
    // Cookie Domain: the site and the API are on sibling hosts of one domain, so the cookie is shared between them.
    cookieDomain: cookieDomain(env.COOKIE_DOMAIN, production),
    trustProxy: parseInteger('TRUST_PROXY', env.TRUST_PROXY, env.RENDER === 'true' ? 1 : 0, 0, 10),
    limits: { ...defaultLimits, ...limitsOverride },
  };
}

module.exports = { loadConfig, ConfigError };
