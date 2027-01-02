import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { createServerVersions } from '../../site/js/components/server-versions.js';

const window = new JSDOM('<!doctype html><html><body><div class="editor-panel"></div></body></html>').window;
const root = window.document;
const click = (node) => node.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const ROWS = [
  { rev: 3, title: 'Третья', notation: 'flow', createdAt: '2027-01-03T10:00:00Z' },
  { rev: 2, title: 'Вторая', notation: 'flow', createdAt: '2027-01-02T10:00:00Z' },
  { rev: 1, title: null, notation: 'flow', createdAt: 'bad' },
];
const SOURCE = { 1: 'a', 2: 'a\nb', 3: 'a\nb\nc' };

const make = ({ versions = { ok: true, items: ROWS }, fail = false, lang = 'ru' } = {}) => {
  const calls = { restored: [], told: [], loaded: [] };
  const api = {
    versions: async () => versions,
    version: async (id, rev) => {
      calls.loaded.push(rev);
      return fail ? { ok: false, error: 'offline' } : { ok: true, version: { source: SOURCE[rev] } };
    },
  };
  const editorPanel = root.querySelector('.editor-panel');
  const view = createServerVersions({
    root,
    lang,
    api,
    serverId: 'p1',
    getCode: () => 'now',
    setCode: (text) => calls.restored.push(text),
    notify: (text) => calls.told.push(text),
    editorPanel,
  });
  return { view, calls, editorPanel };
};

test('lists the versions of the server, and an empty list says so', async () => {
  const { view } = make();
  assert.equal(await view.refresh(), true);
  assert.equal(view.node.querySelectorAll('li').length, 3);
  const empty = make({ versions: { ok: true, items: [] }, lang: 'en' });
  await empty.view.refresh();
  assert.match(empty.view.node.querySelector('[role=status]').textContent, /no versions/);
});

test('a failed list shows a message, an offline one its own', async () => {
  const a = make({ versions: { ok: false, error: 'x' } });
  assert.equal(await a.view.refresh(), false);
  assert.match(a.view.node.querySelector('[role=status]').textContent, /Не удалось/);
  const b = make({ versions: { ok: false, error: 'offline' }, lang: 'en' });
  await b.view.refresh();
  assert.match(b.view.node.querySelector('[role=status]').textContent, /No connection/);
});

test('restore puts the text of the version into the editor', async () => {
  const { view, calls } = make();
  await view.refresh();
  click(view.node.querySelector('li[data-rev="2"] [data-act=restore]'));
  await tick();
  assert.deepEqual(calls.restored, ['a\nb']);
  assert.match(calls.told[0], /версии 2/);
  await view.restore(2);
  assert.equal(calls.loaded.length, 1, 'a loaded text is not fetched twice');
});

test('restore of an unreachable version changes nothing', async () => {
  const { view, calls } = make({ fail: true });
  await view.refresh();
  assert.equal(await view.restore(1), false);
  assert.deepEqual(calls.restored, []);
});

test('a version is compared with the current code', async () => {
  const { view, editorPanel } = make();
  await view.refresh();
  click(view.node.querySelector('li[data-rev="1"] [data-act=diff]'));
  await tick();
  assert.equal(editorPanel.classList.contains('editor-panel--diff'), true);
  assert.equal(view.diffView.isOpen(), true);
  view.diffView.close();
  assert.equal(editorPanel.classList.contains('editor-panel--diff'), false);
});

test('two ticked versions are compared with each other, the third tick drops the first', async () => {
  const { view, editorPanel } = make();
  await view.refresh();
  const box = (rev) => view.node.querySelector(`li[data-rev="${rev}"] input`);
  const compare = view.node.querySelector('button');
  assert.equal(compare.disabled, true);
  [3, 1].forEach((rev) => {
    box(rev).checked = true;
    box(rev).dispatchEvent(new window.Event('change'));
  });
  assert.equal(compare.disabled, false);
  box(2).checked = true;
  box(2).dispatchEvent(new window.Event('change'));
  assert.equal(box(3).checked, false);
  box(2).checked = false;
  box(2).dispatchEvent(new window.Event('change'));
  assert.equal(compare.disabled, true);
  box(2).checked = true;
  box(2).dispatchEvent(new window.Event('change'));
  box(3).checked = true;
  box(3).dispatchEvent(new window.Event('change'));
  click(compare);
  await tick();
  assert.equal(view.diffView.isOpen(), true);
  assert.equal(editorPanel.classList.contains('editor-panel--diff'), true);
  assert.equal(view.diffView.select.value, '2');
});

test('a comparison of unreachable versions does not open', async () => {
  const { view } = make({ fail: true });
  await view.refresh();
  click(view.node.querySelector('li[data-rev="3"] [data-act=diff]'));
  await tick();
  assert.equal(view.diffView.isOpen(), false);
});

test('reverting from the diff view restores the version', async () => {
  const { view, calls } = make();
  await view.refresh();
  click(view.node.querySelector('li[data-rev="2"] [data-act=diff]'));
  await tick();
  click(view.diffView.node.querySelector('.diff__bar button:nth-last-of-type(2)'));
  click(view.diffView.node.querySelector('.diff__confirm .button--primary'));
  await tick();
  assert.deepEqual(calls.restored, ['a\nb']);
});
