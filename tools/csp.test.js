import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { buildCsp, stampCspMeta } from './csp.js';
import { SECURITY_HEADERS } from './server.js';

const EXPECTED =
  "default-src 'self'; script-src 'self' https://www.googletagmanager.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://www.googletagmanager.com https://www.google-analytics.com; font-src 'self'; connect-src 'self' https://api.dslkit.app https://kroki.io https://www.googletagmanager.com https://www.google-analytics.com https://region1.google-analytics.com; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

test('the policy string is exactly the reviewed one', () => {
  assert.equal(buildCsp(), EXPECTED);
});

test('scripts are limited to the site and Google Tag Manager, with no inline or eval', () => {
  const script = buildCsp()
    .split('; ')
    .find((part) => part.startsWith('script-src'));
  assert.equal(script, "script-src 'self' https://www.googletagmanager.com");
  assert.doesNotMatch(buildCsp(), /unsafe-eval|script-src[^;]*unsafe-inline|\*/);
});

test('the meta variant leaves out frame-ancestors, which a meta tag cannot carry', () => {
  assert.equal(buildCsp({ meta: true }), EXPECTED.replace("; frame-ancestors 'none'", ''));
});

test('the local server, render.yaml and the headers of every static service send the same policy', () => {
  assert.equal(SECURITY_HEADERS['Content-Security-Policy'], EXPECTED);
  const yaml = readFileSync(new URL('../render.yaml', import.meta.url), 'utf8');
  assert.ok(yaml.includes(`value: "${EXPECTED}"`));
  const site = yaml.slice(yaml.indexOf('name: dslkit-site'));
  for (const name of [
    'Strict-Transport-Security',
    'X-Frame-Options',
    'X-Content-Type-Options',
    'Referrer-Policy',
    'Permissions-Policy',
    'Cross-Origin-Opener-Policy',
  ]) {
    assert.ok(site.includes(`name: ${name}`), name);
  }
  assert.ok(site.includes('value: strict-origin-when-cross-origin'));
  assert.ok(site.includes('value: same-origin'));
  assert.equal(SECURITY_HEADERS['Permissions-Policy'], 'camera=(), microphone=(), geolocation=(), payment=()');
  assert.ok(site.includes(`value: ${SECURITY_HEADERS['Permissions-Policy']}`));
  assert.ok(site.includes('value: max-age=31536000; includeSubDomains'));
});

test('stampCspMeta adds the policy once to every page, nested ones included', () => {
  const dir = mkdtempSync(join(tmpdir(), 'csp-'));
  try {
    mkdirSync(join(dir, 'en'));
    writeFileSync(join(dir, 'index.html'), '<!doctype html><html><head lang="ru"><title>a</title></head></html>');
    writeFileSync(join(dir, 'en', 'a.html'), '<html><head><title>b</title></head></html>');
    writeFileSync(join(dir, 'robots.txt'), 'x');
    assert.equal(stampCspMeta(dir), 2);
    assert.equal(stampCspMeta(dir), 2);
    for (const file of ['index.html', 'en/a.html']) {
      const html = readFileSync(join(dir, file), 'utf8');
      assert.equal(html.split('http-equiv="Content-Security-Policy"').length, 2, file);
      assert.ok(html.includes(buildCsp({ meta: true })));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('render.yaml keeps fonts for a year and images for a day on the public site, and the front pages preload the body font', () => {
  const yaml = readFileSync(new URL('../render.yaml', import.meta.url), 'utf8');
  const site = yaml.slice(yaml.indexOf('name: dslkit-site'));
  assert.match(site, /path: \/fonts\/\*\n\s+name: Cache-Control\n\s+value: public, max-age=31536000, immutable/);
  assert.match(site, /path: \/images\/\*\n\s+name: Cache-Control\n\s+value: public, max-age=86400, stale-while-revalidate=604800/);
  const ru = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
  const en = readFileSync(new URL('../site/en/index.html', import.meta.url), 'utf8');
  assert.ok(ru.includes('rel="preload" href="fonts/inter-cyrillic-400.woff2" as="font" type="font/woff2" crossorigin'));
  assert.ok(en.includes('rel="preload" href="../fonts/inter-latin-400.woff2" as="font" type="font/woff2" crossorigin'));
  assert.ok(ru.includes('fetchpriority="high"') && en.includes('fetchpriority="high"'));
});
