import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initDiagramRunner } from '../../site/js/components/diagram-runner.js';
import { initEditorProjects } from '../../site/js/components/editor-projects.js';
import { initExport } from '../../site/js/components/export-menu.js';
import { initTextStyle } from '../../site/js/components/text-style.js';
import { createProjectStore } from '../../site/js/storage/projects.js';
import { createServerApi } from '../../site/js/storage/server-api.js';
import { createSync } from '../../site/js/storage/server-sync.js';
import { applyDiagramFont, cleanTextStyle, formatTextStyle, parseTextStyle, settingsTextStyle } from '../../site/js/utils/fonts.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';
import { createFakeServer } from './fake-server.js';

const memory = () => createStorage(createMemoryBackend());
const page = (path, query = '') => new JSDOM(readFileSync(path, 'utf8'), { url: `http://localhost/${path.replace('site/', '')}${query}` });
const EDITOR = 'site/app/editor.html';

test('a style is read from its text field by field, anything unknown gives the default', () => {
  assert.deepEqual(parseTextStyle('jetbrains-mono|115|blue'), { font: 'jetbrains-mono', size: 115, color: 'blue' });
  assert.deepEqual(parseTextStyle('user:abc|80|ink'), { font: 'user:abc', size: 80, color: 'ink' });
  assert.deepEqual(parseTextStyle('default|130|purple'), { font: 'default', size: 130, color: 'purple' });
  assert.deepEqual(parseTextStyle('nope|77|pink'), { font: 'inter', size: 100, color: 'default' });
  assert.deepEqual(parseTextStyle(undefined), { font: 'inter', size: 100, color: 'default' });
  assert.deepEqual(parseTextStyle('<script>|100|x'), { font: 'inter', size: 100, color: 'default' });
  assert.deepEqual(cleanTextStyle({ font: 5, size: '90', color: 7 }), { font: 'inter', size: 90, color: 'default' });
  assert.equal(cleanTextStyle({ font: 'a b' }).font, 'inter');
  assert.equal(formatTextStyle({ font: 'serif', size: 90, color: 'red' }), 'serif|90|red');
  assert.deepEqual(settingsTextStyle({ 'diagram-font': 'serif', 'diagram-font-size': '115', 'diagram-text-color': 'green' }), {
    font: 'serif',
    size: 115,
    color: 'green',
  });
  assert.deepEqual(settingsTextStyle(undefined), { font: 'inter', size: 100, color: 'default' });
});

test('the size is counted from the size of the engine and the colour is set on every text', () => {
  const svg = new JSDOM('<svg xmlns="http://www.w3.org/2000/svg"><text font-size="10">a</text><text>b</text></svg>', { contentType: 'image/svg+xml' }).window
    .document.documentElement;
  assert.equal(applyDiagramFont(svg, 'inter', { size: 130, color: 'blue' }), true);
  const [first, second] = svg.querySelectorAll('text');
  assert.equal(first.getAttribute('font-size'), '13');
  assert.equal(second.getAttribute('font-size'), '15.6');
  assert.equal(first.getAttribute('fill'), '#1d4ed8');
  const plain = new JSDOM('<svg xmlns="http://www.w3.org/2000/svg"><text font-size="10" fill="#111111">a</text></svg>', { contentType: 'image/svg+xml' }).window
    .document.documentElement;
  applyDiagramFont(plain, 'default');
  assert.equal(plain.querySelector('text').getAttribute('font-size'), '10');
  assert.equal(plain.querySelector('text').getAttribute('fill'), '#111111');
});

test('the editor draws and exports with the style of the project, which wins over the settings', async () => {
  const dom = page(EDITOR);
  const root = dom.window.document;
  const storage = memory();
  storage.set('settings', { 'diagram-font-size': '90' });
  const runner = initDiagramRunner({ root, storage, autoRun: false });
  await runner.run();
  const sizeOf = () => root.querySelector('.canvas__remote svg text').getAttribute('font-size');
  const settingsSize = sizeOf();
  root.querySelector('.app-page--editor').dataset.textStyle = 'jetbrains-mono|130|red';
  await runner.run();
  const svg = root.querySelector('.canvas__remote svg');
  assert.ok(Number(sizeOf()) > Number(settingsSize));
  assert.equal(svg.querySelector('text').getAttribute('fill'), '#9f1239');
  assert.equal(svg.getAttribute('data-font'), 'jetbrains-mono');

  dom.window.fetch = async () => ({ ok: false });
  const saved = [];
  const menu = initExport({ root, save: (blob) => saved.push(blob) });
  const read = (blob) =>
    new Promise((done) => {
      const reader = new dom.window.FileReader();
      reader.onload = () => done(reader.result);
      reader.readAsText(blob);
    });
  await menu.exportAs('svg');
  assert.match(await read(saved[0]), /fill="#9f1239"/);
  await menu.exportAs('html');
  assert.match(await read(saved[1]), /fill="#9f1239"/);
  await menu.exportAs('drawio');
  assert.match(await read(saved[2]), /fontColor=#9f1239/);
  assert.match(await read(saved[2]), /fontFamily=JetBrains Mono/);
  assert.match(await read(saved[2]), /fontSize=\d+/);
});

test('the controls show the style, a change is kept on the page, redraws and asks the project to save', () => {
  const dom = page(EDITOR);
  const root = dom.window.document;
  const storage = memory();
  storage.set('settings', { 'diagram-font': 'serif', 'diagram-text-color': 'ink' });
  const editorPage = root.querySelector('.app-page--editor');
  const events = [];
  editorPage.addEventListener('dslkit:run', () => events.push('run'));
  editorPage.addEventListener('dslkit:text-style', () => events.push('style'));
  const style = initTextStyle({ root, storage });
  const value = (name) => root.querySelector(`select[data-text-style="${name}"]`);
  assert.deepEqual([value('font').value, value('size').value, value('color').value], ['serif', '100', 'ink']);
  value('size').value = '115';
  value('size').dispatchEvent(new dom.window.Event('change'));
  assert.equal(editorPage.dataset.textStyle, 'serif|115|ink');
  assert.deepEqual(events, ['style', 'run']);
  editorPage.dataset.textStyle = 'jetbrains-mono|80|default';
  style.show();
  assert.deepEqual([value('font').value, value('size').value, value('color').value], ['jetbrains-mono', '80', 'default']);
  editorPage.dataset.textStyle = 'user:abc|100|default';
  style.show();
  assert.equal(value('font').value, 'inter');
  storage.set('settings', 'broken');
  delete editorPage.dataset.textStyle;
  style.show();
  assert.equal(value('font').value, 'inter');
  value('font').remove();
  assert.equal(initTextStyle({ root: new JSDOM('<main></main>').window.document, storage }), null);
});

test('a project keeps its style: it is saved with the project, comes back on opening and ignores a damaged value', () => {
  const storage = memory();
  const store = createProjectStore({ storage });
  const first = store.save({ title: 'S', notation: 'idef0', source: 'diagram idef0 "S"', textStyle: 'serif|115|blue' });
  assert.equal(first.textStyle, 'serif|115|blue');
  assert.equal(store.save({ id: first.id, title: 'S', notation: 'idef0', source: 'diagram idef0 "S"' }).textStyle, 'serif|115|blue');
  assert.equal(store.save({ id: first.id, title: 'S', notation: 'idef0', source: 'diagram idef0 "S"', textStyle: 'inter|90|ink' }).textStyle, 'inter|90|ink');
  assert.equal(store.save({ title: 'N', notation: 'idef0', source: 'x', textStyle: '' }).textStyle, undefined);

  const dom = page(EDITOR, `?p=${first.id}`);
  initEditorProjects({ root: dom.window.document, storage, navigate: () => {}, seed: false });
  const editorPage = dom.window.document.querySelector('.app-page--editor');
  assert.equal(editorPage.dataset.textStyle, 'inter|90|ink');
  initTextStyle({ root: dom.window.document, storage });
  const size = dom.window.document.querySelector('select[data-text-style="size"]');
  size.value = '130';
  size.dispatchEvent(new dom.window.Event('change'));
  assert.equal(store.get(first.id).textStyle, 'inter|130|ink');

  const fresh = page(EDITOR);
  initEditorProjects({ root: fresh.window.document, storage, navigate: () => {}, seed: false });
  const freshPage = fresh.window.document.querySelector('.app-page--editor');
  assert.equal(freshPage.dataset.textStyle, undefined);
  initTextStyle({ root: fresh.window.document, storage });
  const color = fresh.window.document.querySelector('select[data-text-style="color"]');
  color.value = 'green';
  color.dispatchEvent(new fresh.window.Event('change'));
  assert.equal(store.list().length, 2);
  freshPage.dispatchEvent(new fresh.window.CustomEvent('dslkit:save', { bubbles: true }));
  assert.ok(store.list().some((item) => item.textStyle === 'inter|100|green'));
});

test('the style travels to the server and comes back with the project', async () => {
  const server = createFakeServer();
  const storage = memory();
  const account = { email: 'a@example.test', password: 'Passw0rd-x', displayName: 'Ann' };
  const api = createServerApi({ storage, fetchImpl: server.fetchImpl, now: () => Date.now() });
  await api.login(account).then((r) => (r.ok ? r : api.register(account)));
  const store = createProjectStore({ storage, owner: 'srv-1', unlimited: true });
  const sync = createSync({ api, store, storage, owner: 'srv-1', now: Date.now });
  const styled = store.save({ title: 'A', notation: 'idef0', source: 's', textStyle: 'serif|115|blue' });
  const plain = store.save({ title: 'B', notation: 'idef0', source: 's' });
  sync.changed(styled.id);
  sync.changed(plain.id);
  await sync.flush();
  assert.deepEqual(server.projects.map((p) => p.textStyle).sort(), ['serif|115|blue', undefined]);
  const fresh = memory();
  const second = createServerApi({ storage: fresh, fetchImpl: server.fetchImpl, now: () => Date.now() });
  await second.login(account);
  const copy = createProjectStore({ storage: fresh, owner: 'srv-1', unlimited: true });
  await createSync({ api: second, store: copy, storage: fresh, owner: 'srv-1', now: Date.now }).pull();
  assert.deepEqual(
    copy
      .list()
      .map((p) => p.textStyle)
      .sort(),
    ['serif|115|blue', undefined],
  );
});
