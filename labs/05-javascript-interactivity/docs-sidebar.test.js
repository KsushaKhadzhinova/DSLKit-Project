import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initDocs } from '../../site/js/components/docs.js';
import { DOCS as EN } from '../../site/js/docs/content.en.js';
import { DOCS as RU } from '../../site/js/docs/content.ru.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const open = (lang = 'ru') => {
  const page = lang === 'ru' ? 'site/app/docs.html' : 'site/en/app/docs.html';
  const window = new JSDOM(readFileSync(page, 'utf8'), { url: 'http://localhost/app/docs.html' }).window;
  window.Element.prototype.scrollIntoView = () => {};
  const api = initDocs({ root: window.document, storage: createStorage(createMemoryBackend()), defaults: { ru: RU, en: EN } });
  const $ = (selector) => window.document.querySelector(selector);
  const $$ = (selector) => [...window.document.querySelectorAll(selector)];
  const press = (node) => node.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  return { window, api, $, $$, press };
};

test('the groups open and close, only the group of the current section is open at first', () => {
  const t = open();
  const heads = t.$$('[data-docs-group]');
  assert.equal(heads.length, 5);
  assert.deepEqual(
    heads.map((head) => head.getAttribute('aria-expanded')),
    ['true', 'false', 'false', 'false', 'false'],
  );
  assert.equal(heads[1].nextElementSibling.hidden, true);
  assert.equal(heads[1].getAttribute('aria-controls'), heads[1].nextElementSibling.id);
  t.press(heads[1]);
  assert.equal(heads[1].getAttribute('aria-expanded'), 'true');
  assert.equal(heads[1].nextElementSibling.hidden, false);
  t.press(heads[1]);
  assert.equal(heads[1].getAttribute('aria-expanded'), 'false');
  t.api.showSection('trash');
  assert.equal(heads[1].getAttribute('aria-expanded'), 'true');
  assert.equal(t.$('.docs__link[aria-current="true"]').dataset.docsId, 'trash');
});

test('the labels are short and the full title stays in the tooltip', () => {
  const t = open();
  const long = t.$('[data-docs-id="projects-crudl"]');
  assert.equal(long.textContent, 'Работа с проектами');
  assert.equal(long.title, RU.project.find((item) => item.id === 'projects-crudl').title);
  assert.equal(open('en').$('[data-docs-id="trash"]').textContent, 'Trash');
});

test('the filter keeps matching sections, opens their groups and says when nothing matches', () => {
  const t = open();
  const type = (value) => {
    t.$('.docs__filter').value = value;
    t.$('.docs__filter').dispatchEvent(new t.window.Event('input', { bubbles: true }));
  };
  type('корзин');
  assert.deepEqual(
    t.$$('.docs__link').map((link) => link.dataset.docsId),
    ['trash'],
  );
  assert.equal(t.$$('[data-docs-group]').length, 1);
  assert.equal(t.$('[data-docs-group]').getAttribute('aria-expanded'), 'true');
  assert.equal(t.$('.docs__empty').hidden, true);
  type('zzzz');
  assert.equal(t.$$('.docs__link').length, 0);
  assert.equal(t.$('.docs__empty').hidden, false);
  type('');
  assert.equal(t.$$('[data-docs-group]').length, 5);
  type('Горячие');
  assert.equal(t.$$('.docs__link').length, 1);
  t.press(t.$('[data-docs-kind="guides"]'));
  assert.equal(t.$('.docs__filter').value, '');
});

test('only the items of the active kind are in the list', () => {
  const t = open();
  const ids = () => t.$$('.docs__link').map((link) => link.dataset.docsId);
  assert.equal(ids().length, RU.project.length);
  t.press(t.$('[data-docs-kind="guides"]'));
  assert.deepEqual(ids().sort(), RU.guides.map((item) => item.id).sort());
  t.press(t.$('[data-docs-kind="code"]'));
  assert.deepEqual(ids().sort(), RU.code.map((item) => item.id).sort());
});

test('the contents button opens and closes the drawer, a pick and Escape close it', () => {
  const t = open();
  const toggle = t.$('.docs__toggle');
  const panel = t.$('.docs__panel');
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(panel.hasAttribute('data-open'), false);
  t.press(toggle);
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  assert.equal(panel.hasAttribute('data-open'), true);
  const key = (name) => panel.dispatchEvent(new t.window.KeyboardEvent('keydown', { key: name, bubbles: true }));
  key('a');
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  key('Escape');
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(t.window.document.activeElement, toggle);
  key('Escape');
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  t.press(toggle);
  t.press(t.$('[data-docs-id="screens-overview"]'));
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(t.api.current(), 'screens-overview');
  assert.equal(t.window.document.activeElement, t.$('.docs__article'));
  t.press(toggle);
  t.press(toggle);
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
});

test('both pages carry the same controls of the sidebar', () => {
  for (const page of ['site/app/docs.html', 'site/en/app/docs.html']) {
    const doc = new JSDOM(readFileSync(page, 'utf8')).window.document;
    assert.equal(doc.querySelector('.docs__toggle').getAttribute('aria-controls'), 'docs-panel');
    assert.ok(doc.getElementById('docs-panel').contains(doc.querySelector('.docs__list')));
    assert.ok(doc.querySelector('label[for="docs-filter"]').textContent.length > 0);
    assert.equal(doc.querySelector('#docs-filter').type, 'search');
  }
});

test('one section or every section of the kind is downloaded as Markdown', async () => {
  const t = open('en');
  const files = [];
  t.window.URL.createObjectURL = (blob) => {
    files.push({ blob });
    return 'blob:docs';
  };
  t.window.URL.revokeObjectURL = () => {};
  t.window.HTMLAnchorElement.prototype.click = function click() {
    files.at(-1).name = this.download;
  };
  t.api.showSection('trash');
  t.press(t.$('[data-docs-download]'));
  t.press(t.$('[data-docs-download-all]'));
  assert.deepEqual(
    files.map((file) => file.name),
    ['dslkit-trash-en.md', 'dslkit-docs-project-en.md'],
  );
  assert.equal(files[0].blob.type, 'text/markdown');
  assert.ok(files[1].blob.size > files[0].blob.size);
});
