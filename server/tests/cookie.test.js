'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, strongPassword, uniqueEmail } = require('./helpers');

const MARK = { 'x-requested-with': 'dslkit' };
const cookieOf = (res) => res.headers.getSetCookie().find((c) => c.startsWith('dslkit_rt='));
const pair = (c) => c.split(';')[0];

async function register(s, headers = {}) {
  const email = uniqueEmail('cookie');
  const registered = await s.api('POST', '/api/auth/register', { headers, body: { email, displayName: 'Cookie' } });
  assert.equal(registered.status, 202);
  const res = await s.api('POST', '/api/auth/confirm-email', { headers, body: { token: s.confirmToken(email), password: strongPassword() } });
  return { res, email };
}

test('the refresh token is set as an HttpOnly cookie and kept out of the body for a cookie client', async () => {
  const plain = await startServer();
  try {
    const { res } = await register(plain, MARK);
    assert.equal(res.status, 200);
    assert.equal(res.body.refreshToken, undefined);
    const cookie = cookieOf(res);
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Lax/);
    assert.match(cookie, /Path=\/api\/auth/);
    assert.doesNotMatch(cookie, /Secure|Domain/);
    const old = await register(plain);
    assert.equal(typeof old.res.body.refreshToken, 'string');
  } finally {
    await plain.close();
  }
});

test('refresh and logout work from the cookie and need the custom header', async () => {
  const s = await startServer();
  try {
    const { res } = await register(s, MARK);
    const jar = pair(cookieOf(res));
    const noHeader = await s.api('POST', '/api/auth/refresh', { headers: { cookie: jar }, body: {} });
    assert.equal(noHeader.status, 403);
    const noHeaderOut = await s.api('POST', '/api/auth/logout', { headers: { cookie: jar }, body: {} });
    assert.equal(noHeaderOut.status, 403);
    const next = await s.api('POST', '/api/auth/refresh', { headers: { ...MARK, cookie: `a=1; ${jar}` }, body: {} });
    assert.equal(next.status, 200);
    assert.equal(next.body.refreshToken, undefined);
    assert.notEqual(pair(cookieOf(next)), jar);
    const out = await s.api('POST', '/api/auth/logout', { headers: { ...MARK, cookie: pair(cookieOf(next)) }, body: {} });
    assert.equal(out.status, 204);
    assert.match(cookieOf(out), /Max-Age=0/);
    const again = await s.api('POST', '/api/auth/refresh', { headers: { ...MARK, cookie: pair(cookieOf(next)) }, body: {} });
    assert.equal(again.status, 401);
    assert.match(cookieOf(again), /Max-Age=0/);
    const none = await s.api('POST', '/api/auth/refresh', { headers: MARK, body: {} });
    assert.equal(none.status, 401);
    assert.match(cookieOf(none), /Max-Age=0/);
    assert.equal((await s.api('POST', '/api/auth/logout', { headers: MARK, body: {} })).status, 204);
  } finally {
    await s.close();
  }
});

test('a production cookie is Secure and carries the domain; CORS allows credentials for listed origins only', async () => {
  const { loadConfig } = require('../src/config');
  const { setRefreshCookie } = require('../src/cookie');
  const config = loadConfig({ NODE_ENV: 'production', JWT_SECRET: 'p'.repeat(40), BCRYPT_ROUNDS: '10', DATABASE_URL: 'postgres://h/db', DB_SYNC: 'true' });
  assert.equal(config.cookieDomain, '.dslkit.app');
  const sent = [];
  setRefreshCookie({ append: (_n, v) => sent.push(v) }, config, 'tok');
  assert.match(sent[0], /; Secure/);
  assert.match(sent[0], /Domain=\.dslkit\.app/);
  const s = await startServer({ env: { CORS_ORIGINS: 'https://dslkit.app' } });
  try {
    const ok = await fetch(`${s.base}/api/health`, { headers: { origin: 'https://dslkit.app' } });
    assert.equal(ok.headers.get('access-control-allow-credentials'), 'true');
    const other = await fetch(`${s.base}/api/health`, { headers: { origin: 'https://evil.example' } });
    assert.equal(other.headers.get('access-control-allow-credentials'), null);
    const pre = await fetch(`${s.base}/api/auth/refresh`, {
      method: 'OPTIONS',
      headers: { origin: 'https://dslkit.app', 'access-control-request-method': 'POST' },
    });
    assert.match(pre.headers.get('access-control-allow-headers'), /X-Requested-With/);
  } finally {
    await s.close();
  }
});

test('a broken percent-escape in the refresh cookie gives 401 on refresh and 204 on logout (B-02)', async () => {
  const s = await startServer();
  try {
    const headers = { ...MARK, cookie: 'dslkit_rt=%E0%A4%A' };
    const refresh = await s.api('POST', '/api/auth/refresh', { headers, body: {} });
    assert.equal(refresh.status, 401);
    const out = await s.api('POST', '/api/auth/logout', { headers, body: {} });
    assert.equal(out.status, 204);
  } finally {
    await s.close();
  }
});
