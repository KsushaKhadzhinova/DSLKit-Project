'use strict';
// Contest B (security): optional suite, not part of `npm test`. Run: node --test tests/contest-b/
// A test is marked `todo` while the weakness is open: it asserts the SAFE behaviour, so it fails today and becomes a normal pass after the fix.
const test = require('node:test');
const assert = require('node:assert/strict');
const { projectAccess } = require('../../src/permissions');
const { readRefreshCookie } = require('../../src/cookie');
const { createRateLimiter } = require('../../src/rate-limit');
const { validateBody } = require('../../src/schema');

test(
  'B-01 a viewer member keeps viewer rights on a shared project even if the account role is editor',
  { todo: 'open: privilege escalation by global role' },
  () => {
    const user = { id: 'u1', role: 'editor' };
    const project = { ownerId: 'o1', visibility: 'shared' };
    for (const role of ['viewer', 'commenter']) {
      const access = projectAccess(user, project, { role });
      assert.equal(access.write, false, `member ${role} must not write`);
      assert.equal(access.level, role);
    }
  },
);

test('B-02 a malformed percent escape in the refresh cookie does not throw', { todo: 'open: URIError becomes HTTP 500' }, () => {
  assert.doesNotThrow(() => readRefreshCookie({ headers: { cookie: 'dslkit_rt=%E0%A4%A' } }));
});

test('B-03 the rate limit counts one IPv6 /64 network as one client', { todo: 'open: limit bypass by rotating addresses of a /64' }, () => {
  const limit = createRateLimiter(() => 0);
  const run = limit({ name: 'x', max: 2, windowMinutes: 1 });
  const results = [];
  for (const ip of ['2001:db8:1:2::1', '2001:db8:1:2::2', '2001:db8:1:2::3', '2001:db8:1:2::4']) run({ ip }, null, (err) => results.push(err));
  assert.ok(results[3], 'the fourth request from one /64 network must be limited');
});

test(
  'B-04 project title and description reject markup characters like the display name does',
  { todo: 'open: stored markup, safe only while every view uses textContent' },
  () => {
    const payload = '<img src=x onerror=alert(1)>';
    assert.throws(() => validateBody({ title: payload, notation: 'flow' }, 'projectCreate'));
    assert.throws(() => validateBody({ title: 'ok', notation: 'flow', description: payload }, 'projectCreate'));
  },
);
