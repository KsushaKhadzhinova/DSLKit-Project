import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initSecurity } from '../../site/js/components/security.js';
import { initServerAdmin } from '../../site/js/components/server-admin.js';
import { createAccountStore } from '../../site/js/storage/accounts.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

test('server admin can page requests, sees failures and renders the data as text', async () => {
  const { window } = new JSDOM(readFileSync('site/en/app/settings.html', 'utf8'), { url: 'https://dslkit.example.test/en/app/settings.html' });
  const doc = window.document;
  const storage = createStorage(createMemoryBackend());
  const account = createAccountStore({ storage, crypto: globalThis.crypto });
  const user = { id: 'admin-id', email: 'admin@example.test', displayName: 'Admin', role: 'admin' };
  const empty = new JSDOM('<main></main>');
  assert.equal(initServerAdmin({ root: empty.window.document, storage }), null);
  empty.window.close();
  assert.equal(initServerAdmin({ root: doc, storage }), null);
  account.adoptServerUser({ user: { ...user, role: 'user' } });
  assert.equal(initServerAdmin({ root: doc, storage }), null);
  account.adoptServerUser({ user });
  storage.set('server.session', { refreshToken: 'token', user });
  let unavailable = false;
  window.fetch = async (url) => {
    const { pathname, searchParams } = new URL(url, window.location.href);
    if (pathname === '/api/auth/refresh') {
      return Response.json({ user, refreshToken: 'rotated', accessToken: 'access', expiresIn: 600 });
    }
    const page = searchParams.get('page');
    if (unavailable) return Response.json({ error: { code: 'unavailable' } }, { status: 503 });
    return Response.json({
      items: [{ createdAt: '2026-12-06', name: `Page ${page}`, email: 'a@example.test', notation: 'uml', team: 1, comment: '<img>' }],
      total: 2,
      pageSize: 1,
    });
  };
  initSecurity({ root: doc, storage });
  assert.equal(doc.querySelector('[data-security-user]').hidden, true);
  assert.equal(doc.querySelector('[data-security-server]').hidden, false);
  const panel = initServerAdmin({ root: doc, storage });
  const list = panel.querySelector('[data-admin-list="waitlist"]');
  const get = (marker) => list.querySelector(`[data-admin-${marker}]`);
  const click = async (button) => {
    button.click();
    for (let retries = 0; button.disabled && retries < 50; retries += 1) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  };
  const row = list.querySelector('tbody');
  await click(get('refresh'));
  assert.match(row.textContent, /Page 1/);
  assert.match(row.textContent, /<img>/);
  assert.equal(row.querySelector('img'), null);
  get('next').click();
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.match(row.textContent, /Page 2/);
  get('previous').click();
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.match(row.textContent, /Page 1/);
  unavailable = true;
  await click(get('refresh'));
  assert.match(list.querySelector('[role="status"]').textContent, /unavailable/);
  assert.equal(row.children.length, 0);
  window.close();
});
