import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ENDPOINT, indexNowKey, MAX_URLS, pingIndexNow, sitemapUrls } from './indexnow.js';
import { ORIGIN } from './seo.js';

const urlset = (...paths) => `<urlset>${paths.map((path) => `<url><loc>${ORIGIN}/${path}</loc></url>`).join('')}</urlset>`;
const folder = () => mkdtempSync(join(tmpdir(), 'indexnow-'));

test('the addresses come from one sitemap or from every file of a sitemap index', () => {
  const single = folder();
  writeFileSync(join(single, 'sitemap.xml'), urlset('', 'en/'));
  assert.deepEqual(sitemapUrls(single), [`${ORIGIN}/`, `${ORIGIN}/en/`]);
  const indexed = folder();
  writeFileSync(
    join(indexed, 'sitemap.xml'),
    `<sitemapindex><sitemap><loc>${ORIGIN}/sitemap-1.xml</loc></sitemap><sitemap><loc>${ORIGIN}/sitemap-2.xml</loc></sitemap></sitemapindex>`,
  );
  writeFileSync(join(indexed, 'sitemap-1.xml'), urlset('a.html'));
  writeFileSync(join(indexed, 'sitemap-2.xml'), urlset('b.html'));
  assert.deepEqual(sitemapUrls(indexed), [`${ORIGIN}/a.html`, `${ORIGIN}/b.html`]);
});

test('the addresses are posted to the fixed IndexNow endpoint with the key and the key file location', async () => {
  const dir = folder();
  writeFileSync(join(dir, 'sitemap.xml'), urlset('', 'en/', 'pricing.html'));
  const calls = [];
  const send = async (url, init) => {
    calls.push({ url, init });
    return { status: 200 };
  };
  const results = await pingIndexNow({ dir, env: {}, config: { indexNowKey: 'abcdef12' }, send });
  assert.deepEqual(results, [{ count: 3, status: 200 }]);
  assert.equal(calls[0].url, ENDPOINT);
  assert.equal(calls[0].init.method, 'POST');
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    host: 'dslkit.app',
    key: 'abcdef12',
    keyLocation: `${ORIGIN}/abcdef12.txt`,
    urlList: [`${ORIGIN}/`, `${ORIGIN}/en/`, `${ORIGIN}/pricing.html`],
  });
});

test('the key comes from the environment first and must be 8 to 128 hex characters', () => {
  assert.equal(indexNowKey({ INDEXNOW_KEY: 'deadbeef00' }, { indexNowKey: 'abcdef12' }), 'deadbeef00');
  assert.equal(indexNowKey({}, { indexNowKey: 'abcdef12' }), 'abcdef12');
  for (const bad of ['', 'short', 'XYZXYZXYZ', 'a'.repeat(129), undefined]) assert.throws(() => indexNowKey({}, { indexNowKey: bad }), /hex/);
  assert.match(indexNowKey({}), /^[0-9a-f]{32}$/);
});

test('addresses outside the site, plain http and unexpected sitemap files are refused before any request', async () => {
  const send = async () => assert.fail('no request');
  for (const bad of ['https://evil.test/x', 'http://dslkit.app/x', 'https://dslkit.app.evil.test/']) {
    const dir = folder();
    writeFileSync(join(dir, 'sitemap.xml'), `<urlset><url><loc>${bad}</loc></url></urlset>`);
    await assert.rejects(pingIndexNow({ dir, env: {}, config: { indexNowKey: 'abcdef12' }, send }), /outside/);
  }
  const dir = folder();
  writeFileSync(join(dir, 'sitemap.xml'), `<sitemapindex><sitemap><loc>${ORIGIN}/secret.xml</loc></sitemap></sitemapindex>`);
  await assert.rejects(pingIndexNow({ dir, env: {}, config: { indexNowKey: 'abcdef12' }, send }), /Unexpected sitemap/);
});

test('an empty or oversized list is refused, and the defaults read the real config and the dist folder', async () => {
  const empty = folder();
  writeFileSync(join(empty, 'sitemap.xml'), '<urlset></urlset>');
  const config = { indexNowKey: 'abcdef12' };
  await assert.rejects(pingIndexNow({ dir: empty, env: {}, config, send: async () => assert.fail('no request') }), /Expected 1 to/);
  const big = folder();
  writeFileSync(join(big, 'sitemap.xml'), urlset(...Array.from({ length: MAX_URLS + 1 }, (_, index) => `p${index}.html`)));
  await assert.rejects(pingIndexNow({ dir: big, env: {}, config, send: async () => assert.fail('no request') }), /Expected 1 to/);
  await assert.rejects(pingIndexNow({ dir: folder() }), /ENOENT/);
});
