import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mock, test } from 'node:test';
import { JSDOM } from 'jsdom';
import { readCode, showCode } from '../../site/js/components/code-lines.js';
import { initDashboard } from '../../site/js/components/dashboard.js';
import { createDialogs } from '../../site/js/components/dialog.js';
import { initEditorProjects } from '../../site/js/components/editor-projects.js';
import { TITLE_MAX, clipTitle, copyTitle, createProjectStore, createTemplateStore, titleOf } from '../../site/js/storage/projects.js';
import { createSync } from '../../site/js/storage/server-sync.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const memory = () => createStorage(createMemoryBackend());
const editorPage = readFileSync('site/app/editor.html', 'utf8');
const dashboardPage = readFileSync('site/app/dashboard.html', 'utf8');
const SOURCE = 'diagram idef0 "Kept"\nbox A1 "One" {\n}';
const tick = () => new Promise((resolve) => setImmediate(resolve));

test('a name is never longer than the server keeps it, on any path', () => {
  const long = 'n'.repeat(TITLE_MAX + 20);
  const store = createProjectStore({ storage: memory(), unlimited: true });
  const saved = store.save({ title: long, notation: 'idef0', source: 'a' });
  assert.equal(saved.title.length, TITLE_MAX);
  assert.equal(store.rename(saved.id, `  ${long}`).title.length, TITLE_MAX);
  // The same long name saved again is not a change of another tab.
  assert.ok(store.save({ id: saved.id, title: long, notation: 'idef0', source: 'a', baseRev: 0 }).id);
  const templates = createTemplateStore({ storage: memory() });
  const template = templates.save({ title: long, notation: 'idef0', source: 'a' });
  assert.equal(template.title.length, TITLE_MAX);
  assert.equal(templates.rename(template.id, long).title.length, TITLE_MAX);
  assert.equal(clipTitle(`${'a'.repeat(TITLE_MAX - 1)}😀`), 'a'.repeat(TITLE_MAX - 1));
  assert.equal(copyTitle(long, ' (копия)'), `${'n'.repeat(TITLE_MAX - 8)} (копия)`);
});

test('a project without a title is untitled in the language of the page after it went through the server', async () => {
  const sent = [];
  const storage = memory();
  const store = createProjectStore({ storage, unlimited: true });
  const api = {
    create: async (body) => (sent.push(body), { ok: true, project: { ...body, id: 'server-1', rev: 1 } }),
    list: async ({ trashed } = {}) => ({
      ok: true,
      items: trashed ? [] : [{ id: 'server-2', rev: 1, title: 'Untitled', notation: 'idef0', source: 'b', clientId: 'other' }],
    }),
  };
  const sync = createSync({ api, store, storage, owner: 'u' });
  await sync.push(store.save({ title: '', notation: 'idef0', source: 'a' }).id);
  assert.equal(sent[0].title, 'Untitled');
  await sync.pull();
  assert.equal(store.get('other').title, '');
  assert.equal(titleOf(store.get('other'), 'ru'), 'Без названия');
  // Projects pulled before this rule keep the English word in the storage.
  assert.equal(titleOf({ title: 'Untitled' }, 'ru'), 'Без названия');
  assert.equal(titleOf({ title: 'Untitled' }, 'en'), 'Untitled');
});

test('the name field of a dialog is limited and says so', async () => {
  const dom = new JSDOM(dashboardPage, { url: 'http://localhost/app/dashboard.html' });
  const { document } = dom.window;
  const dialogs = createDialogs(document);
  const answer = dialogs.prompt('Name', 'x', { maxLength: TITLE_MAX, hint: 'Up to 80' });
  const field = document.querySelector('.dialog__input');
  assert.equal(field.maxLength, TITLE_MAX);
  assert.equal(document.getElementById(field.getAttribute('aria-describedby')).textContent, 'Up to 80');
  document.querySelector('.dialog__close').click();
  assert.equal(await answer, null);
});

test('the dashboard asks for a new name with the limit', () => {
  for (const [file, hint] of [
    ['site/app/dashboard.html', 'Не больше 80 символов.'],
    ['site/en/app/dashboard.html', 'Up to 80 characters.'],
  ]) {
    const dom = new JSDOM(readFileSync(file, 'utf8'), { url: 'http://localhost/app/dashboard.html' });
    const storage = memory();
    createProjectStore({ storage }).save({ title: 'One', notation: 'idef0', source: 'a' });
    const prompt = mock.fn(() => null);
    initDashboard({ root: dom.window.document, storage, seed: false, navigate: () => {}, dialogs: { prompt, confirm: () => true } });
    const card = dom.window.document.querySelector('.project-list__item[data-project]');
    card.querySelector('.project-card__menu').click();
    card.querySelector('[data-act="rename"]').click();
    assert.deepEqual(prompt.mock.calls[0].arguments[2], { maxLength: TITLE_MAX, hint });
  }
});

// Two tabs of the editor on one template: `mine` has opened it, the other tab saves meanwhile.
const openTemplate = (answer, other = { title: 'Kept', source: `${SOURCE}\n// theirs` }) => {
  const storage = memory();
  const templates = createTemplateStore({ storage });
  const made = templates.save({ title: 'Kept', notation: 'idef0', source: SOURCE });
  const dom = new JSDOM(editorPage, { url: `http://localhost/app/editor.html?tpl=${made.id}` });
  const { document } = dom.window;
  const asked = [];
  const dialogs = {
    choose: async (question, choices) => {
      asked.push({ question, values: choices.map((choice) => choice.value) });
      return answer;
    },
  };
  const editor = initEditorProjects({ root: document, storage, navigate: () => {}, setTimer: () => 1, clearTimer: () => {}, dialogs });
  const lines = document.querySelector('.code__lines');
  templates.save({ id: made.id, notation: 'idef0', ...other });
  showCode(document, lines, `${SOURCE}\n// mine`);
  return { storage, templates, made, dom, document, editor, lines, asked };
};
const save = async (page) => {
  page.document.querySelector('.app-page--editor').dispatchEvent(new page.dom.window.CustomEvent('dslkit:save'));
  await tick();
};

test('a second tab does not overwrite a template in silence: the window asks, keep mine writes it', async () => {
  const page = openTemplate('mine');
  await save(page);
  assert.equal(page.asked.length, 1);
  assert.match(page.asked[0].question, /Шаблон изменён в другой вкладке/);
  assert.deepEqual(page.asked[0].values, ['mine', 'theirs', 'copy']);
  assert.equal(page.templates.get(page.made.id).source, `${SOURCE}\n// mine`);
  // The next save of this tab goes on without a question.
  showCode(page.document, page.lines, `${SOURCE}\n// mine again`);
  await save(page);
  assert.equal(page.asked.length, 1);
  assert.equal(page.templates.get(page.made.id).source, `${SOURCE}\n// mine again`);
});

test('take theirs puts the stored template into the editor', async () => {
  const page = openTemplate('theirs');
  await save(page);
  assert.equal(readCode(page.lines), `${SOURCE}\n// theirs`);
  assert.equal(page.templates.get(page.made.id).source, `${SOURCE}\n// theirs`);
});

test('save a copy keeps both templates and goes on with the copy', async () => {
  const page = openTemplate('copy');
  await save(page);
  const [copy] = page.templates.list().filter((item) => item.id !== page.made.id);
  assert.equal(copy.title, 'Kept (копия)');
  assert.equal(copy.source, `${SOURCE}\n// mine`);
  assert.equal(page.templates.get(page.made.id).source, `${SOURCE}\n// theirs`);
  assert.equal(new URL(page.dom.window.location.href).searchParams.get('tpl'), copy.id);
});

test('a closed window changes nothing and the draft keeps the text; a rename in another tab asks too', async () => {
  const page = openTemplate(null, { title: 'Renamed', source: SOURCE });
  page.templates.rename(page.made.id, 'Renamed again');
  await save(page);
  assert.equal(page.templates.get(page.made.id).title, 'Renamed again');
  assert.match(page.asked[0].question, /Отличается название/);
  assert.equal(page.editor.drafts.get(`tpl:${page.made.id}`).source, `${SOURCE}\n// mine`);
});

test('a save while the window is open does not ask twice', async () => {
  const page = openTemplate(null);
  const root = page.document.querySelector('.app-page--editor');
  root.dispatchEvent(new page.dom.window.CustomEvent('dslkit:save'));
  root.dispatchEvent(new page.dom.window.CustomEvent('dslkit:save'));
  await tick();
  assert.equal(page.asked.length, 1);
});

test('keep mine for a template deleted while the window was open is refused', async () => {
  const page = openTemplate('mine');
  page.document.querySelector('.app-page--editor').dispatchEvent(new page.dom.window.CustomEvent('dslkit:save'));
  page.templates.remove(page.made.id);
  await tick();
  assert.equal(page.templates.list().length, 0);
  assert.match(page.document.querySelector('.editor-status__saved').textContent, /удалён/);
});

test('a template saved before revisions existed can be renamed, saved and asked about', async () => {
  const storage = memory();
  const templates = createTemplateStore({ storage });
  const made = templates.save({ title: 'Kept', notation: 'idef0', source: SOURCE });
  const forgetRevision = () => {
    const key = 'templates';
    storage.set(
      key,
      storage.get(key, []).map(({ rev: _, ...item }) => item),
    );
    assert.equal(templates.get(made.id).rev, undefined);
  };
  forgetRevision();
  assert.equal(templates.rename(made.id, 'Renamed').rev, 1);
  forgetRevision();
  assert.equal(templates.save({ id: made.id, title: 'Kept', notation: 'idef0', source: SOURCE, baseRev: 0 }).rev, 1);
  forgetRevision();
  const dom = new JSDOM(editorPage, { url: `http://localhost/app/editor.html?tpl=${made.id}` });
  const { document } = dom.window;
  let asked = 0;
  const dialogs = { choose: async () => ((asked += 1), null) };
  initEditorProjects({ root: document, storage, navigate: () => {}, setTimer: () => 1, clearTimer: () => {}, dialogs });
  templates.save({ id: made.id, title: 'Kept', notation: 'idef0', source: `${SOURCE}\n// theirs` });
  showCode(document, document.querySelector('.code__lines'), `${SOURCE}\n// mine`);
  await save({ document, dom });
  assert.equal(asked, 1);
});
