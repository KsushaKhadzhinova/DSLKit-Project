import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { readCode, showCode } from '../../site/js/components/code-lines.js';
import { initDashboard } from '../../site/js/components/dashboard.js';
import { initEditorProjects } from '../../site/js/components/editor-projects.js';
import { createProjectStore, createTemplateStore } from '../../site/js/storage/projects.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const pages = {
  editor: readFileSync('site/app/editor.html', 'utf8'),
  dashboard: readFileSync('site/app/dashboard.html', 'utf8'),
};
const memory = () => createStorage(createMemoryBackend());

// Two tabs of the same browser: a write of one raises a `storage` event in every other one, as localStorage does.
const tabs = (limit = 60) => {
  const backend = createMemoryBackend();
  const windows = [];
  const written = [];
  const connect = (window) => {
    const storage = createStorage({
      ...backend,
      setItem(key, value) {
        const same = backend.getItem(key) === String(value);
        backend.setItem(key, value);
        if (same || written.length >= limit) return;
        written.push(key);
        windows.filter((other) => other !== window).forEach((other) => other.dispatchEvent(new other.StorageEvent('storage', { key })));
      },
    });
    windows.push(window);
    return storage;
  };
  return { connect, written };
};

const dashboard = ({ storage, connect, prompt = () => null } = {}) => {
  const { window } = new JSDOM(pages.dashboard, { url: 'http://localhost/app/dashboard.html' });
  const { document } = window;
  const api = initDashboard({
    root: document,
    storage: storage ?? connect(window),
    seed: false,
    navigate: () => {},
    dialogs: { prompt, confirm: () => true },
  });
  const act = (name) => {
    const item = [...document.querySelectorAll('.project-list__item')].find((node) => !node.hidden);
    item.querySelector('.project-card__menu').click();
    item.querySelector(`[data-act="${name}"]`).click();
  };
  const titles = () => [...document.querySelectorAll('.project-list__item[data-project]')].map((node) => node.querySelector('.project-card__link').textContent);
  return { window, document, api, act, titles };
};

// The editor with the autosave switched off: a change stays a draft until Save.
const manual = pages.editor.replace('role="switch" aria-checked="true"', 'role="switch" aria-checked="false"');
assert.notEqual(manual, pages.editor);

const editor = (storage, search, html = pages.editor) => {
  const { window } = new JSDOM(html, { url: `http://localhost/app/editor.html${search}` });
  const { document } = window;
  const api = initEditorProjects({ root: document, storage, seed: false, setTimer: () => 0, clearTimer: () => {}, navigate: () => {} });
  const lines = document.querySelector('.code__lines');
  const page = document.querySelector('.app-page--editor');
  return {
    api,
    code: () => readCode(lines),
    type: (source) => showCode(document, lines, source),
    save: () => page.dispatchEvent(new window.CustomEvent('dslkit:save', { bubbles: true })),
    dots: () => [...document.querySelectorAll('.editor-tabs__dot, .editor-topbar__dot')].map((node) => node.hidden),
    autosave: async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      window.dispatchEvent(new window.Event('pagehide'));
    },
  };
};

test('two tabs of the list with a different sorting do not rewrite each other', () => {
  const { connect, written } = tabs();
  const first = dashboard({ connect });
  dashboard({ connect });
  written.length = 0;
  first.api.update({ sort: 'name' });
  assert.ok(written.length <= 2, `the writes go on: ${written.length}`);
});

test('the list follows the projects and templates of another tab, and ignores other keys', () => {
  const { connect } = tabs();
  const first = dashboard({ connect });
  const other = connect(new JSDOM('', { url: 'http://localhost/' }).window);
  createProjectStore({ storage: other }).save({ title: 'From another tab', notation: 'idef0', source: 'diagram idef0 "From another tab"' });
  assert.deepEqual(first.titles(), ['From another tab']);
  createTemplateStore({ storage: other }).save({ title: 'Template', notation: 'idef0', source: 'diagram idef0 "Template"' });
  assert.equal(first.document.querySelectorAll('[data-template]').length, 1);
  const card = first.document.querySelector('[data-project]');
  other.set('theme', 'dark');
  assert.equal(first.document.querySelector('[data-project]'), card, 'the cards are not rebuilt');
  // A cleared storage has no key.
  first.window.dispatchEvent(new first.window.StorageEvent('storage', { key: null }));
  assert.notEqual(first.document.querySelector('[data-project]'), card);
});

test('a rename in the list survives the next saves of the editor', () => {
  const storage = memory();
  const store = createProjectStore({ storage });
  const saved = store.save({ title: 'Old', notation: 'graph', source: '// kept\n  diagram graph "Old"\nvertex a "A"' });
  dashboard({ storage, prompt: () => 'Say "hi" \\ bye' }).act('rename');
  assert.equal(store.get(saved.id).source, '// kept\n  diagram graph "Say \\"hi\\" \\\\ bye"\nvertex a "A"');
  const opened = editor(storage, `?p=${saved.id}`);
  opened.type(`${opened.code()}\nvertex b "B"`);
  opened.save();
  opened.save();
  assert.equal(store.get(saved.id).title, 'Say "hi" \\ bye');
  // A title typed into the code still renames the project.
  opened.type('diagram graph "Typed"\nvertex a "A"');
  opened.save();
  assert.equal(store.get(saved.id).title, 'Typed');
});

test('a name that differs from the title in the code, or code without a header, keeps the name on save', () => {
  const storage = memory();
  const store = createProjectStore({ storage });
  for (const source of ['diagram graph "Old"', 'A1 "No header"']) {
    const saved = store.save({ title: 'Old', notation: 'graph', source });
    store.rename(saved.id, 'Renamed');
    const opened = editor(storage, `?p=${saved.id}`);
    opened.type(`${source}\n// more`);
    opened.save();
    assert.equal(store.get(saved.id).title, 'Renamed', source);
  }
});

test('a renamed template keeps its name after a save in the editor and starts diagrams with it', () => {
  const storage = memory();
  const templates = createTemplateStore({ storage });
  const saved = templates.save({ title: 'Old', notation: 'graph', source: 'diagram graph "Old"\nvertex a "A"' });
  const list = dashboard({ storage, prompt: () => 'Renamed' });
  list.api.show('templates');
  list.act('rename');
  const opened = editor(storage, `?tpl=${saved.id}`);
  opened.type(`${opened.code()}\nvertex b "B"`);
  opened.save();
  assert.equal(templates.get(saved.id).title, 'Renamed');
  assert.match(editor(storage, `?my=${saved.id}`).code(), /^diagram graph "Renamed"/);
});

test('a rename whose code cannot be written is reported', () => {
  const backend = createMemoryBackend();
  let room = Infinity;
  const storage = createStorage({
    ...backend,
    setItem(key, value) {
      if (key === 'dslkit.projects' && (room -= 1) < 0) throw new Error('quota');
      backend.setItem(key, value);
    },
  });
  createProjectStore({ storage }).save({ title: 'Old', notation: 'graph', source: 'diagram graph "Old"' });
  const list = dashboard({ storage, prompt: () => 'Renamed' });
  room = 1;
  list.act('rename');
  assert.match(list.document.querySelector('#project-count').textContent, /Не сохранено/);
});

test('the "unsaved" mark goes away after a save and stays after a refused one', async () => {
  const storage = memory();
  const fresh = editor(storage, '');
  fresh.type('diagram graph "A"');
  await fresh.autosave();
  assert.ok(fresh.dots().every((hidden) => !hidden));
  fresh.save();
  assert.ok(fresh.dots().every(Boolean));

  const templates = createTemplateStore({ storage });
  const template = templates.save({ title: 'T', notation: 'graph', source: 'diagram graph "T"' });
  const opened = editor(storage, `?tpl=${template.id}`, manual);
  opened.type('diagram graph "T"\n// more');
  await opened.autosave();
  templates.remove(template.id);
  opened.save();
  assert.ok(opened.dots().every((hidden) => !hidden));
});

test('the "unsaved" mark goes away after a template is saved', async () => {
  const storage = memory();
  const template = createTemplateStore({ storage }).save({ title: 'T', notation: 'graph', source: 'diagram graph "T"' });
  const opened = editor(storage, `?tpl=${template.id}`, manual);
  opened.type('diagram graph "T"\n// more');
  await opened.autosave();
  assert.ok(opened.dots().every((hidden) => !hidden));
  opened.save();
  assert.ok(opened.dots().every(Boolean));
});

test('two tabs: a rename in one makes a save of the old copy in the other a conflict, and the version tells what differs', () => {
  const backend = createMemoryBackend();
  const first = createProjectStore({ storage: createStorage(backend) });
  const second = createProjectStore({ storage: createStorage(backend) });
  const saved = first.save({ title: 'Old', notation: 'graph', source: 'diagram graph "Old"\nvertex a "A"' });
  const oldCopy = { id: saved.id, title: 'Old', notation: 'graph', source: saved.source, baseRev: saved.rev };
  second.rename(saved.id, 'Renamed');
  const refused = first.save(oldCopy);
  assert.equal(refused.conflict.title, 'Renamed');
  assert.equal(refused.conflict.notation, saved.notation);
  assert.equal(first.get(saved.id).title, 'Renamed');
  // A notation change alone is a conflict too.
  const other = second.get(saved.id);
  second.save({ id: saved.id, title: 'Renamed', notation: 'idef0', source: other.source, baseRev: other.rev });
  const again = first.save({ ...oldCopy, title: 'Renamed', baseRev: other.rev });
  assert.equal(again.conflict.notation, 'idef0');
  // The user chose to keep the old copy: it is written.
  assert.equal(first.save({ ...oldCopy, force: true }).title, 'Old');
});
