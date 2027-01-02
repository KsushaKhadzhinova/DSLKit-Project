import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { readCode, showCode } from '../../site/js/components/code-lines.js';
import { createDialogs } from '../../site/js/components/dialog.js';
import { initEditorProjects } from '../../site/js/components/editor-projects.js';
import { createDraftStore } from '../../site/js/storage/drafts.js';
import { createAccountStore } from '../../site/js/storage/accounts.js';
import { OWNED_KEYS, forgetOwnedData } from '../../site/js/storage/owned.js';
import { LIMIT, adoptGuestWork, createProjectStore, createTemplateStore } from '../../site/js/storage/projects.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const memory = () => createStorage(createMemoryBackend());
const editorHtml = readFileSync('site/app/editor.html', 'utf8');
const clock = () => {
  let t = 1_700_000_000_000;
  return () => (t += 60_000);
};
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

// An editor page over a shared storage. `answers` feeds the choice windows: each call takes the next answer.
const open = ({ storage = memory(), search = '', answers = [], autosave = true, now = clock(), lang = 'ru' } = {}) => {
  const dom = new JSDOM(editorHtml.replace('<html lang="ru">', `<html lang="${lang}">`), { url: `http://localhost/app/editor.html${search}` });
  const { document } = dom.window;
  document.querySelector('.editor-toolbar__switch')?.setAttribute('aria-checked', String(autosave));
  const timers = [];
  const asked = [];
  const dialogs = {
    choose: async (message, choices) => {
      asked.push({ message, choices: choices.map((item) => item.value) });
      return answers.shift() ?? null;
    },
  };
  const api = initEditorProjects({ root: document, storage, now, seed: false, dialogs, setTimer: (fn) => timers.push(fn) - 1, clearTimer: () => {} });
  const code = () => readCode(document.querySelector('.code__lines'));
  const type = (text) => showCode(document, document.querySelector('.code__lines'), text);
  const save = () => document.querySelector('.app-page--editor').dispatchEvent(new dom.window.CustomEvent('dslkit:save', { bubbles: true }));
  const flush = async () => {
    await tick();
    timers.pop()?.();
    await tick();
  };
  return { dom, document, api, code, type, save, flush, asked, storage };
};

// ---- 1. a draft survives a reload when the autosave is off ----
test('1: with the autosave off an unsaved edit is kept as a draft and offered back after a reload, the saved text is not replaced silently', async () => {
  const storage = memory();
  const first = open({ storage, search: '?template=erd', autosave: false });
  first.save();
  const id = first.api.current().id;
  const saved = first.code();
  first.type(`${saved}\n# typed after the save`);
  await first.flush();
  assert.equal(first.api.store.get(id).source, saved, 'the project keeps the saved text');
  assert.match(first.api.drafts.get(id).source, /typed after the save/);
  // the page is opened again: the saved text is shown, the draft is only offered
  const second = open({ storage, search: `?p=${id}`, answers: ['restore'] });
  assert.equal(second.code(), saved);
  await tick();
  assert.deepEqual(second.asked[0].choices, ['restore', 'discard']);
  assert.match(second.code(), /typed after the save/);
});

test('1: discarding the draft removes it, closing the window keeps it, an equal draft is dropped without a question', async () => {
  const storage = memory();
  const first = open({ storage, autosave: false });
  first.type('draft text one');
  await first.flush();
  assert.equal(createDraftStore({ storage }).get('new').source, 'draft text one');
  const closed = open({ storage, answers: [null] });
  await tick();
  assert.equal(closed.asked.length, 1);
  assert.notEqual(closed.code(), 'draft text one');
  assert.ok(createDraftStore({ storage }).get('new'), 'a closed window keeps the draft');
  const discarded = open({ storage, answers: ['discard'] });
  await tick();
  assert.equal(createDraftStore({ storage }).get('new'), null);
  assert.equal(discarded.asked.length, 1);
  createDraftStore({ storage }).set('new', discarded.code());
  const same = open({ storage });
  assert.equal(same.asked.length, 0);
  assert.equal(createDraftStore({ storage }).get('new'), null);
});

test('1: a draft older than the saved project says that the saved text is newer', async () => {
  const storage = memory();
  const store = createProjectStore({ storage, now: () => 2000 });
  const project = store.save({ title: 'A', notation: 'idef0', source: 'saved later' });
  createDraftStore({ storage, now: () => 1000 }).set(project.id, 'old draft', 0);
  const page = open({ storage, search: `?p=${project.id}`, answers: ['restore'] });
  await tick();
  assert.match(page.asked[0].message, /позже|later/);
  assert.equal(page.code(), 'old draft');
});

test('1: a draft of a new diagram becomes obsolete once the diagram is saved; a pending change is written on pagehide', async () => {
  const storage = memory();
  const page = open({ storage, autosave: false, search: '?template=erd' });
  page.type('edited');
  page.dom.window.dispatchEvent(new page.dom.window.Event('pagehide'));
  assert.equal(createDraftStore({ storage }).get('new').source, 'edited');
  page.save();
  assert.equal(createDraftStore({ storage }).get('new'), null);
});

test('1: when the storage refuses a draft the text stays in the editor and the page says so', async () => {
  const backend = createMemoryBackend();
  const storage = createStorage(backend);
  const page = open({ storage, autosave: false });
  backend.setItem = () => {
    throw new Error('quota');
  };
  page.type('precious text');
  await page.flush();
  assert.equal(page.code(), 'precious text');
  assert.match(page.document.querySelector('.editor-status__saved').textContent, /не сохранён|not kept/);
  const en = open({ storage, autosave: false, lang: 'en' });
  en.type('more text');
  await en.flush();
  assert.match(en.document.querySelector('.editor-status__saved').textContent, /not kept/);
});

test('1: the draft store ignores damaged values and keeps at most 30 drafts', () => {
  const storage = memory();
  const drafts = createDraftStore({ storage, owner: 'u1' });
  storage.set('drafts.u1', ['x']);
  assert.equal(drafts.get('a'), null);
  assert.equal(drafts.clear('a'), true);
  storage.set('drafts.u1', { a: 5, b: { source: 1, at: 1 } });
  assert.equal(drafts.get('a'), null);
  assert.equal(drafts.get('b'), null);
  let t = 0;
  const many = createDraftStore({ storage: memory(), now: () => (t += 1) });
  for (let i = 0; i < 40; i += 1) many.set(`s${i}`, 'x');
  assert.equal(many.get('s0'), null);
  assert.ok(many.get('s39'));
  assert.equal(many.clear('s39'), true);
  assert.equal(many.get('s39'), null);
});

test('1: the 31st draft reports the slot it evicted, the 30th does not', () => {
  let t = 0;
  const evicted = [];
  const drafts = createDraftStore({ storage: memory(), now: () => (t += 1), onEvict: (slots) => evicted.push(...slots) });
  for (let i = 1; i <= 30; i += 1) drafts.set(`s${i}`, 'x');
  assert.deepEqual(evicted, []);
  drafts.set('s30', 'again');
  assert.deepEqual(evicted, []);
  assert.equal(drafts.set('s31', 'x'), true);
  assert.deepEqual(evicted, ['s1']);
  assert.equal(drafts.get('s1'), null);
});

// ---- 2. two tabs ----
test('2: a save over a project changed in another tab asks instead of overwriting', () => {
  const store = createProjectStore({ storage: memory(), now: clock() });
  const a = store.save({ title: 'A', notation: 'idef0', source: 'v1' });
  assert.equal(a.rev, 1);
  const other = store.save({ id: a.id, title: 'A', notation: 'idef0', source: 'from the other tab', baseRev: 1 });
  assert.equal(other.rev, 2);
  const mine = store.save({ id: a.id, title: 'A', notation: 'idef0', source: 'mine', baseRev: 1 });
  assert.equal(mine.conflict.source, 'from the other tab');
  assert.equal(store.get(a.id).source, 'from the other tab', 'nothing was written');
  assert.equal(store.save({ id: a.id, title: 'A', notation: 'idef0', source: 'from the other tab', baseRev: 1 }).rev, 3, 'the same text is no conflict');
  assert.equal(store.save({ id: a.id, title: 'A', notation: 'idef0', source: 'mine', baseRev: 1, force: true }).source, 'mine');
  assert.equal(store.rename(a.id, 'B').rev, 5);
});

test('T002: a rename in another tab is a conflict for a stale copy with the same text, a notation change too', () => {
  const store = createProjectStore({ storage: memory(), now: clock() });
  const a = store.save({ title: 'A', notation: 'idef0', source: 'v1' });
  assert.equal(store.rename(a.id, 'Renamed').rev, 2);
  const stale = store.save({ id: a.id, title: 'A', notation: 'idef0', source: 'v1', baseRev: 1 });
  assert.equal(stale.conflict.title, 'Renamed');
  assert.equal(store.get(a.id).title, 'Renamed', 'the rename survives');
  assert.equal(store.save({ id: a.id, title: 'Renamed', notation: 'bpmn', source: 'v1', baseRev: 1 }).conflict.notation, 'idef0');
  assert.equal(store.save({ id: a.id, title: ' Renamed ', notation: 'idef0', source: 'v1', baseRev: 1 }).rev, 3, 'the same data is no conflict');
});

test('T002: the conflict window says that the title differs', async () => {
  const storage = memory();
  const seed = createProjectStore({ storage, now: clock() }).save({ title: 'A', notation: 'idef0', source: 'v1' });
  const tab = open({ storage, search: `?p=${seed.id}`, answers: ['theirs'], lang: 'en' });
  createProjectStore({ storage, now: clock() }).rename(seed.id, 'Renamed');
  tab.save();
  await tick();
  assert.match(tab.asked[0].message, /title differs: "Renamed" instead of/);
  assert.doesNotMatch(tab.asked[0].message, /text differs/);
});

test('T002: the conflict window says that the notation differs', async () => {
  const storage = memory();
  const seed = createProjectStore({ storage, now: clock() }).save({ title: 'A', notation: 'idef0', source: 'v1' });
  const tab = open({ storage, search: `?p=${seed.id}`, answers: ['theirs'], lang: 'en' });
  createProjectStore({ storage, now: clock() }).save({ id: seed.id, title: 'A', notation: 'bpmn', source: 'v1', baseRev: 1 });
  tab.save();
  await tick();
  assert.match(tab.asked[0].message, /notation differs/);
});

test('2: a project saved by the older version (no revision) is read, counted as revision 0 and updated', () => {
  const storage = memory();
  storage.set('projects', [{ id: 'old', title: 'Old', notation: 'idef0', source: 's', updated: 1 }]);
  const store = createProjectStore({ storage });
  assert.equal(store.get('old').rev, undefined);
  assert.equal(store.save({ id: 'old', title: 'Old', notation: 'idef0', source: 't', baseRev: 0 }).rev, 1);
  storage.set('projects', [{ id: 'old', title: 'Old', notation: 'idef0', source: 's', updated: 1 }]);
  assert.equal(store.rename('old', 'New').rev, 1);
  storage.set('projects', [{ id: 'bad', title: 'Old', notation: 'idef0', source: 's', updated: 1, rev: 'x' }]);
  assert.deepEqual(store.list(), []);
});

const twoTabs = async (answer) => {
  const storage = memory();
  const seed = createProjectStore({ storage, now: clock() }).save({ title: 'A', notation: 'idef0', source: 'v1' });
  const tab = open({ storage, search: `?p=${seed.id}`, answers: [answer] });
  createProjectStore({ storage, now: clock() }).save({ id: seed.id, title: 'A', notation: 'idef0', source: 'theirs', baseRev: 1 });
  tab.type('mine');
  await tab.flush();
  return { storage, tab, id: seed.id };
};

test('2: keep mine overwrites on purpose', async () => {
  const { storage, tab, id } = await twoTabs('mine');
  assert.equal(tab.asked[0].message.length > 0, true);
  assert.deepEqual(tab.asked[0].choices, ['mine', 'theirs', 'copy']);
  assert.equal(createProjectStore({ storage }).get(id).source, 'mine');
});

test('2: take theirs loads the stored text and drops the draft', async () => {
  const { storage, tab, id } = await twoTabs('theirs');
  assert.equal(tab.code(), 'theirs');
  assert.equal(createProjectStore({ storage }).get(id).source, 'theirs');
  assert.equal(createDraftStore({ storage }).get(id), null);
});

test('2: save a copy keeps both texts', async () => {
  const { storage, tab, id } = await twoTabs('copy');
  const all = createProjectStore({ storage }).list();
  assert.equal(all.length, 2);
  assert.equal(all.find((p) => p.id === id).source, 'theirs');
  assert.match(all.find((p) => p.id !== id).title, /копия|copy/);
  assert.equal(tab.api.current().source, 'mine');
});

test('2: closing the question keeps the stored text, the draft and asks only once at a time', async () => {
  const { storage, tab, id } = await twoTabs(null);
  assert.equal(createProjectStore({ storage }).get(id).source, 'theirs');
  assert.equal(createDraftStore({ storage }).get(id).source, 'mine');
  assert.equal(tab.asked.length, 1);
});

test('2: a second conflict while the window is open does not open a second window', async () => {
  const storage = memory();
  const seed = createProjectStore({ storage, now: clock() }).save({ title: 'A', notation: 'idef0', source: 'v1' });
  const tab = open({ storage, search: `?p=${seed.id}` });
  createProjectStore({ storage, now: clock() }).save({ id: seed.id, title: 'A', notation: 'idef0', source: 'theirs', baseRev: 1 });
  tab.type('mine');
  tab.save();
  tab.save();
  await tick();
  assert.equal(tab.asked.length, 1);
});

test('the choice window has one button per answer, the first is the default, Escape gives null', async () => {
  const dom = new JSDOM('<!doctype html><html lang="en"><body><button id="o">o</button></body></html>');
  const { document } = dom.window;
  const dialogs = createDialogs(document);
  const pick = (index) => {
    const promise = dialogs.choose('Which?', [
      { label: 'One', value: 1 },
      { label: 'Two', value: 2 },
    ]);
    const buttons = [...document.querySelectorAll('.dialog__actions button')];
    assert.deepEqual(
      buttons.map((b) => b.textContent),
      ['One', 'Two'],
    );
    assert.equal(document.activeElement, buttons[0]);
    if (index === null) document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    else buttons[index].click();
    return promise;
  };
  assert.equal(await pick(1), 2);
  assert.equal(await pick(0), 1);
  assert.equal(await pick(null), null);
});

// ---- 3. the 201st project ----
test('3: the 201st project is refused, nothing older is evicted, and a trash entry counts', () => {
  const storage = memory();
  const store = createProjectStore({ storage, unlimited: true, now: clock() });
  const first = store.save({ title: 'first', notation: 'idef0', source: 's' });
  for (let i = 1; i < LIMIT; i += 1) assert.ok(store.save({ title: `t${i}`, notation: 'idef0', source: 's' }).id);
  assert.equal(store.save({ title: 'one too many', notation: 'idef0', source: 's' }), 'full');
  assert.equal(store.get(first.id).title, 'first');
  assert.equal(storage.get('projects').length, LIMIT);
  store.trash(first.id);
  assert.equal(store.save({ title: 'still too many', notation: 'idef0', source: 's' }), 'full', 'the trash still holds the place');
  assert.equal(store.save({ id: store.list()[0].id, title: 'edit', notation: 'idef0', source: 'new text' }).source, 'new text', 'editing is allowed when full');
  store.remove(first.id);
  assert.ok(store.save({ title: 'fits now', notation: 'idef0', source: 's' }).id);
});

test('3: what stayed in the trash for 30 days makes room', () => {
  let t = 1_700_000_000_000;
  const store = createProjectStore({ storage: memory(), unlimited: true, now: () => t });
  const old = store.save({ title: 'old', notation: 'idef0', source: 's' });
  for (let i = 1; i < LIMIT; i += 1) store.save({ title: `t${i}`, notation: 'idef0', source: 's' });
  store.trash(old.id);
  t += 31 * 24 * 60 * 60 * 1000;
  assert.ok(store.save({ title: 'new', notation: 'idef0', source: 's' }).id);
  assert.equal(store.listTrash().length, 0);
});

test('3: the editor says that the store is full and keeps the text', async () => {
  const storage = memory();
  const store = createProjectStore({ storage, unlimited: true });
  const rows = Array.from({ length: LIMIT }, (_, i) => ({ id: `p${i}`, title: 't', notation: 'idef0', source: 's', updated: i + 1 }));
  storage.set('projects', rows);
  const page = open({ storage });
  page.type('new diagram text');
  page.save();
  assert.match(page.document.querySelector('.editor-status__saved').textContent, /200/);
  assert.equal(page.code(), 'new diagram text');
  assert.equal(store.list().length, LIMIT);
  assert.equal(createDraftStore({ storage }).get('new').source, 'new diagram text');
});

test('3: the templates and the guest work are not cut to 200 either', () => {
  const storage = memory();
  const templates = createTemplateStore({ storage });
  for (let i = 0; i < LIMIT; i += 1) assert.ok(templates.save({ title: `t${i}`, notation: 'idef0', source: 's' }).id);
  assert.equal(templates.save({ title: 'extra', notation: 'idef0', source: 's' }), false);
  assert.equal(templates.list().length, LIMIT);
  const shared = memory();
  const mine = createProjectStore({ storage: shared, owner: 'u1', unlimited: true });
  for (let i = 0; i < LIMIT; i += 1) mine.save({ title: `a${i}`, notation: 'idef0', source: 's' });
  createProjectStore({ storage: shared, unlimited: true }).save({ title: 'guest work', notation: 'idef0', source: 's' });
  assert.equal(adoptGuestWork({ storage: shared, owner: 'u1' }), 0);
  assert.equal(createProjectStore({ storage: shared, unlimited: true }).list().length, 1, 'the guest work stays with the guest');
});

// ---- 4. deleting an account ----
test('4: deleting an account removes its projects, templates, drafts and settings and leaves the others', () => {
  const storage = memory();
  for (const key of OWNED_KEYS) {
    storage.set(`${key}.u1`, [1]);
    storage.set(`${key}.u2`, [2]);
    storage.set(key, [0]);
  }
  assert.equal(forgetOwnedData(storage, 'u1'), OWNED_KEYS.length);
  for (const key of OWNED_KEYS) {
    assert.equal(storage.get(`${key}.u1`), null);
    assert.deepEqual(storage.get(`${key}.u2`), [2]);
    assert.deepEqual(storage.get(key), [0]);
  }
  assert.equal(forgetOwnedData(storage, 'u1'), 0);
});

test('4: deleteAccount clears the personal data of the account', async () => {
  const storage = memory();
  const store = createAccountStore({ storage, now: clock(), userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537' });
  const made = await store.register({ name: 'Ann', email: 'ann@example.com', password: 'correct horse' });
  assert.equal(made.ok, true);
  const id = made.user.id;
  createProjectStore({ storage, owner: id }).save({ title: 'mine', notation: 'idef0', source: 's' });
  createDraftStore({ storage, owner: id }).set('new', 'draft');
  storage.set(`settings.${id}`, { a: 1 });
  assert.deepEqual(await store.deleteAccount({ password: 'correct horse' }), { ok: true });
  for (const key of OWNED_KEYS) assert.equal(storage.get(`${key}.${id}`), null, key);
});

test('private mode: the page warns once that nothing is kept after the tab is closed', () => {
  const storage = { ...memory(), volatile: true };
  const dom = new JSDOM(editorHtml, { url: 'http://localhost/app/editor.html?template=erd' });
  const seen = [];
  dom.window.document.addEventListener('dslkit:toast', (event) => seen.push(event.detail.text));
  initEditorProjects({ root: dom.window.document, storage, seed: false, dialogs: { choose: async () => null } });
  dom.window.document.querySelector('.app-page--editor').dispatchEvent(new dom.window.CustomEvent('dslkit:save', { bubbles: true }));
  dom.window.document.querySelector('.app-page--editor').dispatchEvent(new dom.window.CustomEvent('dslkit:save', { bubbles: true }));
  assert.equal(seen.filter((text) => /приватн|private/.test(text)).length, 1);
});

test('a draft of a template of the user has its own slot, and a project of the older version (no revision) saves from the editor', async () => {
  const storage = memory();
  const template = createTemplateStore({ storage, now: clock() }).save({ title: 'T', notation: 'idef0', source: 'template text' });
  const page = open({ storage, search: `?tpl=${template.id}`, autosave: false });
  page.type('template edit');
  await page.flush();
  assert.equal(createDraftStore({ storage }).get(`tpl:${template.id}`).source, 'template edit');
  page.save();
  assert.equal(createDraftStore({ storage }).get(`tpl:${template.id}`), null);
  storage.set('projects', [{ id: 'old', title: 'Old', notation: 'idef0', source: 'old text', updated: 1 }]);
  const legacy = open({ storage, search: '?p=old' });
  legacy.type('changed');
  legacy.save();
  assert.equal(createProjectStore({ storage }).get('old').rev, 1);
  assert.equal(createProjectStore({ storage }).get('old').source, 'changed');
});

test('1: a starter picked in the address (?template=) is not put behind the draft of an earlier new diagram', async () => {
  const storage = memory();
  createDraftStore({ storage }).set('new', 'left over from before');
  const page = open({ storage, search: '?template=erd' });
  await tick();
  assert.equal(page.asked.length, 0);
  assert.notEqual(page.code(), 'left over from before');
  assert.ok(createDraftStore({ storage }).get('new'), 'the draft is not deleted');
  const plain = open({ storage, answers: ['restore'] });
  await tick();
  assert.equal(plain.asked.length, 1);
});

test('3: the refusal toast offers the text as a file, so typed code is never lost (UI-12)', async () => {
  const storage = memory();
  storage.set(
    'projects',
    Array.from({ length: LIMIT }, (_, i) => ({ id: `p${i}`, title: 't', notation: 'idef0', source: 's', updated: i + 1 })),
  );
  const page = open({ storage });
  const actions = [];
  page.document.addEventListener('dslkit:toast', (event) => actions.push(event.detail.action));
  const made = [];
  page.dom.window.URL.createObjectURL = (blob) => {
    made.push(blob);
    return 'blob:x';
  };
  page.dom.window.URL.revokeObjectURL = () => {};
  page.dom.window.HTMLAnchorElement.prototype.click = () => {};
  page.type('new diagram text');
  page.save();
  const action = actions.find(Boolean);
  assert.match(action.label, /Скачать код/);
  action.run();
  assert.equal(await made[0].text(), 'new diagram text');
});

test('1: the 31st draft of the editor shows a toast about the removed oldest draft (RU and EN)', async () => {
  const texts = { ru: /Черновиков больше 30/, en: /More than 30 drafts/ };
  for (const lang of ['ru', 'en']) {
    const storage = memory();
    const seeded = createDraftStore({ storage, now: () => 1 });
    for (let i = 1; i <= 30; i += 1) seeded.set(`old${i}`, 'x');
    const page = open({ storage, autosave: false, lang });
    const seen = [];
    page.document.addEventListener('dslkit:toast', (event) => seen.push(event.detail.text));
    page.type('a new draft');
    await page.flush();
    assert.ok(
      seen.some((text) => texts[lang].test(text)),
      `${lang}: ${seen.join('|')}`,
    );
  }
});

// ---- data-loss audit (two windows, full storage, a tab closed right after typing) ----
const capped = (cap) => {
  const backend = createMemoryBackend();
  return createStorage({
    ...backend,
    setItem(key, value) {
      if (String(value).length > cap) throw new Error('QuotaExceededError');
      backend.setItem(key, value);
    },
  });
};

test('audit: an entry the store cannot read is set aside before a save, not erased; the account removes it too', () => {
  const storage = memory();
  const odd = { id: 'x1', title: 'From a newer version', source: 5 };
  storage.set('projects', [odd]);
  const store = createProjectStore({ storage });
  assert.deepEqual(store.list(), []);
  assert.ok(store.save({ title: 'A', notation: 'idef0', source: 'a' }));
  assert.deepEqual(storage.get('projects.damaged'), [odd]);
  store.save({ title: 'B', notation: 'idef0', source: 'b' });
  assert.equal(storage.get('projects.damaged').length, 1, 'set aside once');
  storage.set('projects', 'not a list');
  store.save({ title: 'C', notation: 'idef0', source: 'c' });
  assert.deepEqual(storage.get('projects.damaged'), [odd, 'not a list']);
  storage.set('projects.damaged', 'broken');
  storage.set('projects', [odd]);
  store.save({ title: 'D', notation: 'idef0', source: 'd' });
  assert.deepEqual(storage.get('projects.damaged'), [odd]);
  storage.set(
    'projects',
    Array.from({ length: 60 }, (_, index) => ({ id: `b${index}` })),
  );
  store.save({ title: 'E', notation: 'idef0', source: 'e' });
  assert.equal(storage.get('projects.damaged').length, 50);
  storage.set('projects.damaged.u1', [1]);
  forgetOwnedData(storage, 'u1');
  assert.equal(storage.get('projects.damaged.u1', null), null);
});

test('audit: a full storage gives up the drafts of other diagrams, not the text that is typed now', () => {
  const evicted = [];
  const storage = capped(400);
  let t = 0;
  const drafts = createDraftStore({ storage, now: () => (t += 1), onEvict: (slots) => evicted.push(...slots) });
  assert.ok(drafts.set('a', 'x'.repeat(100)));
  assert.ok(drafts.set('b', 'y'.repeat(100)));
  assert.ok(drafts.set('c', 'z'.repeat(150)));
  assert.equal(drafts.get('a'), null, 'the oldest went first');
  assert.ok(drafts.get('c'));
  assert.deepEqual(evicted, ['a']);
  assert.equal(drafts.set('c', 'w'.repeat(500)), false, 'a text that alone does not fit is refused');
  assert.ok(drafts.get('c'), 'the stored draft of the slot stays');
});

test('audit: a tab that goes to the background writes the pending change, the visible one does not', async () => {
  const storage = memory();
  const page = open({ storage, autosave: false });
  page.type('typed just before the tab was hidden');
  let state = 'visible';
  Object.defineProperty(page.document, 'visibilityState', { get: () => state });
  page.document.dispatchEvent(new page.dom.window.Event('visibilitychange'));
  assert.equal(page.api.drafts.get('new'), null);
  state = 'hidden';
  page.document.dispatchEvent(new page.dom.window.Event('visibilitychange'));
  assert.equal(page.api.drafts.get('new').source, 'typed just before the tab was hidden');
});

test('audit: two windows of one project with a full storage keep the text of the window that failed', async () => {
  const storage = memory();
  const one = open({ storage, search: '?template=erd' });
  one.save();
  const id = one.api.current().id;
  const two = open({ storage, search: `?p=${id}` });
  one.type(`${one.code()}\n# window one`);
  one.save();
  two.type(`${two.code()}\n# window two`);
  two.save();
  await tick();
  assert.match(two.api.drafts.get(id).source, /window two/, 'the conflict keeps the text of the second window as a draft');
  assert.match(one.api.store.get(id).source, /window one/, 'the saved text is not overwritten');
});

test('audit: a list over the limit is never written, and nothing is set aside for it', () => {
  const storage = memory();
  const items = Array.from({ length: LIMIT + 1 }, (_, index) => ({ id: `o${index}`, title: 't', notation: 'idef0', source: 's', created: 1, updated: 1 }));
  storage.set('projects', items);
  const store = createProjectStore({ storage });
  assert.equal(store.trash('o0'), false);
  assert.equal(storage.get('projects').length, LIMIT + 1);
  assert.equal(storage.get('projects.damaged', null), null);
});
