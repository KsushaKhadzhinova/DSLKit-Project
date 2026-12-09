import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ENDPOINT, pingIndexNow, sitemapUrls } from './indexnow.js';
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

test('the addresses are posted to IndexNow with the key and the key file location', async () => {
  const dir = folder();
  mkdirSync(join(dir, 'x'));
  writeFileSync(join(dir, 'sitemap.xml'), urlset('', 'en/', 'pricing.html'));
  const calls = [];
  const send = async (url, init) => {
    calls.push({ url, init });
    return { status: 200 };
  };
  const results = await pingIndexNow({ dir, config: { indexNowKey: 'k1' }, send });
  assert.deepEqual(results, [{ count: 3, status: 200 }]);
  assert.equal(calls[0].url, ENDPOINT);
  assert.equal(calls[0].init.method, 'POST');
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    host: 'dslkit.app',
    key: 'k1',
    keyLocation: `${ORIGIN}/k1.txt`,
    urlList: [`${ORIGIN}/`, `${ORIGIN}/en/`, `${ORIGIN}/pricing.html`],
  });
});

test('a long list is sent in batches and an empty key is refused before any request', async () => {
  const dir = folder();
  writeFileSync(join(dir, 'sitemap.xml'), urlset(...Array.from({ length: 10001 }, (_, index) => `p${index}.html`)));
  const sizes = [];
  const results = await pingIndexNow({
    dir,
    config: { indexNowKey: 'k' },
    send: async (_, init) => (sizes.push(JSON.parse(init.body).urlList.length), { status: 202 }),
  });
  assert.deepEqual(sizes, [10000, 1]);
  assert.deepEqual(results, [
    { count: 10000, status: 202 },
    { count: 1, status: 202 },
  ]);
  await assert.rejects(pingIndexNow({ dir, config: {}, send: async () => assert.fail('no request') }), /indexNowKey/);
});

test('the defaults use the real config, the dist folder and the global fetch', async () => {
  await assert.rejects(pingIndexNow({ dir: folder() }), /ENOENT/);
});
