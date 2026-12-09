import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { curlCommand, ENDPOINT, indexNowKey, indexNowPayload, MAX_URLS, sitemapUrls } from './indexnow.js';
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

test('the payload holds the host, the key, the key file location and the site addresses, and nothing is sent', () => {
  const dir = folder();
  writeFileSync(join(dir, 'sitemap.xml'), urlset('', 'en/', 'pricing.html'));
  assert.deepEqual(indexNowPayload({ dir, env: {}, config: { indexNowKey: 'abcdef12' } }), {
    host: 'dslkit.app',
    key: 'abcdef12',
    keyLocation: `${ORIGIN}/abcdef12.txt`,
    urlList: [`${ORIGIN}/`, `${ORIGIN}/en/`, `${ORIGIN}/pricing.html`],
  });
  assert.equal(curlCommand(), `curl -fsS -X POST ${ENDPOINT} -H 'Content-Type: application/json' --data @payload.json`);
  assert.match(curlCommand('x.json'), /@x\.json$/);
});

test('the key comes from the environment first and must be 8 to 128 hex characters', () => {
  assert.equal(indexNowKey({ INDEXNOW_KEY: 'deadbeef00' }, { indexNowKey: 'abcdef12' }), 'deadbeef00');
  assert.equal(indexNowKey({}, { indexNowKey: 'abcdef12' }), 'abcdef12');
  for (const bad of ['', 'short', 'XYZXYZXYZ', 'a'.repeat(129), undefined]) assert.throws(() => indexNowKey({}, { indexNowKey: bad }), /hex/);
  assert.match(indexNowKey({}), /^[0-9a-f]{32}$/);
});

test('addresses outside the site, plain http and unexpected sitemap files are refused before any request', async () => {
  for (const bad of ['https://evil.test/x', 'http://dslkit.app/x', 'https://dslkit.app.evil.test/']) {
    const dir = folder();
    writeFileSync(join(dir, 'sitemap.xml'), `<urlset><url><loc>${bad}</loc></url></urlset>`);
    assert.throws(() => indexNowPayload({ dir, env: {}, config: { indexNowKey: 'abcdef12' } }), /outside/);
  }
  const dir = folder();
  writeFileSync(join(dir, 'sitemap.xml'), `<sitemapindex><sitemap><loc>${ORIGIN}/secret.xml</loc></sitemap></sitemapindex>`);
  assert.throws(() => indexNowPayload({ dir, env: {}, config: { indexNowKey: 'abcdef12' } }), /Unexpected sitemap/);
});

test('an empty or oversized list is refused, and the defaults read the real config and the dist folder', async () => {
  const empty = folder();
  writeFileSync(join(empty, 'sitemap.xml'), '<urlset></urlset>');
  const config = { indexNowKey: 'abcdef12' };
  assert.throws(() => indexNowPayload({ dir: empty, env: {}, config }), /Expected 1 to/);
  const big = folder();
  writeFileSync(join(big, 'sitemap.xml'), urlset(...Array.from({ length: MAX_URLS + 1 }, (_, index) => `p${index}.html`)));
  assert.throws(() => indexNowPayload({ dir: big, env: {}, config }), /Expected 1 to/);
  assert.throws(() => indexNowPayload({ dir: folder() }), /ENOENT/);
});
