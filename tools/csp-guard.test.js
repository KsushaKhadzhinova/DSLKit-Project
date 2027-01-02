import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { panelHeader, policyHosts } from './csp.js';
import { securityHeaders } from './server.js';

const SITE = new URL('../site', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
const files = walk(SITE);
const pages = files.filter((f) => f.endsWith('.html'));
const hosts = policyHosts();
// Addresses that are only links, XML namespaces or text, never loaded by the page.
const NOT_LOADED = new Set([
  'github.com',
  'schema.org',
  'www.w3.org',
  'dslkit.app',
  'x',
  'www.nalog.gov.ru',
  'pravo.by',
  'europa.eu',
  'schemas.microsoft.com',
  'schemas.openxmlformats.org',
]);
const name = (file) => relative(SITE, file).replaceAll('\\', '/');

test('the panel header is Report-Only first, and the enforcing one adds upgrade-insecure-requests', () => {
  const report = panelHeader();
  assert.equal(report.name, 'Content-Security-Policy-Report-Only');
  assert.doesNotMatch(report.value, /upgrade-insecure-requests/);
  const enforce = panelHeader({ reportOnly: false });
  assert.equal(enforce.name, 'Content-Security-Policy');
  assert.equal(enforce.value, `${report.value}; upgrade-insecure-requests`);
  assert.ok(pages.length > 30);
});

test('no page has an inline script, an inline event handler or a javascript: address', () => {
  for (const page of pages) {
    const html = readFileSync(page, 'utf8');
    // application/ld+json is data, not code, and the policy does not touch it.
    for (const [, attrs] of html.matchAll(/<script\b([^>]*)>/gi)) {
      assert.ok(/\bsrc\s*=/.test(attrs) || /application\/ld\+json/.test(attrs), `${name(page)}: inline script without a hash policy`);
    }
    assert.doesNotMatch(html, /\son[a-z]+\s*=\s*["']/i, `${name(page)}: inline event handler`);
    assert.doesNotMatch(html, /href\s*=\s*["']\s*javascript:/i, `${name(page)}: javascript: address`);
    assert.doesNotMatch(html, /<(iframe|object|embed)\b/i, `${name(page)}: frame or plugin`);
  }
});

test('every outside host that a page or a script loads is in the policy', () => {
  const loaded = [];
  for (const page of pages) {
    const html = readFileSync(page, 'utf8');
    for (const [tag] of html.matchAll(/<(?:script|img|link|source|iframe)\b[^>]*>/gi)) {
      if (/rel=["'](?:canonical|alternate)/.test(tag)) continue;
      const url = tag.match(/\b(?:src|href)\s*=\s*["'](https?:\/\/[^"']+)/i)?.[1];
      if (url) loaded.push([name(page), url]);
    }
  }
  const scripts = files.filter((f) => /\.(js|css)$/.test(f) && !name(f).startsWith('js/docs/content'));
  for (const file of scripts) {
    for (const [url] of readFileSync(file, 'utf8').matchAll(/https?:\/\/[A-Za-z0-9.-]+/g)) loaded.push([name(file), url]);
  }
  for (const [where, url] of loaded) {
    const host = new URL(url).hostname;
    if (NOT_LOADED.has(host) && !/^https:\/\/dslkit\.app\/.+\.(js|css)/.test(url)) continue;
    assert.ok(hosts.has(host) || host === 'dslkit.app', `${where}: ${host} is not in the policy (tools/csp.js)`);
  }
});

test('CSP_REPORT_ONLY switches the server to Report-Only and keeps the other headers', () => {
  const enforce = securityHeaders({});
  const report = securityHeaders({ CSP_REPORT_ONLY: '1' });
  assert.ok('Content-Security-Policy' in enforce);
  assert.ok(!('Content-Security-Policy-Report-Only' in enforce));
  assert.ok(!('Content-Security-Policy' in report));
  assert.equal(report['Content-Security-Policy-Report-Only'], panelHeader().value);
  for (const name of ['X-Content-Type-Options', 'Referrer-Policy', 'Cross-Origin-Opener-Policy']) assert.equal(report[name], enforce[name]);
  assert.equal(securityHeaders({ CSP_REPORT_ONLY: 'true' })['Content-Security-Policy-Report-Only'], panelHeader().value);
  assert.ok('Content-Security-Policy' in securityHeaders({ CSP_REPORT_ONLY: '0' }));
});

test('render-app.yaml starts in Report-Only', () => {
  const yaml = readFileSync(new URL('../render-app.yaml', import.meta.url), 'utf8');
  assert.match(yaml, /key: CSP_REPORT_ONLY\s+value: '1'/);
});

test('no page has a style element or a style attribute, and no script evaluates text', () => {
  for (const page of pages) {
    const html = readFileSync(page, 'utf8');
    assert.doesNotMatch(html, /<style\b/i, `${name(page)}: style element`);
    assert.doesNotMatch(html, /\sstyle\s*=\s*["']/i, `${name(page)}: style attribute`);
  }
  for (const file of files.filter((f) => f.endsWith('.js') && !name(f).startsWith('js/docs/content'))) {
    const code = readFileSync(file, 'utf8');
    assert.doesNotMatch(code, /\beval\s*\(|new\s+Function\s*\(|document\.write\s*\(/, `${name(file)}: eval, new Function or document.write`);
    assert.doesNotMatch(code, /setAttribute\(\s*['"]style['"]/, `${name(file)}: style set as an attribute`);
    assert.doesNotMatch(code, /setTimeout\(\s*['"`]|setInterval\(\s*['"`]/, `${name(file)}: timer with a string`);
  }
});
