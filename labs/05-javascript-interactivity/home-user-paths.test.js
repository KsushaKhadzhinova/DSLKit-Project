import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { mock, test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initAuthForm } from '../../site/js/components/auth.js';
import { initDashboard } from '../../site/js/components/dashboard.js';
import { PROJECT_AUTOSAVE_MS, initEditorProjects } from '../../site/js/components/editor-projects.js';
import { fillPreview, previewUrl } from '../../site/js/components/project-preview.js';
import { initWelcome } from '../../site/js/components/welcome.js';
import { TEMPLATES_RU } from '../../site/js/notations/index.js';
import { adoptGuestWork, createProjectStore, createTemplateStore } from '../../site/js/storage/projects.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const read = (path) => readFileSync(`site/${path}`, 'utf8');
const memory = () => createStorage(createMemoryBackend());
const dom = (html, url = 'http://localhost/') => new JSDOM(html, { url }).window;
// The texts name the service as a word; the words are compared whole, not searched as a substring.
const words = (text) => text.split(/\s+/).map((word) => word.replace(/[.,;:()«»"]+$/g, ''));
const LANGS = ['', 'en/'];
const APP_PAGES = ['dashboard', 'decision', 'docs', 'expert', 'settings', 'welcome'];

// 1. One path: try, save, register. The beta list is gone from the home page.
test('the home page has one way in: no beta form, the editor is open to a guest', () => {
  for (const lang of LANGS) {
    const html = read(`${lang}index.html`);
    assert.doesNotMatch(html, /waitlist|id="name"|id="consent"/);
    assert.doesNotMatch(html, /closed beta|закрытую бета/i);
    const document = dom(html).document;
    assert.equal(document.querySelectorAll('.button--primary').length, 1, 'one primary action');
    assert.equal(document.querySelector('.button--primary').getAttribute('href'), 'app/editor.html');
    assert.match(document.querySelector('#tools-title').parentElement.textContent, /без регистрации|without signing up|needs no|open without/i);
  }
  for (const page of ['pricing', 'privacy', 'thanks']) for (const lang of LANGS) assert.doesNotMatch(read(`${lang}${page}.html`), /#waitlist|#audience/);
});

// 3. Every link of the home page and of the pages around it has a target.
test('every in-page link has a target and the home page links to the documentation, Expert and Decisions', () => {
  for (const lang of LANGS) {
    for (const name of ['index', 'pricing', 'privacy', 'thanks']) {
      const document = dom(read(`${lang}${name}.html`)).document;
      for (const link of document.querySelectorAll('a[href^="#"], a[href^="./#"]')) {
        const id = link.getAttribute('href').split('#')[1];
        const home = name === 'index' || link.getAttribute('href').startsWith('./#');
        const target = id === '' ? document : home ? read(`${lang}index.html`).includes(`id="${id}"`) : document.getElementById(id);
        assert.ok(target, `${lang}${name}: #${id}`);
      }
    }
    const home = dom(read(`${lang}index.html`)).document;
    const hrefs = [...home.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    for (const target of ['app/docs.html', 'app/expert.html', 'app/decision.html']) {
      assert.ok(hrefs.includes(target), `${lang}: ${target}`);
      assert.ok(existsSync(`site/${lang}${target}`));
    }
  }
});

test('the dashboard opens the sections that the links #shared and #trash name', () => {
  for (const hash of ['shared', 'trash']) {
    const window = dom(read('app/dashboard.html'), `http://localhost/app/dashboard.html#${hash}`);
    const api = initDashboard({ root: window.document, storage: memory(), seed: false });
    assert.equal(window.document.querySelector(`[data-section="${hash}"]`).getAttribute('aria-current'), 'page');
    assert.ok(api);
  }
});

// 2. "New diagram" opens the editor, "Templates" opens the choice of a template.
test('"New diagram" leads to the editor and "Templates" to the choice of a template on every application page', () => {
  for (const lang of LANGS)
    for (const name of APP_PAGES) {
      const document = dom(read(`${lang}app/${name}.html`)).document;
      assert.equal(document.querySelector('.app-topbar__new').getAttribute('href'), 'editor.html', `${lang}${name}`);
      assert.ok(existsSync(`site/${lang}app/editor.html`));
    }
  const templates = dom(read('app/dashboard.html')).document.querySelector('.app-nav__link[href="welcome.html"]');
  assert.match(templates.textContent, /Шаблоны/);
  assert.ok(dom(read('app/welcome.html')).document.querySelectorAll('.template-list a[href^="editor.html?template="]').length >= 6);
});

// 4. One rule for the logo.
test('the logo leads home on every page, in the editor too, and keeps a name', () => {
  const pages = [...APP_PAGES, 'editor', 'login', 'register'];
  for (const lang of LANGS)
    for (const name of pages) {
      const document = dom(read(`${lang}app/${name}.html`)).document;
      const logo = document.querySelector('.app-topbar__logo, .editor-toolbar__logo, .header__logo');
      assert.equal(logo.getAttribute('href'), '../index.html', `${lang}${name}`);
      const named = logo.getAttribute('aria-label') ?? logo.textContent;
      assert.match(named, /DSLKit/);
    }
  for (const lang of LANGS)
    for (const name of ['index', 'pricing', 'privacy', 'thanks'])
      assert.equal(
        dom(read(`${lang}${name}.html`))
          .document.querySelector('.header__logo')
          .getAttribute('href'),
        './',
      );
});

// 5. Previews.
test('a preview is a picture of the diagram, or a clear caption when there is nothing to draw', () => {
  assert.match(previewUrl(TEMPLATES_RU.idef0), /^data:image\/svg\+xml/);
  assert.equal(previewUrl(''), null);
  assert.equal(previewUrl('   '), null);
  assert.equal(previewUrl(5), null);
  const { document } = dom('<!doctype html><body><div id="a"></div><div id="b"></div><div id="c"></div></body>');
  assert.equal(fillPreview(document.querySelector('#a'), TEMPLATES_RU.erd, 'ru'), true);
  assert.equal(document.querySelector('#a img').getAttribute('src').startsWith('data:image/svg+xml'), true);
  assert.equal(document.querySelector('#a img').alt, '');
  assert.equal(fillPreview(document.querySelector('#b'), '', 'ru'), false);
  assert.equal(document.querySelector('#b').textContent, 'Пока пусто');
  assert.equal(document.querySelector('#b').dataset.state, 'empty');
  assert.equal(fillPreview(document.querySelector('#c'), '', 'en'), false);
  assert.equal(document.querySelector('#c').textContent, 'Nothing here yet');
});

test('a source that cannot be drawn gets the caption "no preview"', () => {
  const { document } = dom('<!doctype html><body><div id="a"></div></body>');
  assert.equal(previewUrl(TEMPLATES_RU.idef0).startsWith('data:image/svg+xml'), true);
  const failing = mock.method(globalThis, 'encodeURIComponent', () => {
    throw new Error('boom');
  });
  try {
    assert.equal(previewUrl(TEMPLATES_RU.idef0), null);
    assert.equal(fillPreview(document.querySelector('#a'), TEMPLATES_RU.idef0, 'en'), false);
  } finally {
    failing.mock.restore();
  }
  assert.equal(document.querySelector('#a').textContent, 'No preview');
});

test('the dashboard cards show a picture of the saved diagram, and a project without code shows the caption', () => {
  const storage = memory();
  const store = createProjectStore({ storage });
  store.save({ title: 'With code', notation: 'idef0', source: TEMPLATES_RU.idef0 });
  store.save({ title: 'Empty', notation: 'idef0', source: '' });
  createTemplateStore({ storage }).save({ title: 'Mine', notation: 'erd', source: TEMPLATES_RU.erd });
  const window = dom(read('app/dashboard.html'));
  const { document } = window;
  const api = initDashboard({ root: document, storage, seed: false });
  const card = (title) => [...document.querySelectorAll('.project-list__item[data-project]')].find((item) => item.textContent.includes(title));
  assert.ok(card('With code').querySelector('.project-card__preview img'));
  assert.equal(card('Empty').querySelector('.project-card__preview').textContent, 'Пока пусто');
  // The templates and the shared examples are drawn when their section is first shown.
  api.show('templates');
  assert.ok(document.querySelector('[data-template] .project-card__preview img'));
  assert.equal(document.querySelector('[data-notation="idef0"]:not([data-project]):not([data-template]) .project-card__preview').children.length, 0);
  api.show('shared');
  assert.ok(document.querySelector('[data-notation="idef0"]:not([data-project]):not([data-template]) .project-card__preview img'));
  const choice = document.querySelector('.templates__lang');
  choice.value = 'en';
  choice.dispatchEvent(new window.Event('change'));
  assert.ok(document.querySelector('[data-notation="idef0"]:not([data-project]):not([data-template]) .project-card__preview img'));
});

test('the template page shows a picture on every card, the own ones too', () => {
  const storage = memory();
  createTemplateStore({ storage }).save({ title: 'Mine', notation: 'erd', source: TEMPLATES_RU.erd });
  const { document } = dom(read('app/welcome.html'));
  assert.equal(initWelcome({ root: document, storage }).count, 1);
  const boxes = [...document.querySelectorAll('.template-card__preview')];
  assert.ok(boxes.length >= 7);
  assert.ok(boxes.every((box) => box.querySelector('img')));
});

// 6. The text on the phone is true.
test('the home page says what a phone shows: two modes, Code and Canvas', () => {
  const editor = { ru: read('app/editor.html'), en: read('en/app/editor.html') };
  const labels = { ru: ['Код', 'Холст'], en: ['Code', 'Canvas'] };
  for (const [lang, html] of [
    ['ru', read('index.html')],
    ['en', read('en/index.html')],
  ]) {
    const note = dom(html).document.querySelector('.hero__cta-note').textContent;
    for (const word of labels[lang]) {
      assert.ok(note.includes(word), `${lang}: ${word}`);
      assert.ok(editor[lang].includes(`>${word}</button>`), `the editor has the mode ${word}`);
    }
  }
});

// 7. Plain-language labels.
test('the technical words have a short explanation', () => {
  for (const lang of LANGS) {
    for (const name of APP_PAGES) {
      const document = dom(read(`${lang}app/${name}.html`)).document;
      assert.ok(document.querySelector('.app-nav__link[href="expert.html"]').title.length > 10);
      assert.ok(document.querySelector('.app-nav__link[href="decision.html"]').title.length > 10);
    }
    const note = dom(read(`${lang}app/settings.html`)).document.querySelector('#diagram-engine-note').textContent;
    assert.ok(words(note).some((word) => word === 'kroki.io'));
    assert.match(dom(read(`${lang}app/editor.html`)).document.querySelector('.editor-status__branch').title, /main/);
  }
});

// 8. Honest texts.
test('the thank-you page does not promise an email and the policy matches what the site does', () => {
  for (const [lang, saved, mail] of [
    ['', /в этом браузере/, /письмо не придёт/],
    ['en/', /in this browser/, /no email will\s+arrive/],
  ]) {
    const text = dom(read(`${lang}thanks.html`))
      .document.querySelector('main')
      .textContent.replace(/\s+/g, ' ');
    assert.match(text, saved);
    assert.match(text.replace(/\s+/g, ' '), mail);
    assert.doesNotMatch(text, /свяжемся|we will contact|you are on the beta list|в списке беты/);
    const policy = dom(read(`${lang}privacy.html`)).document.querySelector('main').textContent;
    assert.ok(words(policy).some((word) => word === 'kroki.io'));
    for (const word of [/LocalStorage/, /AI|ИИ/, /UML|password|парол/i]) assert.match(policy, word);
    assert.doesNotMatch(policy, /по электронной почте|отозвать согласие|withdraw your consent|ответим|We will answer/i);
  }
});

// 9. The signed-in header of the home page fits between 1024 and 1140 px.
test('the account menu of the home page can shrink instead of widening the page', () => {
  const css = ['auth.css'].map((name) => readFileSync(`site/css/${name}`, 'utf8')).join('\n');
  assert.match(css, /\.auth__link \[data-auth-name\]\s*\{[^}]*max-width[^}]*text-overflow: ellipsis/s);
});

// Guests save, then register: the work moves to the account.
test('a guest save offers an account once and the registration takes the guest work along', async () => {
  const storage = memory();
  const window = dom(read('app/editor.html'), 'http://localhost/app/editor.html');
  const { document } = window;
  const timers = [];
  const toasts = [];
  document.addEventListener('dslkit:toast', (event) => toasts.push(event.detail));
  let now = 1_700_000_000_000;
  const api = initEditorProjects({
    root: document,
    storage,
    now: () => (now += 1000),
    seed: false,
    setTimer: (fn) => timers.push(fn),
    clearTimer: () => {},
    navigate: () => {},
  });
  const page = document.querySelector('.app-page--editor');
  page.dispatchEvent(new window.CustomEvent('dslkit:save', { bubbles: true }));
  assert.equal(toasts.filter((item) => /только в этом браузере/.test(item.text)).length, 1);
  assert.equal(document.querySelectorAll('.editor-status__register').length, 1);
  assert.equal(document.querySelector('.editor-status__register').getAttribute('href'), 'register.html');
  page.dispatchEvent(new window.CustomEvent('dslkit:save', { bubbles: true }));
  assert.equal(document.querySelectorAll('.editor-status__register').length, 1, 'the offer is made once');
  assert.ok(api.current());
  assert.ok(PROJECT_AUTOSAVE_MS > 0);

  const form = dom(read('app/register.html'), 'http://localhost/app/register.html');
  const navigate = mock.fn();
  const auth = initAuthForm({ root: form.document, storage, navigate, crypto: globalThis.crypto });
  const set = (id, value) => (form.document.querySelector(`#${id}`).value = value);
  set('name', 'Ксения');
  set('email', 'k@example.com');
  set('password', 'correct horse');
  set('confirm', 'correct horse');
  assert.equal(await auth.submit(), true);
  assert.deepEqual(navigate.mock.calls[0].arguments, ['welcome.html']);
  const [account] = storage.get('accounts');
  const own = createProjectStore({ storage, owner: account.id }).list();
  assert.equal(own.filter((item) => !item.seed).length, 1, 'the guest project moved');
  assert.ok(
    own.some((item) => item.seed),
    'the ready examples are there too',
  );
  assert.equal(createProjectStore({ storage }).list().length, 0);
  assert.match(storage.get('flash').text, /перенесены: 1/);
});

test('adoptGuestWork moves own projects and templates, keeps the examples and survives odd data', () => {
  const storage = memory();
  storage.set('projects', [
    { id: 'a', title: 'Mine', notation: 'idef0', source: 'x', updated: 1 },
    { id: 's', title: 'Seed', notation: 'idef0', source: 'x', updated: 1, seed: true },
    null,
  ]);
  storage.set('templates', [{ id: 't', title: 'T', notation: 'erd', source: 'y', updated: 1 }]);
  storage.set('projects.u1', [{ id: 'old', title: 'Old', notation: 'erd', source: 'z', updated: 2 }]);
  assert.equal(adoptGuestWork({ storage, owner: 'u1' }), 2);
  assert.deepEqual(
    storage
      .get('projects.u1')
      .filter((item) => !item.seed)
      .map((item) => item.id),
    ['a', 'old'],
  );
  assert.deepEqual(
    storage.get('projects').map((item) => item?.id ?? null),
    ['s'],
  );
  assert.equal(storage.get('templates.u1').length, 1);
  assert.deepEqual(storage.get('templates'), []);
  assert.equal(adoptGuestWork({ storage, owner: 'u2' }), 0);
  const odd = memory();
  odd.set('projects', 'broken');
  odd.set('projects.u3', 'broken');
  assert.equal(adoptGuestWork({ storage: odd, owner: 'u3' }), 0);
  const full = memory();
  full.set('projects', [{ id: 'a', title: 'Mine', notation: 'idef0', source: 'x', updated: 1 }]);
  full.set('projects.u3', 'broken');
  assert.equal(adoptGuestWork({ storage: full, owner: 'u3' }), 1);
  const refusing = { get: () => [{ id: 'a' }], set: () => false };
  assert.equal(adoptGuestWork({ storage: refusing, owner: 'u4' }), 0);
});
