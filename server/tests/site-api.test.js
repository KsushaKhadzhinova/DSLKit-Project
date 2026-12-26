'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { startServer } = require('./helpers');

test('the website client works with the real project and session API', async (t) => {
  const { createServerApi } = await import('../../site/js/storage/server-api.js');
  const { createMemoryBackend, createStorage } = await import('../../site/js/utils/storage.js');
  const server = await startServer();
  t.after(() => server.close());
  const storage = createStorage(createMemoryBackend());
  const base = `${server.base}/api`;
  // Node has no cookie jar like a browser: keep the refresh cookie by hand.
  let jar = '';
  const fetchImpl = async (url, init) => {
    const res = await fetch(url, { ...init, headers: { ...init.headers, ...(jar ? { cookie: jar } : {}) } });
    const set = res.headers.getSetCookie().find((c) => c.startsWith('dslkit_rt='));
    if (set) jar = set.split(';')[0];
    return res;
  };
  const client = createServerApi({ storage, base, fetchImpl });
  assert.equal(await client.available(), true);
  const credentials = { email: 'browser@example.test', password: 'LocalTest123', displayName: 'Browser' };
  const registered = await client.register(credentials);
  assert.deepEqual(registered, { ok: true, pending: true });
  const link = server.letters.findLast((m) => m.kind === 'confirm').link;
  const confirmed = await client.confirmEmail({ token: new URL(link).hash.replace('#token=', ''), password: credentials.password });
  assert.equal(confirmed.ok, true, JSON.stringify(confirmed));
  const created = await client.create({ title: 'HTTP check', notation: 'idef0', source: 'old', clientId: 'smoke-1' });
  assert.equal(created.ok, true, JSON.stringify(created));

  const nextPage = createServerApi({ storage, base, fetchImpl });
  const list = await nextPage.list();
  assert.equal(list.ok, true, JSON.stringify(list));
  assert.equal(list.items[0].source, 'old');
  const { id, rev } = created.project;
  const updated = await nextPage.update(id, { source: 'new', baseRev: rev });
  assert.equal(updated.ok, true, JSON.stringify(updated));
  assert.equal((await nextPage.update(id, { source: 'stale', baseRev: rev })).status, 409);
  assert.equal((await nextPage.versions(id)).items.length, 2);
  assert.equal((await nextPage.trash(id)).ok, true);
  assert.equal((await nextPage.list({ trashed: true })).items.length, 1);
  assert.equal((await nextPage.restore(id)).ok, true);

  await nextPage.logout();
  assert.equal(nextPage.signedIn(), false);
  assert.equal((await nextPage.login(credentials)).ok, true);
});
