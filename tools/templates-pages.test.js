import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { TEMPLATES } from '../site/js/notations/templates.js';
import { TEMPLATES_RU } from '../site/js/notations/templates.ru.js';
import { absolutize, GUIDES, pageFrom, templatePages, writeTemplatePages } from './templates-pages.js';

const skeleton = (lang) =>
  `<!doctype html><html lang="${lang}"><head><title>Old</title><meta\n name="description"\n content="old" /><link rel="stylesheet" href="css/style.css" /></head><body><a href="./#faq">FAQ</a><a href="${lang === 'en' ? '../privacy.html' : 'en/privacy.html'}" hreflang="${lang === 'en' ? 'ru' : 'en'}">other</a><a href="mailto:a@b.c">m</a><a href="https://x.test/">x</a><main><article class="policy">old</article></main></body></html>`;
const pages = () => templatePages({ ru: skeleton('ru'), en: skeleton('en') });
const parse = (html) => new JSDOM(html).window.document;

test('relative addresses become root addresses and absolute ones stay', () => {
  const html = absolutize(
    '<a href="css/a.css"></a><a href="../x.html?y=1#z"></a><a href="/a"></a><a href="#t"></a><a href="mailto:a@b.c"></a><img src="https://x.test/i.png">',
    '/en/',
  );
  assert.equal(
    html,
    '<a href="/en/css/a.css"></a><a href="/x.html?y=1#z"></a><a href="/a"></a><a href="#t"></a><a href="mailto:a@b.c"></a><img src="https://x.test/i.png">',
  );
});

test('pageFrom replaces the article, the title and the description and points the language links to the counterpart', () => {
  const html = pageFrom(absolutize(skeleton('ru'), '/'), {
    lang: 'ru',
    title: 'A & B',
    description: 'D "q"',
    article: '<article class="policy">new</article>',
    path: '/templates/x/',
  });
  const document = parse(html);
  assert.equal(document.title, 'A & B');
  assert.equal(document.querySelector('meta[name="description"]').content, 'D "q"');
  assert.equal(document.querySelector('article').textContent, 'new');
  assert.equal(document.querySelector('a[hreflang]').getAttribute('href'), '/en/templates/x/');
  assert.equal(document.querySelector('link[rel="stylesheet"]').getAttribute('href'), '/css/style.css');
  const english = pageFrom(absolutize(skeleton('en'), '/en/'), {
    lang: 'en',
    title: 't',
    description: 'd',
    article: '<article class="policy">n</article>',
    path: '/en/templates/x/',
  });
  assert.equal(parse(english).querySelector('a[hreflang]').getAttribute('href'), '/templates/x/');
});

test('every guide gets a page in both languages and a hub, with the real template code and working links', () => {
  const all = pages();
  assert.equal(Object.keys(all).length, GUIDES.length * 2 + 2);
  assert.ok(all['templates/index.html'] && all['en/templates/index.html']);
  for (const guide of GUIDES) {
    assert.ok(TEMPLATES[guide.slug] && TEMPLATES_RU[guide.slug], guide.slug);
    const ru = parse(all[`templates/${guide.slug}/index.html`]);
    const en = parse(all[`en/templates/${guide.slug}/index.html`]);
    assert.equal(ru.querySelector('pre code').textContent, TEMPLATES_RU[guide.slug]);
    assert.equal(en.querySelector('pre code').textContent, TEMPLATES[guide.slug]);
    assert.equal(ru.querySelectorAll('h1').length, 1);
    assert.match(ru.title, /как код/);
    assert.match(en.title, /as code/);
    assert.ok(ru.querySelector(`a[href="/app/editor.html?template=${guide.slug}"]`));
    assert.ok(en.querySelector(`a[href="/en/app/editor.html?template=${guide.slug}"]`));
    assert.ok(en.querySelector('a[href="/en/app/docs.html"]') && en.querySelector('a[href="/en/templates/"]'));
    assert.equal(en.querySelectorAll('ol li').length, 3);
    assert.equal(en.querySelector('a[hreflang]').getAttribute('href'), `/templates/${guide.slug}/`);
  }
  const hub = parse(all['en/templates/index.html']);
  assert.equal(hub.querySelectorAll('ul a').length, GUIDES.length);
});

test('code with markup characters is escaped', () => {
  const all = templatePages({ ru: skeleton('ru'), en: skeleton('en') });
  const document = parse(all['templates/erd/index.html']);
  assert.equal(document.querySelectorAll('pre code *').length, 0);
});

test('writeTemplatePages reads the two privacy pages of a folder and writes every page', () => {
  const root = mkdtempSync(join(tmpdir(), 'tpl-'));
  mkdirSync(join(root, 'en'));
  writeFileSync(join(root, 'privacy.html'), skeleton('ru'));
  writeFileSync(join(root, 'en', 'privacy.html'), skeleton('en'));
  const written = writeTemplatePages(root);
  assert.equal(written.length, GUIDES.length * 2 + 2);
  for (const path of written) assert.ok(existsSync(join(root, path)), path);
  assert.match(readFileSync(join(root, 'templates', 'idef0', 'index.html'), 'utf8'), /diagram idef0/);
});
