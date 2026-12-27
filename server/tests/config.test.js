'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig, ConfigError } = require('../src/config');
const { randomSecret } = require('./helpers');

const base = () => ({ NODE_ENV: 'test', DATABASE_URL: 'postgres://h/db', JWT_SECRET: randomSecret() });

test('loads defaults', () => {
  const c = loadConfig(base());
  assert.equal(c.databaseUrl, 'postgres://h/db');
  assert.equal(c.port, 4100);
  assert.deepEqual(c.corsOrigins, []);
  assert.equal(c.limits.loginMaxAttempts, 5);
});

test('rejects a missing or short JWT secret', () => {
  assert.throws(() => loadConfig({ ...base(), JWT_SECRET: '' }), /JWT_SECRET/);
  assert.throws(() => loadConfig({ ...base(), JWT_SECRET: 'short' }), /JWT_SECRET/);
});

test('refuses to start without DATABASE_URL: PostgreSQL is the only database', () => {
  const { DATABASE_URL, ...rest } = base();
  assert.equal(DATABASE_URL, 'postgres://h/db');
  assert.throws(() => loadConfig(rest), /DATABASE_URL/);
  // The old switches no longer select another engine, also in production.
  assert.throws(() => loadConfig({ ...rest, NODE_ENV: 'production', DB_DIALECT: 'sqlite', DB_STORAGE: './x.sqlite', BCRYPT_ROUNDS: '12' }), /DATABASE_URL/);
});

test('bcrypt cost is bounded and strict in production', () => {
  assert.throws(() => loadConfig({ ...base(), BCRYPT_ROUNDS: '3' }), /BCRYPT_ROUNDS/);
  assert.throws(() => loadConfig({ ...base(), BCRYPT_ROUNDS: 'x' }), /BCRYPT_ROUNDS/);
  assert.throws(() => loadConfig({ ...base(), NODE_ENV: 'production', BCRYPT_ROUNDS: '8' }), /BCRYPT_ROUNDS/);
  assert.equal(loadConfig({ ...base(), NODE_ENV: 'production', BCRYPT_ROUNDS: '12' }).bcryptRounds, 12);
});

test('CORS origins are parsed, trimmed, and a wildcard is refused', () => {
  assert.deepEqual(loadConfig({ ...base(), CORS_ORIGINS: ' http://a.test , http://b.test ' }).corsOrigins, ['http://a.test', 'http://b.test']);
  assert.throws(() => loadConfig({ ...base(), CORS_ORIGINS: '*' }), /CORS_ORIGINS/);
});

test('port must be a valid number', () => {
  assert.throws(() => loadConfig({ ...base(), PORT: '70000' }), /PORT/);
  assert.equal(loadConfig({ ...base(), PORT: '0' }).port, 0);
});

test('tables are synced automatically outside production only, unless DB_SYNC says otherwise', () => {
  assert.equal(loadConfig(base()).dbSync, true);
  assert.equal(loadConfig({ ...base(), NODE_ENV: 'production', BCRYPT_ROUNDS: '12' }).dbSync, false);
  assert.equal(loadConfig({ ...base(), DB_SYNC: 'false' }).dbSync, false);
  assert.equal(loadConfig({ ...base(), NODE_ENV: 'production', DB_SYNC: 'true' }).dbSync, true);
});

test('a bad config raises a ConfigError that names the variable only', () => {
  assert.throws(
    () => loadConfig({ DATABASE_URL: 'postgres://h/db', JWT_SECRET: 'short' }),
    (err) => err instanceof ConfigError && /^JWT_SECRET: /.test(err.message),
  );
});

test('the proxy count defaults to one on Render and to none elsewhere, and TRUST_PROXY overrides both', () => {
  assert.equal(loadConfig(base()).trustProxy, 0);
  assert.equal(loadConfig({ ...base(), RENDER: 'true' }).trustProxy, 1);
  assert.equal(loadConfig({ ...base(), RENDER: 'true', TRUST_PROXY: '2' }).trustProxy, 2);
  assert.equal(loadConfig({ ...base(), RENDER: 'true', TRUST_PROXY: '0' }).trustProxy, 0);
});

test('the site address defaults to the public site in production and to the local one elsewhere', () => {
  const db = { DATABASE_URL: 'postgres://h/db', JWT_SECRET: randomSecret() };
  assert.equal(loadConfig({ ...db, NODE_ENV: 'production' }).siteUrl, 'https://dslkit.app');
  assert.equal(loadConfig({ ...db, NODE_ENV: 'test' }).siteUrl, 'http://localhost:5173');
  assert.equal(loadConfig({ ...db, NODE_ENV: 'production', SITE_URL: 'https://example.test/' }).siteUrl, 'https://example.test');
});

test('the cookie domain must be a known site domain', () => {
  const base = { NODE_ENV: 'test', DATABASE_URL: 'postgres://h/db', JWT_SECRET: 'x'.repeat(40) };
  assert.equal(loadConfig(base).cookieDomain, '');
  assert.equal(loadConfig({ ...base, NODE_ENV: 'production' }).cookieDomain, '.dslkit.app');
  assert.equal(loadConfig({ ...base, COOKIE_DOMAIN: 'dslkit.app' }).cookieDomain, 'dslkit.app');
  assert.throws(() => loadConfig({ ...base, COOKIE_DOMAIN: 'evil.example' }), /COOKIE_DOMAIN/);
});
