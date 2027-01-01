import { NOTATION_KEYS } from '../site/js/notations/index.js';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { before, test } from 'node:test';
import { JSDOM } from 'jsdom';
import { buildSite } from './build-site.js';
import { staticServer } from './server.js';
import { CONFIG } from './seo.js';
import { isIndexed, ORIGIN, pairOf, urlOf } from './seo.js';

let dist;
const pagesOf = (dir, base = '') =>
  readdirSync(join(dir, base), { withFileTypes: true }).flatMap((entry) => {
    const path = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory())
      return ['errors', 'js', 'css', 'fonts', 'images', 'design', 'api', 'assets'].includes(entry.name) && !base ? [] : pagesOf(dir, path);
    return entry.name.endsWith('.html') ? [path] : [];
  });
const docOf = (path) => new JSDOM(readFileSync(join(dist, path), 'utf8')).window.document;
const attr = (document, selector, name = 'content') => document.querySelector(selector)?.getAttribute(name);

before(async () => {
  dist = mkdtempSync(join(tmpdir(), 'seo-site-'));
  await buildSite({ from: 'site', to: dist });
});

test('every public page has a unique title and description, canonical, hreflang, Open Graph, Twitter tags and JSON-LD', () => {
  const titles = new Set();
  const descriptions = new Set();
  const indexed = pagesOf(dist).filter(isIndexed);
  assert.ok(indexed.length >= 12);
  for (const path of indexed) {
    const document = docOf(path);
    const lang = path.startsWith('en/') ? 'en' : 'ru';
    assert.equal(document.documentElement.lang, lang, path);
    const title = document.title.trim();
    const description = attr(document, 'meta[name="description"]');
    assert.ok(title.length > 5 && title.length <= 70, `${path} title`);
    assert.ok(description?.length >= 50 && description.length <= 200, `${path} description`);
    assert.ok(!titles.has(title), `${path} duplicate title`);
    assert.ok(!descriptions.has(description), `${path} duplicate description`);
    titles.add(title);
    descriptions.add(description);
    assert.equal(attr(document, 'link[rel="canonical"]', 'href'), urlOf(path), path);
    assert.equal(document.querySelectorAll('link[rel="canonical"]').length, 1, path);
    assert.equal(attr(document, 'link[hreflang="x-default"]', 'href'), urlOf(path.startsWith('en/') ? path : pairOf(path)), path);
    assert.equal(attr(document, `link[hreflang="${lang}"]`, 'href'), urlOf(path), path);
    assert.equal(attr(document, `link[hreflang="${lang === 'en' ? 'ru' : 'en'}"]`, 'href'), urlOf(pairOf(path)), path);
    assert.equal(attr(document, 'meta[property="og:title"]'), title, path);
    assert.equal(attr(document, 'meta[property="og:description"]'), description, path);
    assert.equal(attr(document, 'meta[property="og:url"]'), urlOf(path), path);
    assert.equal(attr(document, 'meta[property="og:image"]'), `${ORIGIN}/images/og-image.png`, path);
    assert.ok(attr(document, 'meta[property="og:image:alt"]'), path);
    assert.equal(attr(document, 'meta[name="twitter:card"]'), 'summary_large_image', path);
    assert.equal(attr(document, 'meta[name="twitter:title"]'), title, path);
    assert.equal(attr(document, 'meta[name="twitter:image"]'), `${ORIGIN}/images/og-image.png`, path);
    assert.doesNotMatch(attr(document, 'meta[name="robots"]'), /noindex/, path);
    assert.ok(JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent)['@graph'].length >= 1, path);
    assert.ok(document.querySelector('link[rel="manifest"]'), path);
  }
});

test('the home pages describe the Organization and the WebSite, the editor the SoftwareApplication, the other pages a breadcrumb trail', () => {
  const types = (path) => JSON.parse(docOf(path).querySelector('script[type="application/ld+json"]').textContent)['@graph'].map((item) => item['@type']);
  for (const home of ['index.html', 'en/index.html']) assert.deepEqual(types(home), ['Organization', 'WebSite', 'SoftwareApplication']);
  for (const editor of ['app/editor.html', 'en/app/editor.html']) assert.deepEqual(types(editor), ['BreadcrumbList', 'SoftwareApplication']);
  for (const docs of ['app/docs.html', 'en/app/docs.html']) assert.deepEqual(types(docs), ['BreadcrumbList']);
});

test('private screens are noindex and stay out of the sitemap', () => {
  const sitemap = readFileSync(join(dist, 'sitemap.xml'), 'utf8');
  const privatePages = ['login', 'register', 'reset', 'dashboard', 'settings'].flatMap((name) => [`app/${name}.html`, `en/app/${name}.html`]);
  for (const path of [...privatePages, 'request.html', 'thanks.html', 'offline.html', 'en/offline.html']) {
    assert.match(attr(docOf(path), 'meta[name="robots"]'), /noindex/, path);
    assert.equal(sitemap.includes(`<loc>${urlOf(path)}</loc>`), false, path);
  }
});

test('every page has one h1, the heading levels never skip, and every image has alternative text', () => {
  for (const path of pagesOf(dist).filter((name) => !name.includes('offline'))) {
    const document = docOf(path);
    assert.equal(document.querySelectorAll('h1').length, 1, `${path} h1`);
    let level = 0;
    for (const heading of document.querySelectorAll('h1,h2,h3,h4,h5,h6')) {
      const next = Number(heading.tagName[1]);
      assert.ok(next <= level + 1, `${path}: ${heading.tagName} after h${level}`);
      level = next;
    }
    for (const image of document.querySelectorAll('img')) {
      assert.ok(image.hasAttribute('alt'), `${path}: ${image.getAttribute('src')} has no alt`);
      if (!/logo|mascot|loader|notations\//.test(image.getAttribute('src')))
        assert.ok(image.getAttribute('alt').trim(), `${path}: ${image.getAttribute('src')} needs a description`);
    }
  }
});

test('the landing page, the documentation and the editor link to each other', () => {
  const links = (path) => [...docOf(path).querySelectorAll('a[href]')].map((node) => node.getAttribute('href').split(/[?#]/)[0]);
  assert.ok(links('index.html').includes('app/docs.html') && links('index.html').includes('app/editor.html'));
  assert.ok(links('en/index.html').includes('app/docs.html') && links('en/index.html').includes('app/editor.html'));
  assert.ok(links('app/editor.html').includes('docs.html') && links('app/editor.html').includes('../index.html'));
  assert.ok(links('app/docs.html').includes('editor.html') && links('app/docs.html').includes('../index.html'));
  assert.ok(links('en/app/docs.html').includes('editor.html') && links('en/app/editor.html').includes('docs.html'));
});

test('robots.txt points to the sitemap and every sitemap address exists in the build, with its translation and a real date', () => {
  assert.match(readFileSync(join(dist, 'robots.txt'), 'utf8'), new RegExp(`Sitemap: ${ORIGIN}/sitemap.xml`));
  const sitemap = readFileSync(join(dist, 'sitemap.xml'), 'utf8');
  const locations = [...sitemap.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) => match[1]);
  assert.ok(locations.length >= 12);
  for (const location of locations) {
    assert.ok(location.startsWith(`${ORIGIN}/`), location);
    const path = location.slice(ORIGIN.length + 1);
    const file = path === '' || path.endsWith('/') ? `${path}index.html` : path;
    assert.ok(existsSync(join(dist, file)), `${location} is not in the build`);
    assert.ok(locations.includes(urlOf(pairOf(file))), `${location} has no translation`);
  }
  for (const [, date] of sitemap.matchAll(/<lastmod>([^<]*)<\/lastmod>/g)) {
    assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(Date.parse(date) <= Date.now() + 86400000, date);
  }
  assert.equal(sitemap.match(/<lastmod>/g).length, locations.length);
});

test('the Open Graph image exists and is 1200 by 630', () => {
  const png = readFileSync(join(dist, 'images', 'og-image.png'));
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
});

test('the server answers the sitemap as XML and robots.txt as plain text, and the IndexNow key file holds the key', async () => {
  const server = staticServer(dist);
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${server.address().port}`;
  const sitemap = await fetch(`${base}/sitemap.xml`);
  assert.match(sitemap.headers.get('content-type'), /^application\/xml/);
  assert.equal(readFileSync(join(dist, `${CONFIG.indexNowKey}.txt`), 'utf8').trim(), CONFIG.indexNowKey);
  assert.match((await fetch(`${base}/robots.txt`)).headers.get('content-type'), /^text\/plain/);
  await new Promise((done) => server.close(done));
});

test('llms.txt and llms-full.txt are served, name the product honestly and link only to pages of the sitemap or the repository', () => {
  const sitemap = readFileSync(join(dist, 'sitemap.xml'), 'utf8');
  for (const name of ['llms.txt', 'llms-full.txt']) {
    const text = readFileSync(join(dist, name), 'utf8');
    assert.match(text, /DSL Kit App/);
    assert.match(text, /Dream League Soccer/);
    for (const [match] of text.matchAll(/https:\/\/dslkit\.app[^\s)\]>,]*/g)) {
      const address = match.replace(/\.+$/, '');
      if (address.endsWith('.txt') || address === ORIGIN) continue;
      assert.ok(sitemap.includes(`<loc>${address}</loc>`), `${name}: ${address}`);
    }
  }
  assert.doesNotMatch(readFileSync(join(dist, 'sw.js'), 'utf8'), /llms/);
});

test('the comparison pages exist in both languages and are indexed', () => {
  const sitemap = readFileSync(join(dist, 'sitemap.xml'), 'utf8');
  for (const path of ['compare.html', 'en/compare.html']) {
    assert.ok(sitemap.includes(`<loc>${urlOf(path)}</loc>`), path);
    assert.equal(docOf(path).querySelectorAll('table').length, 1);
  }
});

test('the FAQ does not promise a paid plan that the pricing page says cannot be bought', () => {
  for (const path of ['index.html', 'en/index.html']) {
    const text = docOf(path).querySelector('#faq').textContent;
    assert.doesNotMatch(text, /появится позже|will appear later/, path);
    assert.match(text, /прототип|prototype/, path);
  }
});

test('the template pages are indexed in both languages and linked from the llms files', () => {
  const sitemap = readFileSync(join(dist, 'sitemap.xml'), 'utf8');
  for (const path of ['templates/index.html', 'en/templates/index.html', 'templates/idef0/index.html', 'en/templates/bpmn/index.html']) {
    assert.ok(sitemap.includes(`<loc>${urlOf(path)}</loc>`), path);
    assert.match(attr(docOf(path), 'meta[name="robots"]'), /^index/);
  }
  assert.match(readFileSync(join(dist, 'llms.txt'), 'utf8'), /dslkit\.app\/templates\//);
});

test('the Russian pages carry search-oriented titles, descriptions and Russian structured data', () => {
  const keywords = {
    'index.html': /диаграммы как код/i,
    'app/editor.html': /редактор диаграмм/i,
    'compare.html': /сравнение/i,
    'pricing.html': /тариф/i,
    'app/docs.html': /справка/i,
  };
  for (const [path, pattern] of Object.entries(keywords)) {
    const document = docOf(path);
    assert.match(document.title, pattern, path);
    assert.match(attr(document, 'meta[name="description"]'), /[а-я]/, path);
  }
  assert.match(attr(docOf('index.html'), 'meta[name="description"]'), /BPMN.*IDEF0|IDEF0.*BPMN/);
  assert.match(attr(docOf('index.html'), 'meta[name="description"]'), /ГОСТ 19\.701-90/);
  assert.match(attr(docOf('app/editor.html'), 'meta[name="description"]'), /ER-диаграммы/);
  const graph = (path) => JSON.parse(docOf(path).querySelector('script[type="application/ld+json"]').textContent)['@graph'];
  const app = graph('app/editor.html').find((item) => item['@type'] === 'SoftwareApplication');
  assert.equal(app.inLanguage, 'ru');
  assert.ok(app.featureList.length >= 4);
  assert.ok(
    graph('en/app/editor.html')
      .find((item) => item['@type'] === 'SoftwareApplication')
      .featureList.some((line) => line.includes(`${NOTATION_KEYS.length} notations`)),
  );
  assert.deepEqual(
    graph('compare.html').map((item) => item['@type']),
    ['BreadcrumbList', 'FAQPage'],
  );
  assert.deepEqual(
    graph('en/compare.html').map((item) => item['@type']),
    ['BreadcrumbList', 'FAQPage'],
  );
});

test('the FAQ markup of the Russian comparison repeats questions that are visible on the page', () => {
  const document = docOf('compare.html');
  const text = document.querySelector('#compare-faq').closest('section').textContent.replace(/\s+/g, ' ');
  const faq = JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent)['@graph'].find((item) => item['@type'] === 'FAQPage');
  assert.equal(faq.mainEntity.length, 3);
  for (const { name, acceptedAnswer } of faq.mainEntity) {
    assert.ok(text.includes(name), name);
    assert.ok(text.includes(acceptedAnswer.text.replace(/\s+/g, ' ')), name);
  }
});

test('the Russian comparison and the home page link to the templates, and the llms files have a Russian block with only confirmed facts', () => {
  const links = (path) => [...docOf(path).querySelectorAll('a[href]')].map((node) => node.getAttribute('href'));
  for (const slug of ['bpmn/', 'erd/', 'idef0/', 'dfd/', 'petri/', 'gost/', 'uml-class/', ''])
    assert.ok(links('compare.html').includes(`templates/${slug}`), slug);
  assert.ok(links('index.html').includes('templates/'));
  const short = readFileSync(join(dist, 'llms.txt'), 'utf8');
  const full = readFileSync(join(dist, 'llms-full.txt'), 'utf8');
  assert.match(short, /## Russian pages/);
  assert.match(short, /диаграмм как кода/);
  assert.match(full, /## По-русски/);
  for (const text of [short, full]) assert.doesNotMatch(text, /\b68\b/);
  assert.doesNotMatch(full, /More than 35/);
});

test('the English pages carry search-oriented titles and descriptions with the keys diagram as code, UML and BPMN online editor', () => {
  const keywords = {
    'en/index.html': /diagram as code/i,
    'en/app/editor.html': /UML and BPMN diagram editor/i,
    'en/compare.html': /compared/i,
    'en/pricing.html': /plans and prices/i,
    'en/app/docs.html': /documentation/i,
  };
  for (const [path, pattern] of Object.entries(keywords)) {
    const document = docOf(path);
    assert.match(document.title, pattern, path);
    assert.doesNotMatch(attr(document, 'meta[name="description"]'), /[а-я]/i, path);
  }
  assert.match(attr(docOf('en/index.html'), 'meta[name="description"]'), /UML, BPMN/);
  assert.match(attr(docOf('en/app/editor.html'), 'meta[name="description"]'), /UML, BPMN/);
  assert.doesNotMatch(attr(docOf('en/pricing.html'), 'meta[name="description"]'), /\bsoon\b/);
});

test('the FAQ markup of the English comparison repeats questions that are visible on the page', () => {
  const document = docOf('en/compare.html');
  const text = document.querySelector('#compare-faq').closest('section').textContent.replace(/\s+/g, ' ');
  const faq = JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent)['@graph'].find((item) => item['@type'] === 'FAQPage');
  assert.equal(faq.mainEntity.length, 3);
  for (const { name, acceptedAnswer } of faq.mainEntity) {
    assert.ok(text.includes(name), name);
    assert.ok(text.includes(acceptedAnswer.text.replace(/\s+/g, ' ')), name);
  }
});

test('every sitemap entry lists ru, en and x-default alternates that point back to the entry pair, and x-default is the English page', () => {
  const sitemap = readFileSync(join(dist, 'sitemap.xml'), 'utf8');
  const entries = [...sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((match) => match[1]);
  assert.ok(entries.length >= 12);
  for (const entry of entries) {
    const loc = /<loc>([^<]*)<\/loc>/.exec(entry)[1];
    const alternates = Object.fromEntries([...entry.matchAll(/hreflang="([^"]*)" href="([^"]*)"/g)].map((match) => [match[1], match[2]]));
    assert.deepEqual(Object.keys(alternates).sort(), ['en', 'ru', 'x-default'], loc);
    assert.ok([alternates.ru, alternates.en].includes(loc), loc);
    assert.equal(alternates['x-default'], alternates.en, loc);
    assert.ok(alternates.en.startsWith(`${ORIGIN}/en/`), loc);
    assert.ok(!alternates.ru.startsWith(`${ORIGIN}/en/`), loc);
  }
});
