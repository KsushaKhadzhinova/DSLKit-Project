import { NOTATION_KEYS } from '../site/js/notations/index.js';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { CONFIG, isIndexed, langOf, ORIGIN, pairOf, robotsTxt, sitemapFiles, sitemapXml, stampPage, stampSeo, urlOf } from './seo.js';

const head = (extra = '') =>
  `<!doctype html><html lang="ru"><head><title>Тест &amp; страница – DSLKit</title>\n    <meta\n      name="description"\n      content="Описание &quot;страницы&quot;"\n    />\n    <meta name="theme-color" content="#2563eb" />\n    <meta name="theme-color" content="#2563eb" />\n    <link rel="canonical" href="https://dslkit.io/old.html" />\n    <meta property="og:title" content="old" />\n    <meta name="robots" content="noindex" />\n    ${extra}</head><body></body></html>`;
const parse = (html) => new JSDOM(html).window.document;

test('addresses, languages and pairs follow the layout of the site', () => {
  assert.equal(urlOf('index.html'), `${ORIGIN}/`);
  assert.equal(urlOf('en/index.html'), `${ORIGIN}/en/`);
  assert.equal(urlOf('app/docs.html'), `${ORIGIN}/app/docs.html`);
  assert.equal(langOf('en/privacy.html'), 'en');
  assert.equal(langOf('privacy.html'), 'ru');
  assert.equal(pairOf('privacy.html'), 'en/privacy.html');
  assert.equal(pairOf('en/privacy.html'), 'privacy.html');
  assert.equal(isIndexed('en/app/editor.html'), true);
  assert.equal(isIndexed('app/login.html'), false);
});

test('an indexed page gets canonical, hreflang, Open Graph, Twitter, robots and JSON-LD, and old copies are replaced', () => {
  const document = parse(stampPage(head(), 'privacy.html'));
  assert.equal(document.title, 'Тест & страница – DSLKit');
  assert.equal(document.querySelectorAll('link[rel="canonical"]').length, 1);
  assert.equal(document.querySelector('link[rel="canonical"]').href, `${ORIGIN}/privacy.html`);
  const hreflang = Object.fromEntries([...document.querySelectorAll('link[hreflang]')].map((node) => [node.getAttribute('hreflang'), node.href]));
  assert.deepEqual(hreflang, { ru: `${ORIGIN}/privacy.html`, en: `${ORIGIN}/en/privacy.html`, 'x-default': `${ORIGIN}/en/privacy.html` });
  assert.equal(document.querySelectorAll('meta[name="robots"]').length, 1);
  assert.match(document.querySelector('meta[name="robots"]').content, /^index/);
  assert.equal(document.querySelector('meta[property="og:title"]').content, 'Тест & страница – DSLKit');
  assert.equal(document.querySelector('meta[property="og:description"]').content, 'Описание "страницы"');
  assert.equal(document.querySelector('meta[property="og:locale"]').content, 'ru_RU');
  assert.equal(document.querySelector('meta[property="og:locale:alternate"]').content, 'en_US');
  assert.equal(document.querySelector('meta[property="og:image"]').content, `${ORIGIN}/images/og-image.png`);
  assert.equal(document.querySelector('meta[name="twitter:card"]').content, 'summary_large_image');
  assert.equal(document.querySelectorAll('meta[name="theme-color"]').length, 1);
  assert.equal(document.querySelector('link[rel="manifest"]').getAttribute('href'), '/manifest.webmanifest');
  const data = JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent);
  assert.deepEqual(
    data['@graph'].map((item) => item['@type']),
    ['BreadcrumbList'],
  );
  assert.equal(data['@graph'][0].itemListElement[1].name, 'Тест & страница');
  const again = stampPage(stampPage(head(), 'privacy.html'), 'privacy.html');
  assert.equal(again, stampPage(head(), 'privacy.html'), 'stamping twice gives the same page');
});

test('the home pages get Organization and WebSite, the editor gets SoftwareApplication and its own title, English pages use English values', () => {
  const home = JSON.parse(parse(stampPage(head(), 'en/index.html')).querySelector('script[type="application/ld+json"]').textContent);
  assert.deepEqual(
    home['@graph'].map((item) => item['@type']),
    ['Organization', 'WebSite', 'SoftwareApplication'],
  );
  assert.equal(home['@graph'][1].inLanguage, 'en');
  assert.equal(home['@graph'][1].url, `${ORIGIN}/en/`);
  const editor = parse(stampPage(head('<link rel="manifest" href="../manifest.webmanifest" />'), 'app/editor.html'));
  assert.equal(editor.title, 'Онлайн-редактор диаграмм: UML, BPMN, ER, IDEF0 – DSLKit');
  assert.match(editor.querySelector('meta[name="description"]').content, /DSL/);
  assert.equal(editor.querySelectorAll('link[rel="manifest"]').length, 1);
  const types = JSON.parse(editor.querySelector('script[type="application/ld+json"]').textContent)['@graph'].map((item) => item['@type']);
  assert.deepEqual(types, ['BreadcrumbList', 'SoftwareApplication']);
  const english = parse(stampPage(head(), 'en/app/editor.html'));
  assert.equal(english.title, 'Online UML and BPMN diagram editor, diagram as code – DSLKit');
  assert.equal(english.querySelector('link[rel="manifest"]').getAttribute('href'), '/en/manifest.webmanifest');
  assert.equal(english.querySelector('meta[property="og:locale"]').content, 'en_US');
  assert.equal(english.querySelector('link[rel="canonical"]').href, `${ORIGIN}/en/app/editor.html`);
});

test('the error page is noindex and names no canonical address', () => {
  const document = parse(stampPage(head(), '404.html'));
  assert.equal(document.querySelector('meta[name="robots"]').content, 'noindex');
  assert.equal(document.querySelector('link[rel="canonical"]'), null);
});

test('a private page is marked noindex with a canonical address and keeps no social tags', () => {
  const document = parse(stampPage(head(), 'app/login.html'));
  assert.equal(document.querySelector('meta[name="robots"]').content, 'noindex');
  assert.equal(document.querySelector('link[rel="canonical"]').href, `${ORIGIN}/app/login.html`);
  assert.equal(document.querySelector('meta[property="og:title"]'), null);
  assert.equal(document.querySelector('script[type="application/ld+json"]'), null);
  assert.equal(document.querySelector('link[rel="manifest"]'), null);
});

test('a page without title and description is stamped with empty values instead of failing', () => {
  const html = stampPage('<html><head></head><body></body></html>', 'privacy.html');
  assert.match(html, /<title>|og:title" content=""/);
  assert.match(html, /og:description" content=""/);
});

test('JSON-LD cannot close its script element', () => {
  const html = stampPage(head().replace('Тест', '</script><b>'), 'privacy.html');
  assert.equal(parse(html).querySelectorAll('script[type="application/ld+json"]').length, 1);
});

test('robots.txt points to the sitemap and the sitemap lists only indexed pages that have a translation, with the given dates', () => {
  assert.match(robotsTxt(), new RegExp(`Sitemap: ${ORIGIN}/sitemap.xml`));
  assert.match(robotsTxt(), /Allow: \//);
  const xml = sitemapXml(
    ['index.html', 'en/index.html', 'pricing.html', 'app/login.html', 'privacy.html', 'en/privacy.html'],
    (path) => `2026-01-0${path.length % 9}`,
  );
  const locations = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) => match[1]);
  assert.deepEqual(locations, [`${ORIGIN}/en/`, `${ORIGIN}/en/privacy.html`, `${ORIGIN}/`, `${ORIGIN}/privacy.html`]);
  assert.equal([...xml.matchAll(/<lastmod>/g)].length, 4);
  assert.match(xml, /hreflang="x-default" href="https:\/\/dslkit\.app\/en\/"/);
});

test('stampSeo rewrites the pages of a folder and writes robots.txt and sitemap.xml, skipping error pages and other files', () => {
  const root = mkdtempSync(join(tmpdir(), 'seo-'));
  mkdirSync(join(root, 'en'));
  mkdirSync(join(root, 'errors'));
  writeFileSync(join(root, 'index.html'), head());
  writeFileSync(join(root, 'en', 'index.html'), head());
  writeFileSync(join(root, 'errors', '404.html'), head());
  writeFileSync(join(root, 'notes.txt'), 'x');
  const paths = stampSeo({ to: root, lastmodOf: () => '2026-02-03' });
  assert.deepEqual(paths.sort(), ['en/index.html', 'index.html']);
  assert.match(readFileSync(join(root, 'index.html'), 'utf8'), /hreflang="x-default"/);
  assert.equal(readFileSync(join(root, 'errors', '404.html'), 'utf8'), head());
  assert.match(readFileSync(join(root, 'sitemap.xml'), 'utf8'), /<lastmod>2026-02-03<\/lastmod>/);
  assert.ok(existsSync(join(root, 'robots.txt')));
});

test('the default dates come from git, or from the file when there is no history', () => {
  const root = mkdtempSync(join(tmpdir(), 'seo-date-'));
  writeFileSync(join(root, 'index.html'), head());
  writeFileSync(join(root, 'privacy.html'), head());
  mkdirSync(join(root, 'en'));
  writeFileSync(join(root, 'en', 'index.html'), head());
  writeFileSync(join(root, 'en', 'privacy.html'), head());
  stampSeo({ to: root });
  const dates = [...readFileSync(join(root, 'sitemap.xml'), 'utf8').matchAll(/<lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod>/g)];
  assert.equal(dates.length, 4);
  const tracked = mkdtempSync(join(tmpdir(), 'seo-git-'));
  cpSync(join(process.cwd(), 'site', 'privacy.html'), join(tracked, 'privacy.html'));
  cpSync(join(process.cwd(), 'site', 'en', 'privacy.html'), join(tracked, 'en-privacy.html'));
  mkdirSync(join(tracked, 'en'));
  cpSync(join(tracked, 'en-privacy.html'), join(tracked, 'en', 'privacy.html'));
  stampSeo({ to: tracked, from: join(process.cwd(), 'site') });
  assert.match(readFileSync(join(tracked, 'sitemap.xml'), 'utf8'), /<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
});

test('the default config holds a hex IndexNow key and empty verification slots', () => {
  assert.match(CONFIG.indexNowKey, /^[0-9a-f]{32}$/);
  assert.deepEqual(CONFIG.verification, { google: '', bing: '', yandex: '' });
  assert.deepEqual(CONFIG.verificationFiles, {});
  assert.equal(parse(stampPage(head(), 'index.html')).querySelector('meta[name="google-site-verification"]'), null);
});

test('verification tags appear on the home pages only, and only for the filled slots', () => {
  const config = { verification: { google: 'g-code', bing: 'b"code', yandex: '' } };
  const home = parse(stampPage(head(), 'en/index.html', config));
  assert.equal(home.querySelector('meta[name="google-site-verification"]').content, 'g-code');
  assert.equal(home.querySelector('meta[name="msvalidate.01"]').content, 'b"code');
  assert.equal(home.querySelector('meta[name="yandex-verification"]'), null);
  assert.equal(parse(stampPage(head(), 'pricing.html', config)).querySelector('meta[name="google-site-verification"]'), null);
  assert.equal(parse(stampPage(head(), 'index.html', {})).querySelector('meta[name="msvalidate.01"]'), null);
});

test('a short sitemap is one file, a long one becomes an index of numbered files with their latest dates', () => {
  const paths = ['index.html', 'en/index.html', 'pricing.html', 'en/pricing.html', 'privacy.html', 'en/privacy.html'];
  const date = (path) => (path.includes('pricing') ? '2026-05-01' : '2026-04-01');
  assert.deepEqual(Object.keys(sitemapFiles(paths, date)), ['sitemap.xml']);
  const files = sitemapFiles(paths, date, 4);
  assert.deepEqual(Object.keys(files).sort(), ['sitemap-1.xml', 'sitemap-2.xml', 'sitemap.xml']);
  assert.match(files['sitemap.xml'], /<sitemapindex/);
  assert.match(files['sitemap.xml'], new RegExp(`<loc>${ORIGIN}/sitemap-2.xml</loc>`));
  assert.match(files['sitemap.xml'], /<lastmod>2026-05-01<\/lastmod>/);
  assert.match(files['sitemap-1.xml'], /<urlset/);
  assert.equal([...(files['sitemap-1.xml'] + files['sitemap-2.xml']).matchAll(/<url>/g)].length, 6);
});

test('stampSeo writes the IndexNow key file, the verification files and an index when the limit is small', () => {
  const root = mkdtempSync(join(tmpdir(), 'seo-extra-'));
  mkdirSync(join(root, 'en'));
  for (const name of ['index.html', 'en/index.html', 'privacy.html', 'en/privacy.html']) writeFileSync(join(root, name), head());
  const config = { indexNowKey: 'abc123', verificationFiles: { 'BingSiteAuth.xml': '<users/>', '../escape.txt': 'x' } };
  stampSeo({ to: root, lastmodOf: () => '2026-02-03', config, limit: 2 });
  assert.equal(readFileSync(join(root, 'abc123.txt'), 'utf8'), 'abc123' + String.fromCharCode(10));
  assert.equal(readFileSync(join(root, 'BingSiteAuth.xml'), 'utf8'), '<users/>');
  assert.equal(readFileSync(join(root, 'escape.txt'), 'utf8'), 'x');
  assert.match(readFileSync(join(root, 'sitemap.xml'), 'utf8'), /<sitemapindex/);
  const bare = mkdtempSync(join(tmpdir(), 'seo-bare-'));
  writeFileSync(join(bare, 'index.html'), head());
  stampSeo({ to: bare, lastmodOf: () => '2026-02-03', config: {} });
  assert.equal(existsSync(join(bare, 'undefined.txt')), false);
});

test('robots.txt names the search and AI crawlers explicitly and keeps them out of the same private paths', () => {
  const text = robotsTxt();
  for (const agent of ['OAI-SearchBot', 'GPTBot', 'Google-Extended', 'PerplexityBot', 'YandexBot', 'Bingbot'])
    assert.ok(text.split(String.fromCharCode(10)).includes(`User-agent: ${agent}`));
  assert.ok(!text.split(String.fromCharCode(10)).includes('Disallow: /'));
  assert.match(text, /Disallow: \/errors\//);
});

test('the home page names both spellings of the brand in JSON-LD and in its title', () => {
  const html = stampPage(head(), 'index.html');
  const document = parse(html);
  assert.match(document.title, /DSLKit \(DSL Kit App\)/);
  const [organization, site] = JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent)['@graph'];
  assert.deepEqual(organization.alternateName, ['DSL Kit', 'DSL Kit App']);
  assert.deepEqual(site.alternateName, ['DSL Kit', 'DSL Kit App']);
  assert.ok(organization.sameAs.every((address) => address.startsWith('https://')));
  assert.match(parse(stampPage(head(), 'en/index.html')).title, /DSL Kit App/);
});

test('English copy carries the search phrases, Russian copy keeps its own keys, and hreflang pairs point to each other', () => {
  const en = parse(stampPage(head(), 'en/index.html'));
  const ru = parse(stampPage(head(), 'index.html'));
  assert.match(en.title, /diagram as code/i);
  assert.match(en.title, /UML/);
  assert.match(en.querySelector('meta[name="description"]').content, new RegExp(`diagram as code editor with ${NOTATION_KEYS.length} notations`));
  assert.match(ru.title, /диаграммы как код/);
  assert.match(ru.querySelector('meta[name="description"]').content, /UML, BPMN/);
  const compare = parse(stampPage(head(), 'en/compare.html'));
  assert.match(compare.title, /PlantUML/);
  assert.match(compare.title, /Mermaid/);
  const app = JSON.parse(en.querySelector('script[type="application/ld+json"]').textContent)['@graph'].find((item) => item['@type'] === 'SoftwareApplication');
  assert.ok(app.featureList.some((line) => line.includes(`${NOTATION_KEYS.length} notations`)));
  const ruApp = JSON.parse(ru.querySelector('script[type="application/ld+json"]').textContent)['@graph'].find(
    (item) => item['@type'] === 'SoftwareApplication',
  );
  assert.ok(ruApp.featureList.some((line) => line.includes('Диаграммы как код')));
  for (const path of ['index.html', 'compare.html', 'pricing.html', 'app/editor.html']) {
    const pair = (page) =>
      Object.fromEntries([...parse(stampPage(head(), page)).querySelectorAll('link[hreflang]')].map((node) => [node.getAttribute('hreflang'), node.href]));
    const ruLinks = pair(path);
    const enLinks = pair(`en/${path}`);
    assert.deepEqual(ruLinks, enLinks, path);
    assert.equal(ruLinks.ru, urlOf(path));
    assert.equal(ruLinks.en, urlOf(`en/${path}`));
    assert.equal(ruLinks['x-default'], ruLinks.en);
  }
});
