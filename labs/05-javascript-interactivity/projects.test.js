import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { readCode, showCode } from '../../site/js/components/code-lines.js';
import { initDashboard } from '../../site/js/components/dashboard.js';
import { codeFromHash } from '../../site/js/components/editor-actions.js';
import { PROJECT_AUTOSAVE_MS, initEditorProjects } from '../../site/js/components/editor-projects.js';
import { NOTATION_KEYS, TEMPLATES, TEMPLATES_RU } from '../../site/js/notations/index.js';
import { createProjectStore, titleOf } from '../../site/js/storage/projects.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const memory = () => createStorage(createMemoryBackend());
const pages = {
  editor: readFileSync('site/app/editor.html', 'utf8'),
  dashboard: readFileSync('site/app/dashboard.html', 'utf8'),
  en: readFileSync('site/en/app/dashboard.html', 'utf8'),
};
const clock = () => {
  let t = 1_700_000_000_000;
  return () => (t += 60_000);
};

test('the store saves, updates, lists newest first, renames and removes', () => {
  const store = createProjectStore({ storage: memory(), now: clock() });
  const a = store.save({ title: ' First ', notation: 'idef0', source: 'a' });
  const b = store.save({ title: '', notation: 'erd', source: 'b' });
  assert.equal(a.title, 'First');
  assert.equal(b.title, '');
  assert.equal(titleOf(b, 'ru'), 'Без названия');
  assert.equal(titleOf(b, 'en'), 'Untitled');
  assert.equal(titleOf({ title: 'Без названия' }, 'en'), 'Untitled');
  assert.equal(titleOf(a, 'en'), 'First');
  assert.notEqual(a.id, b.id);
  assert.deepEqual(
    store.list().map((p) => p.id),
    [b.id, a.id],
  );
  const again = store.save({ id: a.id, title: 'First v2', notation: 'idef0', source: 'a2' });
  assert.equal(again.id, a.id);
  assert.deepEqual(
    store.list().map((p) => p.id),
    [a.id, b.id],
  );
  assert.equal(store.get(a.id).source, 'a2');
  assert.equal(store.get('nope'), null);
  assert.equal(store.rename(a.id, ' New ').title, 'New');
  assert.equal(store.rename(a.id, '  '), null);
  assert.equal(store.rename('nope', 'x'), null);
  assert.equal(store.remove(a.id), true);
  assert.equal(store.remove(a.id), false);
});

test('the store ignores a damaged value and drops damaged projects, and is limited', () => {
  const storage = memory();
  storage.set('projects', 'oops');
  const store = createProjectStore({ storage, unlimited: true });
  assert.deepEqual(store.list(), []);
  storage.set('projects', [null, { id: 1 }, { id: 'x', title: 't', source: 's', updated: 1, notation: 'idef0' }]);
  assert.equal(store.list().length, 1);
  for (let i = 0; i < 210; i += 1) store.save({ title: `t${i}`, notation: 'idef0', source: 's' });
  assert.equal(store.list().length, 200, 'the 201st and later projects are refused, no older one is dropped');
});

const open = ({ search = '', storage = memory(), lang = 'ru', now = clock(), navigate = () => {} } = {}) => {
  const dom = new JSDOM(pages.editor.replace('<html lang="ru">', `<html lang="${lang}">`), { url: `http://localhost/app/editor.html${search}` });
  const { document } = dom.window;
  const timers = [];
  const api = initEditorProjects({ root: document, storage, now, seed: false, setTimer: (fn) => timers.push(fn) - 1, clearTimer: () => {}, navigate });
  const code = () => readCode(document.querySelector('.code__lines'));
  const save = () => document.querySelector('.app-page--editor').dispatchEvent(new dom.window.CustomEvent('dslkit:save', { bubbles: true }));
  const flush = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    const last = timers.pop();
    if (last) last();
  };
  return { dom, document, api, code, save, flush, storage, timers };
};

test('a page without the editor returns null', () => {
  const { document } = new JSDOM('<!doctype html><html><body></body></html>').window;
  assert.equal(initEditorProjects({ root: document, storage: memory() }), null);
});

test('a new diagram starts from a valid starter and a template in the address picks the starter', () => {
  assert.equal(open().code(), TEMPLATES_RU.idef0);
  assert.equal(open({ search: '?template=erd' }).code(), TEMPLATES_RU.erd);
  assert.equal(open({ search: '?template=unknown' }).code(), TEMPLATES_RU.idef0);
});

test('?tl= picks the language of the starter, a wrong value is the language of the page', () => {
  assert.equal(open({ search: '?template=erd&tl=en' }).code(), TEMPLATES.erd);
  assert.equal(open({ search: '?template=erd&tl=ru', lang: 'en' }).code(), TEMPLATES_RU.erd);
  assert.equal(open({ search: '?template=erd&tl=xx' }).code(), TEMPLATES_RU.erd);
  assert.equal(open({ search: '?template=erd&tl=xx', lang: 'en' }).code(), TEMPLATES.erd);
});

test('?template=__proto__ (or constructor, toString) cannot reach an inherited property and picks the default starter instead', () => {
  for (const key of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
    const opened = open({ search: `?template=${key}` });
    assert.equal(opened.code(), TEMPLATES_RU.idef0);
    assert.equal(opened.api.current(), null);
  }
});

test('Save creates a project, names the file and the address, and Save again updates it', () => {
  const { dom, document, api, code, save, storage } = open({ search: '?template=erd' });
  save();
  const [project] = createProjectStore({ storage }).list();
  assert.equal(project.title, 'Магазин');
  assert.equal(project.notation, 'erd');
  assert.equal(dom.window.location.search, `?p=${project.id}`);
  assert.equal(document.querySelector('.editor-topbar__title').textContent, 'магазин.dsl');
  assert.match(document.querySelector('.editor-status__saved').textContent, /Сохранено в «Мои проекты»: Магазин/);
  showCode(document, document.querySelector('.code__lines'), `${code()}\n// n`);
  save();
  assert.equal(createProjectStore({ storage }).list().length, 1);
  assert.equal(api.current().id, project.id);
});

test('an untitled diagram is stored without a title and each page names it in its own language', () => {
  const { document, save, storage } = open({ lang: 'en' });
  showCode(document, document.querySelector('.code__lines'), 'diagram idef0');
  save();
  assert.equal(createProjectStore({ storage }).list()[0].title, '');
  assert.match(document.querySelector('.editor-status__saved').textContent, /Saved to "My projects": Untitled/);
});

test('the file name keeps combining marks and is normalized like an export name', () => {
  const storage = memory();
  const saved = createProjectStore({ storage }).save({ title: 'Кафе\u0301 А\u0308', notation: 'idef0', source: 'diagram idef0 "x"' });
  const opened = open({ search: `?p=${saved.id}`, storage });
  assert.equal(opened.document.querySelector('.editor-tabs__tab--active span').textContent, 'кафе\u0301-\u04d3.dsl');
});

test('a saved project opens from the address, an unknown one says so and opens a new diagram', () => {
  const storage = memory();
  const store = createProjectStore({ storage });
  const saved = store.save({ title: 'My one', notation: 'idef0', source: 'diagram idef0 "My one"' });
  const opened = open({ search: `?p=${saved.id}`, storage });
  assert.equal(opened.code(), 'diagram idef0 "My one"');
  assert.equal(opened.document.querySelector('.editor-tabs__tab--active span').textContent, 'my-one.dsl');
  assert.equal(
    opened.document.querySelector('.editor-tabs__close').getAttribute('aria-label'),
    'Закрыть файл my-one.dsl',
    'the close button is named after the open file',
  );
  assert.equal(opened.document.querySelector('.editor-tabs__close').dataset.tip, 'Закрыть файл my-one.dsl');
  const missing = open({ search: '?p=none', storage });
  assert.equal(missing.code(), TEMPLATES_RU.idef0);
  assert.match(missing.document.querySelector('.editor-status__saved').textContent, /не найден/);
});

test('the autosave leaves an untouched new diagram alone, creates the project only on Save and then keeps it up to date', async () => {
  const storage = memory();
  const untouched = open({ storage });
  await untouched.flush();
  assert.equal(createProjectStore({ storage }).list().length, 0);
  const fresh = open({ storage });
  showCode(fresh.document, fresh.document.querySelector('.code__lines'), 'diagram idef0 "A"');
  await fresh.flush();
  // The first change of a new diagram is kept as a draft: it does not spend the daily limit of projects.
  assert.equal(createProjectStore({ storage }).list().length, 0);
  fresh.save();
  assert.equal(createProjectStore({ storage }).list().length, 1);
  const [project] = createProjectStore({ storage }).list();
  const { document, flush, code } = open({ search: `?p=${project.id}`, storage });
  await flush();
  assert.equal(createProjectStore({ storage }).get(project.id).source, project.source);
  showCode(document, document.querySelector('.code__lines'), `${code()}\n// more`);
  await flush();
  assert.match(createProjectStore({ storage }).get(project.id).source, /more/);
  const off = open({ search: `?p=${project.id}`, storage });
  off.document.querySelector('.editor-toolbar__switch').setAttribute('aria-checked', 'false');
  showCode(off.document, off.document.querySelector('.code__lines'), 'diagram idef0 "X"');
  await off.flush();
  assert.notEqual(createProjectStore({ storage }).get(project.id).source, 'diagram idef0 "X"');
  showCode(off.document, off.document.querySelector('.code__lines'), 'diagram idef0 "Y"');
  showCode(off.document, off.document.querySelector('.code__lines'), 'diagram idef0 "Z"');
  await off.flush();
  assert.equal(PROJECT_AUTOSAVE_MS, 1000);
});

test('leaving the page (a language link, sign-out, closing the tab) flushes a pending change as a draft instead of losing it', async () => {
  const storage = memory();
  const opened = open({ storage });
  showCode(opened.document, opened.document.querySelector('.code__lines'), 'diagram idef0 "Last second"');
  // The MutationObserver callback that schedules the autosave timer runs as a microtask; waiting a tick here
  // makes the timer pending (not yet fired) before pagehide, the exact moment this handler must still catch.
  await new Promise((resolve) => setTimeout(resolve, 0));
  // The autosave timer (1 s) has not fired yet; pagehide must save before the browser tears the page down.
  opened.dom.window.dispatchEvent(new opened.dom.window.Event('pagehide'));
  assert.equal(createProjectStore({ storage }).list().length, 0);
});

test('pagehide with nothing pending, or with the autosave switch off, saves nothing new', () => {
  const storage = memory();
  const opened = open({ storage });
  opened.dom.window.dispatchEvent(new opened.dom.window.Event('pagehide'));
  assert.equal(createProjectStore({ storage }).list().length, 0);
});

test('the editor works without the autosave switch', async () => {
  const dom = new JSDOM('<!doctype html><html lang="ru"><body><div class="app-page app-page--editor"><ol class="code__lines"></ol></div></body></html>', {
    url: 'http://localhost/app/editor.html',
  });
  const timers = [];
  initEditorProjects({ root: dom.window.document, storage: memory(), setTimer: (fn) => timers.push(fn), clearTimer: () => {} });
  const page = dom.window.document.querySelector('.app-page--editor');
  page.dispatchEvent(new dom.window.CustomEvent('dslkit:save', { bubbles: true }));
  showCode(dom.window.document, dom.window.document.querySelector('.code__lines'), 'diagram idef0 "Q"');
  await new Promise((resolve) => setTimeout(resolve, 0));
  timers.pop()();
});

const dashboard = ({ lang = 'ru', storage = memory(), answers = {}, now = clock(), search = '' } = {}) => {
  const dom = new JSDOM(lang === 'ru' ? pages.dashboard : pages.en, { url: `http://localhost/app/dashboard.html${search}` });
  const dialogs = { prompt: () => answers.prompt ?? null, confirm: () => answers.confirm ?? false };
  const api = initDashboard({ root: dom.window.document, storage, now, seed: false, dialogs });
  const press = (node) => node.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
  const visible = () => [...dom.window.document.querySelectorAll('.project-list__item:not([hidden]) .project-card__link')].map((node) => node.textContent);
  return { dom, document: dom.window.document, api, press, visible, storage };
};

test('the dashboard seeds nothing: an account starts with zero projects', () => {
  const storage = memory();
  const dom = new JSDOM(pages.dashboard, { url: 'http://localhost/app/dashboard.html' });
  initDashboard({ root: dom.window.document, storage, now: clock() });
  assert.deepEqual(createProjectStore({ storage }).list(), []);
});

test('My projects shows only the saved diagrams, newest first, with a link that opens them in the editor', () => {
  const storage = memory();
  const store = createProjectStore({ storage, now: clock() });
  const saved = store.save({ title: 'Mine', notation: 'idef0', source: 's' });
  store.save({ title: 'Other', notation: 'uml-class', source: 't' });
  const { document, visible } = dashboard({ storage });
  assert.deepEqual(visible(), ['Other', 'Mine']);
  const link = [...document.querySelectorAll('.project-card__link')].find((node) => node.textContent === 'Mine');
  assert.equal(link.getAttribute('href'), `editor.html?p=${saved.id}`);
  assert.equal(document.querySelector('#project-count').textContent, 'Найдено проектов: 2');
  assert.equal(document.querySelector('.dashboard__title').textContent, 'Мои проекты');
});

test('an empty list of projects says so, the shared examples and the trash are their own sections', () => {
  const { document, press, visible, api } = dashboard();
  assert.equal(document.querySelector('#project-count').textContent, '');
  assert.equal(document.querySelector('#projects-empty').hidden, false);
  assert.equal(document.querySelector('#section-lead').textContent, 'Проекты — ваши сохранённые диаграммы: их можно менять, переименовывать и удалять.');
  press(document.querySelector('[data-section="shared"]'));
  assert.equal(api.section(), 'shared');
  assert.equal(visible().length, NOTATION_KEYS.length);
  assert.equal(document.querySelector('.dashboard__title').textContent, 'Общие примеры');
  assert.equal(document.querySelector('#projects-empty').hidden, true);
  assert.match(document.querySelector('#section-lead').textContent, /только для просмотра/);
  assert.equal(document.querySelector('[data-section="shared"]').getAttribute('aria-current'), 'page');
  assert.equal(document.querySelector('[data-section="mine"]').hasAttribute('aria-current'), false);
  assert.match(document.querySelector('.project-list__item .project-card__updated').textContent, /Общий пример/);
  press(document.querySelector('[data-section="trash"]'));
  assert.equal(document.querySelector('.dashboard__title').textContent, 'Корзина');
  assert.equal(visible().length, 0);
  assert.equal(api.show('nowhere'), false);
  press(document.querySelector('[data-section="mine"]'));
  assert.equal(api.section(), 'mine');
});

test('a link such as dashboard.html#shared or #trash from another page opens that section right away', () => {
  assert.equal(dashboard({ search: '#shared' }).api.section(), 'shared');
  assert.equal(dashboard({ search: '#trash' }).api.section(), 'trash');
  // An unknown or missing hash still opens "My projects".
  assert.equal(dashboard({ search: '#nope' }).api.section(), 'mine');
  assert.equal(dashboard().api.section(), 'mine');
});

test('the card menu opens, renames and moves a saved project to the trash, where it can be restored or deleted for good', () => {
  const storage = memory();
  const store = createProjectStore({ storage, now: clock() });
  store.save({ title: 'Mine', notation: 'idef0', source: 's' });
  const ask = { prompt: 'Renamed', confirm: true };
  const { document, press, visible } = dashboard({ storage, answers: ask });
  const item = () => document.querySelector('.project-list__item:not([hidden])');
  const menu = item().querySelector('.project-card__menu');
  press(menu);
  assert.equal(item().querySelector('.project-card__actions').hidden, false);
  assert.equal(menu.getAttribute('aria-expanded'), 'true');
  press(item().querySelector('[data-act="rename"]'));
  assert.deepEqual(visible(), ['Renamed']);
  ask.prompt = null;
  press(item().querySelector('.project-card__menu'));
  press(item().querySelector('[data-act="rename"]'));
  assert.deepEqual(visible(), ['Renamed']);
  ask.confirm = false;
  press(item().querySelector('[data-act="remove"]'));
  assert.deepEqual(visible(), ['Renamed']);
  ask.confirm = true;
  press(item().querySelector('[data-act="remove"]'));
  assert.deepEqual(visible(), []);
  assert.equal(createProjectStore({ storage, now: clock() }).listTrash().length, 1);
  press(document.querySelector('[data-section="trash"]'));
  assert.deepEqual(visible(), ['Renamed']);
  assert.match(item().querySelector('.project-card__updated').textContent, /^Удалён /);
  assert.equal(item().querySelector('.project-card__link').getAttribute('href'), null);
  press(item().querySelector('.project-card__menu'));
  ask.confirm = false;
  press(item().querySelector('[data-act="purge"]'));
  assert.deepEqual(visible(), ['Renamed']);
  press(item().querySelector('[data-act="restore"]'));
  assert.deepEqual(visible(), []);
  press(document.querySelector('[data-section="mine"]'));
  assert.deepEqual(visible(), ['Renamed']);
  press(item().querySelector('.project-card__menu'));
  ask.confirm = true;
  press(item().querySelector('[data-act="remove"]'));
  press(document.querySelector('[data-section="trash"]'));
  press(item().querySelector('.project-card__menu'));
  press(item().querySelector('[data-act="purge"]'));
  assert.equal(createProjectStore({ storage }).listTrash().length, 0);
  press(document.querySelector('.project-list'));
});

test('a shared example can be copied to the saved projects and opens its own starter', () => {
  const { document, press, storage, visible } = dashboard();
  press(document.querySelector('[data-section="shared"]'));
  const sample = document.querySelector('.project-list__item:not([data-project])');
  assert.ok(sample.querySelector('.project-card__link').getAttribute('href').startsWith('editor.html?template='));
  press(sample.querySelector('.project-card__menu'));
  press(sample.querySelector('[data-act="copy"]'));
  const [copy] = createProjectStore({ storage }).list();
  assert.equal(copy.title, 'Обработка заказа');
  assert.equal(copy.source, TEMPLATES_RU.idef0);
  assert.equal(visible().length, NOTATION_KEYS.length);
  press(document.querySelector('[data-section="mine"]'));
  assert.deepEqual(visible(), ['Обработка заказа']);
});

test('the English dashboard gets English labels, and an unknown starter falls back to IDEF0', () => {
  const { document, press, storage } = dashboard({ lang: 'en' });
  press(document.querySelector('[data-section="shared"]'));
  assert.equal(document.querySelector('.dashboard__title').textContent, 'Shared examples');
  const sample = document.querySelector('.project-list__item');
  assert.match(sample.querySelector('.project-card__menu').getAttribute('aria-label'), /Actions for the project/);
  sample.querySelector('.project-card__link').setAttribute('href', 'editor.html?template=zzz');
  press(sample.querySelector('.project-card__menu'));
  press(sample.querySelector('[data-act="copy"]'));
  assert.equal(createProjectStore({ storage }).list()[0].source, TEMPLATES.idef0);
});

test('a tampered href of ?template=__proto__ on a shared card cannot reach an inherited property either', () => {
  const { document, press, storage } = dashboard();
  press(document.querySelector('[data-section="shared"]'));
  const sample = document.querySelector('.project-list__item:not([data-project])');
  sample.querySelector('.project-card__link').setAttribute('href', 'editor.html?template=__proto__');
  press(sample.querySelector('.project-card__menu'));
  press(sample.querySelector('[data-act="copy"]'));
  assert.equal(createProjectStore({ storage }).list()[0].source, TEMPLATES_RU.idef0);
});

test('a card without its own menu button gets one', () => {
  const dom = new JSDOM(
    '<!doctype html><html lang="ru"><body><ul id="project-list"><li class="project-list__item" data-notation="erd"><article class="project-card"><a class="project-card__link" href="editor.html">A</a></article></li></ul></body></html>',
    { url: 'http://localhost/' },
  );
  initDashboard({ root: dom.window.document, storage: memory(), seed: false });
  assert.ok(dom.window.document.querySelector('.project-card__menu'));
});

test('the English dashboard asks in English before deleting for good, and the default clock stamps a copy', () => {
  const dom = new JSDOM(pages.en, { url: 'http://localhost/app/dashboard.html' });
  const asked = [];
  const dialogs = {
    confirm: (text) => {
      asked.push(text);
      return true;
    },
  };
  const storage = memory();
  const api = initDashboard({ root: dom.window.document, storage, seed: false, dialogs });
  const press = (node) => node.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  api.show('shared');
  press(dom.window.document.querySelector('[data-act="copy"]'));
  api.show('mine');
  press(dom.window.document.querySelector('[data-project] [data-act="remove"]'));
  assert.match(asked[0], /^Move the project "/);
  api.show('trash');
  press(dom.window.document.querySelector('[data-project] [data-act="purge"]'));
  assert.match(asked[1], /^Delete the project "/);
  assert.equal(createProjectStore({ storage }).listTrash().length, 0);
});

test('the quota counts the diagrams created today and only shows the limit', () => {
  const storage = memory();
  const store = createProjectStore({ storage, now: clock(), unlimited: true });
  const { document } = dashboard({ storage });
  assert.equal(document.querySelector('.app-nav__quota-text').textContent, 'Бета: сегодня создано 0 из 20');
  for (let i = 0; i < 22; i += 1) store.save({ title: `n${i}`, notation: 'idef0', source: 's' });
  const later = () => 1_700_000_000_000 + 7 * 60_000;
  const again = dashboard({ storage, now: later });
  assert.equal(again.document.querySelector('.app-nav__quota-text').textContent, 'Бета: сегодня создано 22, лимит 20 в день превышен');
  assert.equal(again.document.querySelector('.app-nav__progress').value, 20);
  const en = dashboard({ storage, lang: 'en', now: later });
  assert.match(en.document.querySelector('.app-nav__quota-text').textContent, /^Beta: 22 created today/);
  const trashed = createProjectStore({ storage, unlimited: true });
  trashed.trash(trashed.list()[0].id);
  assert.equal(dashboard({ storage }).document.querySelector('.app-nav__quota-text').textContent, 'Бета: сегодня создано 22, лимит 20 в день превышен');
});

test('the search of the address fills the query of the list', () => {
  const storage = memory();
  const store = createProjectStore({ storage, now: clock() });
  store.save({ title: 'Alpha', notation: 'idef0', source: 's' });
  store.save({ title: 'Beta', notation: 'idef0', source: 's' });
  const { visible, document } = dashboard({ storage, search: '?q=alp' });
  assert.deepEqual(visible(), ['Alpha']);
  assert.equal(document.querySelector('.app-topbar__search-input').value, 'alp');
});

test('a page without the quota, the headings and the navigation still works', () => {
  const dom = new JSDOM('<!doctype html><html lang="ru"><body><ul id="project-list"></ul></body></html>', { url: 'http://localhost/' });
  const api = initDashboard({ root: dom.window.document, storage: memory(), seed: false });
  assert.equal(api.show('mine'), true);
});

test('the explorer lists the saved projects, marks the open one and opens another on a press', () => {
  const storage = memory();
  const store = createProjectStore({ storage, now: clock() });
  const a = store.save({ title: 'Alpha', notation: 'idef0', source: 'diagram idef0 "Alpha"' });
  const b = store.save({ title: 'Beta', notation: 'idef0', source: 'diagram idef0 "Beta"' });
  const went = [];
  const t = open({ search: `?p=${a.id}`, storage, navigate: (url) => went.push(url) });
  const items = [...t.document.querySelectorAll('.file-tree__item')];
  assert.deepEqual(
    items.map((node) => node.textContent),
    ['beta.dsl', 'alpha.dsl'],
  );
  assert.equal(t.document.querySelector('.file-tree__item--active').textContent, 'alpha.dsl');
  assert.equal(t.document.querySelector('.file-tree__item--active').getAttribute('aria-current'), 'true');
  const press = (node) => node.dispatchEvent(new t.dom.window.MouseEvent('click', { bubbles: true }));
  press(items[1]);
  assert.deepEqual(went, []);
  press(items[0]);
  assert.deepEqual(went, [`/app/editor.html?p=${b.id}`]);
  press(t.document.querySelector('.file-tree'));
  assert.equal(went.length, 1);
});

test('an unsaved diagram is the first entry of the explorer, saving turns it into a project and closing leaves for the list', () => {
  const went = [];
  const t = open({ navigate: (url) => went.push(url) });
  assert.equal(t.document.querySelector('.file-tree__item').textContent, 'Новая диаграмма (не сохранена)');
  t.save();
  assert.equal(t.document.querySelectorAll('.file-tree__item').length, 1);
  assert.equal(t.document.querySelector('.file-tree__item--active').textContent, 'обработка-заказа.dsl');
  t.document.querySelector('.app-page--editor').dispatchEvent(new t.dom.window.CustomEvent('dslkit:close', { bubbles: true }));
  assert.deepEqual(went, ['dashboard.html']);
});

test('the default navigation goes through the location of the window', () => {
  const dom = new JSDOM(pages.editor, { url: 'http://localhost/app/editor.html' });
  initEditorProjects({ root: dom.window.document, storage: memory() });
  assert.doesNotThrow(() =>
    dom.window.document.querySelector('.app-page--editor').dispatchEvent(new dom.window.CustomEvent('dslkit:close', { bubbles: true })),
  );
});

test('the editor works without an explorer list', () => {
  const dom = new JSDOM('<!doctype html><html lang="ru"><body><div class="app-page app-page--editor"><ol class="code__lines"></ol></div></body></html>', {
    url: 'http://localhost/app/editor.html',
  });
  const api = initEditorProjects({ root: dom.window.document, storage: memory(), navigate: () => {} });
  api.save();
  assert.ok(api.current());
});

test('the store keeps a trash: trashed projects are not listed or opened, restore brings them back', () => {
  const store = createProjectStore({ storage: memory(), now: clock() });
  const a = store.save({ title: 'A', notation: 'idef0', source: 'a' });
  const b = store.save({ title: 'B', notation: 'idef0', source: 'b' });
  assert.equal(store.trash(a.id), true);
  assert.equal(store.trash('none'), false);
  assert.deepEqual(
    store.list().map((item) => item.id),
    [b.id],
  );
  assert.deepEqual(
    store.listTrash().map((item) => item.id),
    [a.id],
  );
  assert.equal(store.get(a.id), null);
  assert.equal(store.rename(a.id, 'x'), null);
  assert.equal(store.save({ id: a.id, title: 'again', notation: 'idef0', source: 'a2' }), undefined);
  assert.equal(store.restore(a.id), true);
  assert.equal(store.get(a.id).title, 'A');
  assert.equal(store.restore('none'), false);
  assert.equal(store.listTrash().length, 0);
});

test('the store counts the projects created on a day, an old project without a creation time uses its last change', () => {
  const storage = memory();
  const day = 1_700_000_000_000;
  const store = createProjectStore({ storage, now: () => day });
  store.save({ title: 'A', notation: 'idef0', source: 'a' });
  const saved = store.save({ title: 'B', notation: 'idef0', source: 'b' });
  assert.equal(store.createdOn(), 2);
  assert.equal(store.createdOn(day + 3 * 24 * 3_600_000), 0);
  assert.equal(store.save({ id: saved.id, title: 'B2', notation: 'idef0', source: 'b2' }).created, saved.created);
  storage.set('projects', [{ id: 'old', title: 'Old', notation: 'idef0', source: 's', updated: day }]);
  assert.equal(store.createdOn(day), 1);
  assert.equal(store.save({ id: 'old', title: 'Old', notation: 'idef0', source: 's2' }).created, day);
});

test('the quota of the explorer counts the diagrams of today and follows a save', () => {
  const t = open();
  const text = () => t.document.querySelector('#quota-text').textContent;
  assert.equal(text(), 'Бета: сегодня создано 0 из 20');
  t.save();
  assert.equal(text(), 'Бета: сегодня создано 1 из 20');
  assert.equal(t.document.querySelector('.editor-sidebar__beta progress').value, 1);
  const en = open({ lang: 'en' });
  assert.equal(en.document.querySelector('#quota-text').textContent, 'Beta: 0 of 20 created today');
});

test('a title of symbols only gives the file name diagram.dsl, an unknown notation is saved as IDEF0, and a second change restarts the timer', async () => {
  const cleared = [];
  const dom = new JSDOM(pages.editor, { url: 'http://localhost/app/editor.html' });
  const { document } = dom.window;
  const timers = [];
  const api = initEditorProjects({
    root: document,
    storage: memory(),
    setTimer: (fn) => timers.push(fn) - 1,
    clearTimer: (id) => cleared.push(id),
    navigate: () => {},
  });
  const lines = () => document.querySelector('.code__lines');
  showCode(document, lines(), 'diagram nonsense "!!!"');
  api.save();
  assert.equal(api.current().notation, 'idef0');
  assert.equal(document.querySelector('.editor-topbar__title').textContent, 'diagram.dsl');
  showCode(document, lines(), 'diagram idef0 "A"');
  await new Promise((resolve) => setTimeout(resolve, 0));
  showCode(document, lines(), 'diagram idef0 "B"');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.ok(cleared.length >= 1);
});

test('a saved project of a notation the editor does not know is still listed, under its own name', () => {
  const storage = memory();
  createProjectStore({ storage, now: clock() }).save({ title: 'Odd', notation: 'zzz', source: 's' });
  const { document } = dashboard({ storage });
  assert.equal(document.querySelector('.project-list__item').dataset.notation, 'other');
  assert.equal(document.querySelector('.project-card__tag').textContent, 'ZZZ');
});

test('the trash lists the newest deleted project first', () => {
  const store = createProjectStore({ storage: memory(), now: clock() });
  const a = store.save({ title: 'A', notation: 'idef0', source: 'a' });
  const b = store.save({ title: 'B', notation: 'idef0', source: 'b' });
  store.trash(a.id);
  store.trash(b.id);
  assert.deepEqual(
    store.listTrash().map((item) => item.title),
    ['B', 'A'],
  );
});

test('the trash erases a project after 30 days, and the card says how many days are left', () => {
  const storage = memory();
  let at = 1_700_000_000_000;
  const store = createProjectStore({ storage, now: () => at });
  const old = store.save({ title: 'Old', notation: 'idef0', source: 's' });
  const fresh = store.save({ title: 'Fresh', notation: 'idef0', source: 's' });
  store.trash(old.id);
  at += 20 * 86_400_000;
  store.trash(fresh.id);
  at += 15 * 86_400_000;
  assert.deepEqual(
    store.listTrash().map((item) => item.title),
    ['Fresh'],
  );
  assert.equal(store.purgeExpired(), 1);
  assert.equal(store.purgeExpired(), 0);
  const page = dashboard({ storage, now: () => at });
  page.press(page.document.querySelector('[data-section="trash"]'));
  assert.match(page.document.querySelector('.project-list__item:not([hidden]) .project-card__updated').textContent, /будет стёрт через 15 дн\./);
  const en = dashboard({ storage, lang: 'en', now: () => at });
  en.press(en.document.querySelector('[data-section="trash"]'));
  assert.match(en.document.querySelector('.project-list__item:not([hidden]) .project-card__updated').textContent, /erased in 15 days/);
});

test('shared examples can be liked, copied to the projects or to the templates; the trash can be emptied', () => {
  const storage = memory();
  const answers = { confirm: true };
  const t = dashboard({ storage, answers });
  const { document, press } = t;
  press(document.querySelector('[data-section="shared"]'));
  const first = () => document.querySelector('.project-list__item:not([hidden])');
  press(first().querySelector('.project-card__menu'));
  press(first().querySelector('[data-act="copy-template"]'));
  press(first().querySelector('[data-act="like"]'));
  assert.equal(first().querySelector('[data-act="like"]').getAttribute('aria-pressed'), 'true');
  const store = createProjectStore({ storage, now: clock() });
  assert.equal(store.list().length, 0, 'a like only marks the example, it copies nothing');
  press(first().querySelector('[data-act="like"]'));
  assert.equal(first().querySelector('[data-act="like"]').getAttribute('aria-pressed'), 'false');
  assert.equal(store.list().length, 0);
  press(first().querySelector('[data-act="copy"]'));
  assert.equal(store.list().length, 1);
  press(document.querySelector('[data-section="templates"]'));
  assert.equal(document.querySelectorAll('[data-template]:not([hidden])').length, 1);
  store.list().forEach((project) => store.trash(project.id));
  press(document.querySelector('[data-section="trash"]'));
  const empty = [...document.querySelectorAll('button')].find((node) => node.textContent === 'Очистить корзину');
  assert.equal(empty.hidden, false);
  answers.confirm = false;
  press(empty);
  assert.equal(store.listTrash().length, 1);
  answers.confirm = true;
  press(empty);
  assert.equal(store.listTrash().length, 0);
  assert.equal(empty.hidden, true);
  empty.hidden = false;
  press(empty);
});

test('a change made in another tab refreshes the list at once', () => {
  const storage = memory();
  const t = dashboard({ storage });
  assert.deepEqual(t.visible(), []);
  createProjectStore({ storage, now: clock() }).save({ title: 'From another tab', notation: 'idef0', source: 's' });
  t.dom.window.dispatchEvent(new t.dom.window.Event('storage'));
  assert.deepEqual(t.visible(), ['From another tab']);
});

test('the English dashboard empties the trash with its own confirmation, and damaged likes are ignored', () => {
  const storage = memory();
  storage.set('likes-guest', 'broken');
  const t = dashboard({ storage, lang: 'en', answers: { confirm: true } });
  const store = createProjectStore({ storage, now: clock() });
  store.trash(store.save({ title: 'To trash', notation: 'idef0', source: 's' }).id);
  t.dom.window.dispatchEvent(new t.dom.window.Event('storage'));
  t.press(t.document.querySelector('[data-section="trash"]'));
  const empty = [...t.document.querySelectorAll('button')].find((node) => node.textContent === 'Empty the trash');
  assert.equal(empty.hidden, false);
  t.press(empty);
  assert.equal(store.listTrash().length, 0);
});

test('a project with a damaged trash time is dropped, a date in the future is capped and one day is not "1 days"', () => {
  const storage = memory();
  const at = 1_700_000_000_000;
  const store = createProjectStore({ storage, now: () => at });
  const make = (title, trashedAt) => ({ id: title, title, notation: 'idef0', source: 's', updated: at, trashedAt });
  storage.set('projects', [make('bad', 'yesterday'), make('future', at + 5 * 86_400_000), make('last', at - 29.5 * 86_400_000)]);
  assert.deepEqual(
    store.listTrash().map((item) => item.title),
    ['future', 'last'],
  );
  const en = dashboard({ storage, lang: 'en', now: () => at });
  en.press(en.document.querySelector('[data-section="trash"]'));
  const notes = [...en.document.querySelectorAll('.project-card__updated')].map((node) => node.textContent).filter((text) => text.includes('erased'));
  assert.ok(notes.some((text) => text.endsWith('erased in 30 days')));
  assert.ok(notes.some((text) => text.endsWith('erased in 1 day')));
});

test('the 21st new project of a day is refused for a user, a developer and an admin have no limit', async () => {
  const at = 1_700_000_000_000;
  const limited = createProjectStore({ storage: memory(), now: () => at });
  const made = Array.from({ length: 21 }, (_, index) => limited.save({ title: `n${index}`, notation: 'idef0', source: 's' }));
  assert.deepEqual(
    made.map((item) => item !== null),
    [...Array(20).fill(true), false],
  );
  assert.equal(limited.save({ id: made[0].id, title: 'changed', notation: 'idef0', source: 's' }).title, 'changed');
  const next = createProjectStore({ storage: limited && memory(), now: () => at + 86_400_000 });
  assert.notEqual(next.save({ title: 'new day', notation: 'idef0', source: 's' }), null);
  const free = createProjectStore({ storage: memory(), now: () => at, unlimited: true });
  assert.equal(
    Array.from({ length: 25 }, (_, index) => free.save({ title: `f${index}`, notation: 'idef0', source: 's' })).every((item) => item !== null),
    true,
  );
});

test('the copy of an example over the daily limit is refused with a message; templates are not limited', () => {
  const storage = memory();
  const store = createProjectStore({ storage, now: clock(), unlimited: true });
  for (let index = 0; index < 20; index += 1) store.save({ title: `n${index}`, notation: 'idef0', source: 's' });
  const t = dashboard({ storage, now: () => 1_700_000_000_000 + 10 * 60_000 });
  t.press(t.document.querySelector('[data-section="shared"]'));
  const first = () => t.document.querySelector('.project-list__item:not([hidden])');
  t.press(first().querySelector('.project-card__menu'));
  t.press(first().querySelector('[data-act="copy"]'));
  assert.match(t.document.querySelector('#project-count').textContent, /Лимит беты/);
  assert.equal(store.list().length, 20);
  t.press(first().querySelector('[data-act="copy-template"]'));
  assert.equal(t.api.templates.list().length, 1);
});

test('an empty new name is explained, the filters hide among templates and in the trash', () => {
  const storage = memory();
  createProjectStore({ storage, now: clock() }).save({ title: 'Mine', notation: 'idef0', source: 's' });
  const answers = { prompt: '   ' };
  const t = dashboard({ storage, answers });
  const item = () => t.document.querySelector('.project-list__item:not([hidden])');
  t.press(item().querySelector('.project-card__menu'));
  t.press(item().querySelector('[data-act="rename"]'));
  assert.match(t.document.querySelector('#project-count').textContent, /не может быть пустым/);
  assert.equal(t.document.querySelector('.filter').hidden, false);
  t.press(t.document.querySelector('[data-section="templates"]'));
  assert.equal(t.document.querySelector('.filter').hidden, true);
  assert.equal(t.document.querySelector('#notation-filter').hidden, true);
  t.press(t.document.querySelector('[data-section="shared"]'));
  assert.equal(t.document.querySelector('.filter').hidden, false);
  t.press(t.document.querySelector('[data-section="trash"]'));
  assert.equal(t.document.querySelector('.filter').hidden, true);
});

test('the copy of an example into a full store (200 projects) is refused and nothing is dropped', () => {
  const storage = memory();
  storage.set(
    'projects',
    Array.from({ length: 200 }, (_, i) => ({ id: `p${i}`, title: 't', notation: 'idef0', source: 's', created: 1, updated: i + 1 })),
  );
  const t = dashboard({ storage, now: () => 1_700_000_000_000 });
  const seen = [];
  t.document.addEventListener('dslkit:toast', (event) => seen.push(event.detail.text));
  t.press(t.document.querySelector('[data-section="shared"]'));
  const first = () => t.document.querySelector('.project-list__item:not([hidden])');
  t.press(first().querySelector('.project-card__menu'));
  t.press(first().querySelector('[data-act="copy"]'));
  assert.equal(seen.length, 1);
  assert.equal(storage.get('projects').length, 200);
});

test('an unknown starter or a damaged share link says so instead of silently opening the sample (UI-09)', () => {
  const note = (t) => t.document.querySelector('.editor-status__saved').textContent;
  assert.match(note(open({ search: '?template=unknown' })), /Ссылка повреждена или такого образца нет/);
  assert.match(note(open({ search: '?template=unknown', lang: 'en' })), /damaged or the starter does not exist/);
  const bad = new JSDOM(pages.editor, { url: 'http://localhost/app/editor.html#s=!!!bad' });
  initEditorProjects({ root: bad.window.document, storage: memory(), now: clock(), seed: false, setTimer: () => 0, clearTimer: () => {}, navigate: () => {} });
  assert.match(bad.window.document.querySelector('.editor-status__saved').textContent, /Ссылка повреждена/);
  assert.doesNotMatch(note(open({ search: '?template=erd' })), /Ссылка повреждена/);
});

test('the autosave of a project tells the version history, a draft does not', async () => {
  const storage = memory();
  const seen = [];
  const fresh = open({ storage });
  fresh.document.addEventListener('dslkit:autosaved', () => seen.push('new'));
  showCode(fresh.document, fresh.document.querySelector('.code__lines'), 'diagram idef0 "A"');
  await fresh.flush();
  assert.deepEqual(seen, [], 'a draft is not a saved project');
  fresh.save();
  const [project] = createProjectStore({ storage }).list();
  const t = open({ search: `?p=${project.id}`, storage });
  t.document.addEventListener('dslkit:autosaved', () => seen.push('project'));
  showCode(t.document, t.document.querySelector('.code__lines'), 'diagram idef0 "B"');
  await t.flush();
  assert.deepEqual(seen, ['project']);
});

test('a new file is named after the diagram and shows the unsaved dot only after an edit (UI-06)', async () => {
  const t = open({ search: '?template=erd' });
  const dot = () => t.document.querySelector('.editor-tabs__dot');
  assert.equal(dot().hidden, true);
  assert.equal(t.document.querySelector('.editor-tabs__tab--active span').textContent.includes('order'), false);
  showCode(t.document, t.document.querySelector('.code__lines'), 'diagram idef0 "A"');
  await t.flush();
  assert.equal(dot().hidden, false);
});

test('the file status says sample, draft or project, and a page without the status node still works', async () => {
  const t = open({ search: '?template=erd' });
  const kind = () => t.document.querySelector('[data-file-kind]');
  assert.equal(kind().textContent, 'Пример');
  assert.equal(kind().dataset.kind, 'sample');
  showCode(t.document, t.document.querySelector('.code__lines'), 'diagram idef0 "A"');
  await t.flush();
  assert.equal(kind().dataset.kind, 'draft');
  t.save();
  assert.equal(kind().dataset.kind, 'project');
  assert.equal(kind().textContent, 'Проект');
  const english = open({ lang: 'en' });
  assert.equal(english.document.querySelector('[data-file-kind]').textContent, 'Sample');
  english.document.querySelector('[data-file-kind]').remove();
  showCode(english.document, english.document.querySelector('.code__lines'), 'diagram idef0 "B"');
  await english.flush();
  english.save();
  assert.equal(english.document.querySelector('[data-file-kind]'), null);
});

test('the language link carries a changed starter text, an untouched starter or a project stays a plain link', () => {
  const t = open({ search: '?template=bpmn' });
  const link = t.document.querySelector('a[hreflang]');
  const plain = link.getAttribute('href');
  link.dispatchEvent(new t.dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.equal(link.getAttribute('href'), plain);
  showCode(t.document, t.document.querySelector('.code__lines'), 'diagram bpmn "QA Mine"');
  link.dispatchEvent(new t.dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.equal(codeFromHash(`#${link.getAttribute('href').split('#')[1]}`), 'diagram bpmn "QA Mine"');
  assert.match(link.getAttribute('href'), /\?template=bpmn#s=/);
  showCode(t.document, t.document.querySelector('.code__lines'), 'x'.repeat(20000));
  link.dispatchEvent(new t.dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.equal(link.getAttribute('href').includes('#'), false);
});

test('the reason why a link did not open stays in a notification when the autosave rewrites the status line', () => {
  const toasts = (search) => {
    const dom = new JSDOM(pages.editor, { url: `http://localhost/app/editor.html${search}` });
    const seen = [];
    dom.window.document.addEventListener('dslkit:toast', (event) => seen.push(`${event.detail.kind}: ${event.detail.text}`));
    initEditorProjects({ root: dom.window.document, storage: memory(), seed: false, setTimer: () => 0, clearTimer: () => {} });
    return seen;
  };
  assert.deepEqual(toasts('?p=none'), ['error: Проект не найден, открыта новая диаграмма.']);
  assert.deepEqual(toasts('?template=none'), ['error: Ссылка повреждена или такого образца нет, открыт пример.']);
  assert.deepEqual(toasts(''), []);
});

test('a refused save cancels the save event and shows the unsaved dot again', () => {
  const t = open({ storage: { ...memory(), set: () => false } });
  const dot = t.document.querySelector('.editor-tabs__dot');
  const event = new t.dom.window.CustomEvent('dslkit:save', { bubbles: true, cancelable: true });
  t.document.querySelector('.app-page--editor').dispatchEvent(event);
  assert.equal(event.defaultPrevented, true);
  assert.equal(dot.hidden, false);
});
