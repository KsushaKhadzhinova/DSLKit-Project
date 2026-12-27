import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { NOTATION_KEYS } from '../../site/js/notations/index.js';
import { initDashboard } from '../../site/js/components/dashboard.js';
import { initEditorProjects } from '../../site/js/components/editor-projects.js';
import { starterProjects } from '../../site/js/storage/seeds.js';
import { createAccountStore } from '../../site/js/storage/accounts.js';
import { createProjectStore, createTemplateStore } from '../../site/js/storage/projects.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const memory = () => createStorage(createMemoryBackend());
const dashboard = readFileSync('site/app/dashboard.html', 'utf8');
const editor = readFileSync('site/app/editor.html', 'utf8');
const NOW = 1_800_000_000_000;
const samples = [
  { title: 'One', notation: 'idef0', source: 'a', age: 1000, published: true },
  { title: 'Two', notation: 'erd', source: 'b', age: 5000, published: false },
];
const cards = (document) => [...document.querySelectorAll('[data-project]')].map((item) => item.querySelector('.project-card__link').textContent.trim());

test('the first seed fills an empty list once, with different ages and a published mark on some', () => {
  const store = createProjectStore({ storage: memory(), now: () => NOW });
  assert.equal(store.seed(samples), true);
  const [one, two] = store.list();
  assert.equal(one.title, 'One');
  assert.equal(one.published, true);
  assert.equal(one.updated, NOW - 1000);
  assert.equal(two.published, undefined);
  assert.equal(two.updated, NOW - 5000);
  assert.notEqual(one.id, two.id);
  assert.equal(store.seed(samples), false);
});

test('deleted seeds do not come back, and a list with projects is not seeded', () => {
  const store = createProjectStore({ storage: memory(), now: () => NOW });
  store.seed(samples);
  store.list().forEach((project) => store.remove(project.id));
  assert.equal(store.seed(samples), false);
  assert.equal(store.list().length, 0);
  const used = createProjectStore({ storage: memory(), now: () => NOW });
  used.save({ title: 'Mine', notation: 'idef0', source: 'x' });
  assert.equal(used.seed(samples), false);
  assert.equal(used.list().length, 1);
});

test('a storage that refuses to save does not seed', () => {
  const broken = { get: () => null, set: () => false, remove: () => true };
  assert.equal(createProjectStore({ storage: broken }).seed(samples), false);
});

test('seeds are not counted into the daily quota, and an edited seed keeps its marks', () => {
  const store = createProjectStore({ storage: memory(), now: () => NOW });
  store.seed(samples);
  assert.equal(store.createdOn(), 0);
  const edited = store.save({ id: store.list()[0].id, title: 'One v2', notation: 'idef0', source: 'c' });
  assert.equal(edited.seed, true);
  assert.equal(edited.published, true);
  assert.equal(store.createdOn(), 0);
  store.save({ title: 'New', notation: 'idef0', source: 'n' });
  assert.equal(store.createdOn(), 1);
});

test('every user has projects of their own, a guest has the shared ones', () => {
  const storage = memory();
  const guest = createProjectStore({ storage });
  const first = createProjectStore({ storage, owner: 'u1' });
  const second = createProjectStore({ storage, owner: 'u2' });
  guest.save({ title: 'Guest', notation: 'idef0', source: 'g' });
  first.save({ title: 'First', notation: 'idef0', source: 'f' });
  assert.deepEqual(
    [guest, first, second].map((store) => store.list().map((project) => project.title)),
    [['Guest'], ['First'], []],
  );
  assert.equal(storage.get('projects.u1').length, 1);
});

test('a new account and a guest start with zero projects: the dashboard and the editor seed nothing, the examples stay in the gallery', async () => {
  const storage = memory();
  const window = new JSDOM(dashboard, { url: 'http://localhost/' }).window;
  const api = initDashboard({ root: window.document, storage });
  assert.equal(cards(window.document).length, 0);
  assert.equal(api.store.list().length, 0);
  assert.equal(api.store.createdOn(), 0);
  assert.equal(storage.get('projects'), null);
  assert.equal(storage.get('seeded'), null);
  await createAccountStore({ storage }).register({ name: 'Ксения', email: 'k@example.com', password: 'correct horse' });
  const english = new JSDOM(readFileSync('site/en/app/dashboard.html', 'utf8'), { url: 'http://localhost/' }).window;
  const own = initDashboard({ root: english.document, storage });
  assert.equal(cards(english.document).length, 0);
  assert.equal(own.store.list().length, 0);
  assert.equal(english.document.querySelector('#projects-empty').hidden, false);
  assert.equal(english.document.querySelector('#projects-empty .dashboard__empty-title').textContent, 'No projects yet');
  assert.equal(english.document.querySelector('[data-empty-templates]').getAttribute('href'), 'welcome.html');
  assert.equal(english.document.querySelector('[data-empty-blank]').getAttribute('href'), 'editor.html');
  assert.equal(english.document.querySelector('#project-count').textContent, '');
  const editorPage = new JSDOM(editor, { url: 'http://localhost/app/editor.html' });
  assert.equal(initEditorProjects({ root: editorPage.window.document, storage, navigate: () => {} }).store.list().length, 0);
  const gallery = new JSDOM(dashboard, { url: 'http://localhost/#shared' }).window;
  initDashboard({ root: gallery.document, storage });
  assert.equal(gallery.document.querySelectorAll('.project-list__item:not([hidden])').length, NOTATION_KEYS.length);
});

test('an existing user keeps the examples that an older version seeded, and the empty state stays away', () => {
  const storage = memory();
  const old = createProjectStore({ storage, now: () => NOW });
  old.seed(starterProjects());
  const window = new JSDOM(dashboard, { url: 'http://localhost/' }).window;
  const api = initDashboard({ root: window.document, storage });
  assert.equal(cards(window.document).length, NOTATION_KEYS.length);
  assert.equal(window.document.querySelectorAll('[data-project] .badge').length, 13);
  assert.equal(api.store.createdOn(), 0);
  assert.equal(window.document.querySelector('#projects-empty').hidden, true);
});

test('the editor of a signed-in user saves into the projects of that user', async () => {
  const storage = memory();
  const { user } = await createAccountStore({ storage }).register({ name: 'Ксения', email: 'k@example.com', password: 'correct horse' });
  const dom = new JSDOM(editor, { url: 'http://localhost/app/editor.html' });
  initEditorProjects({ root: dom.window.document, storage, navigate: () => {}, seed: false });
  dom.window.document.querySelector('.app-page--editor').dispatchEvent(new dom.window.CustomEvent('dslkit:save', { bubbles: true }));
  assert.equal(storage.get(`projects.${user.id}`).length, 1);
  assert.equal(storage.get('projects'), null);
});

test('the explorer groups the examples under a folded folder, keeps own files on top and tells equal names apart', () => {
  const storage = memory();
  const store = createProjectStore({ storage, now: () => NOW });
  store.seed([
    { title: 'Shop', notation: 'erd', source: 'diagram erd "Shop"\n', age: 1000 },
    { title: 'Shop', notation: 'uml-class', source: 'diagram uml class "Shop"\n', age: 2000 },
    { title: 'Plain', notation: 'idef0', source: 'diagram idef0 "Plain"\n', age: 3000 },
  ]);
  const dom = new JSDOM(editor, { url: 'http://localhost/app/editor.html' });
  const { document } = dom.window;
  initEditorProjects({ root: document, storage, navigate: () => {}, seed: false });
  const folder = document.querySelector('.file-tree__examples');
  assert.equal(folder.open, false);
  assert.match(folder.querySelector('summary').textContent, /^Примеры \(3\)$/);
  const names = [...folder.querySelectorAll('.file-tree__item')].map((item) => item.textContent);
  assert.equal(new Set(names).size, 3);
  assert.ok(names.includes('shop-erd.dsl') && names.includes('shop-uml-class.dsl') && names.includes('plain.dsl'));
  const own = [...document.querySelectorAll('.file-tree > li > .file-tree__item')];
  assert.equal(own.length, 1);
});

test('the explorer opens the folder of the examples when one of them is the open file, and the title follows the file', () => {
  const storage = memory();
  const store = createProjectStore({ storage, now: () => NOW });
  store.seed([{ title: 'Order', notation: 'idef0', source: 'diagram idef0 "Order"\n', age: 1000 }]);
  const id = store.list()[0].id;
  const dom = new JSDOM(editor, { url: `http://localhost/app/editor.html?p=${id}` });
  const { document } = dom.window;
  initEditorProjects({ root: document, storage, navigate: () => {}, seed: false });
  assert.equal(document.querySelector('.file-tree__examples').open, true);
  assert.equal(document.title, 'Редактор order.dsl – DSLKit');
  const starter = new JSDOM(editor, { url: 'http://localhost/app/editor.html?template=erd' });
  initEditorProjects({ root: starter.window.document, storage: memory(), navigate: () => {}, seed: false });
  assert.equal(starter.window.document.title, 'Редактор ERD – DSLKit');
  assert.equal(starter.window.document.querySelector('h1').textContent, 'Редактор ERD');
});

test('a starter without a known notation is titled as IDEF0, and a page without a heading still gets its title', () => {
  const storage = memory();
  const saved = createTemplateStore({ storage, now: () => NOW }).save({ title: 'Odd', notation: 'idef0', source: 'not a diagram' });
  const dom = new JSDOM(editor, { url: `http://localhost/app/editor.html?my=${saved.id}` });
  dom.window.document.querySelector('h1').remove();
  initEditorProjects({ root: dom.window.document, storage, navigate: () => {}, seed: false });
  assert.equal(dom.window.document.title, 'Редактор IDEF0 – DSLKit');
});

test('the Templates page says a template is not the user project, and every card offers to use it', () => {
  for (const [file, note, caption] of [
    ['site/app/welcome.html', /не ваши и не меняются/, 'Использовать шаблон'],
    ['site/en/app/welcome.html', /not yours and never change/, 'Use template'],
  ]) {
    const { document } = new JSDOM(readFileSync(file, 'utf8')).window;
    assert.match(document.querySelector('.welcome__note').textContent, note);
    const captions = [...document.querySelectorAll('.template-card__caption')].map((item) => item.textContent);
    assert.equal(captions.length, 6);
    assert.ok(captions.every((text) => text === caption));
  }
});
