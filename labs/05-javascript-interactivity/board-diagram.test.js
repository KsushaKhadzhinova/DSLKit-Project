import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initBoard } from '../../site/js/components/board.js';
import { createDialogs } from '../../site/js/components/dialog.js';
import { diagramSize, diagramSvg, diagramUrl } from '../../site/js/board/diagram.js';
import { boardSvg, shapeOf } from '../../site/js/board/draw.js';
import { createItem, emptyScene, parseScene, serializeScene } from '../../site/js/board/scene.js';
import { createProjectStore } from '../../site/js/storage/projects.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const CODE = 'diagram uml class "Shop"\nclass Order';
const html = { ru: readFileSync('site/app/board.html', 'utf8'), en: readFileSync('site/en/app/board.html', 'utf8') };
const memory = () => createStorage(createMemoryBackend());

const open = ({ storage = memory(), answers = [], prompts = [], markup = html.ru, query = '' } = {}) => {
  const window = new JSDOM(markup, { url: `http://localhost/app/board.html${query}` }).window;
  const { document } = window;
  const svg = document.querySelector('.board__canvas');
  svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 600 });
  const asked = [];
  initBoard({
    root: document,
    storage,
    setTimer: () => {},
    clearTimer: () => {},
    dialogs: {
      choose: async (text, options) => {
        asked.push({ text, options });
        return answers.shift();
      },
      prompt: async (text, value, limits) => {
        asked.push({ text, value, limits });
        return prompts.shift();
      },
    },
  });
  const insert = async () => {
    document.querySelector('[data-insert-diagram]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  const items = () =>
    JSON.parse(
      createProjectStore({ storage })
        .list()
        .find((one) => one.kind === 'board')?.source ?? '{"items":[]}',
    ).items;
  const status = () => document.querySelector('[data-board-status]').textContent;
  return { window, document, svg, asked, insert, items, status, storage };
};

test('the source of a diagram is drawn once, a bad one gives nothing', () => {
  assert.match(diagramSvg(CODE), /^<svg/);
  assert.equal(diagramSvg(''), null);
  assert.equal(diagramSvg(42), null);
  assert.equal(diagramSvg('diagram bogus'), null);
  assert.equal(diagramSvg('diagram idef0 "T"'), null);
  assert.equal(diagramUrl(CODE), diagramUrl(CODE));
  assert.match(diagramUrl(CODE), /^data:image\/svg\+xml/);
  assert.equal(diagramUrl('diagram bogus'), null);
  // the cache is emptied when it grows over the limit
  for (let n = 0; n < 205; n += 1) diagramUrl(`diagram bogus ${n}`);
  assert.match(diagramUrl(CODE), /^data:/);
  assert.equal(diagramSvg(null), null);
});

test('the size of an item follows the picture, and is cut to 480', () => {
  const size = diagramSize(CODE);
  assert.ok(size.w > 0 && size.h > 0 && Math.max(size.w, size.h) <= 480);
  assert.equal(diagramSize('diagram bogus'), null);
});

test('a diagram item is read, drawn and put in a card picture', () => {
  const scene = emptyScene();
  const item = createItem(scene, 'diagram', 100, 100, { size: { w: 300, h: 200 }, fields: { notation: 'uml-class', source: CODE, text: 'Shop' } });
  assert.deepEqual([item.x, item.y, item.w, item.h], [-50, 0, 300, 200]);
  scene.items.push(item);
  const back = parseScene(serializeScene(scene)).items[0];
  assert.equal(back.source, CODE);
  assert.equal(back.notation, 'uml-class');
  const damaged = parseScene(JSON.stringify({ v: 1, items: [{ id: 'a', type: 'diagram', notation: 5, source: 7 }] })).items[0];
  assert.deepEqual([damaged.notation, damaged.source], ['', '']);
  assert.deepEqual(
    shapeOf(item).map((node) => node.tag),
    ['rect', 'image'],
  );
  assert.deepEqual(
    shapeOf({ ...item, source: 'diagram bogus' }).map((node) => node.tag),
    ['rect', 'text'],
  );
  assert.equal(shapeOf({ ...item, source: 'diagram bogus', text: '' })[1].text, 'uml-class');
  assert.match(boardSvg(serializeScene(scene)), /<image /);
});

test('a dialog can ask for several lines', async () => {
  const { document } = new JSDOM('<!doctype html><body></body>').window;
  const answer = createDialogs(document).prompt('Code', '', { multiline: true });
  const field = document.querySelector('.dialog__input');
  assert.equal(field.tagName, 'TEXTAREA');
  field.value = 'a\nb';
  document.querySelector('.dialog__form').dispatchEvent(new document.defaultView.Event('submit', { cancelable: true }));
  assert.equal(await answer, 'a\nb');
});

test('a diagram of a project goes on the board and stays there', async () => {
  const storage = memory();
  const saved = createProjectStore({ storage }).save({ title: 'Shop', notation: 'uml-class', source: CODE });
  createProjectStore({ storage }).save({ title: 'Empty', notation: 'idr', source: '  ' });
  const page = open({ storage, answers: ['project', saved.id] });
  await page.insert();
  assert.deepEqual(
    page.asked[1].options.map((option) => option.label),
    ['Shop'],
  );
  const [item] = page.items();
  assert.equal(item.type, 'diagram');
  assert.equal(item.source, CODE);
  assert.equal(item.text, 'Shop');
  assert.equal(page.document.querySelector(`[data-id="${item.id}"] image`).getAttribute('href').slice(0, 5), 'data:');
  // two taps do not open a text editor on a picture
  page.document.querySelector(`[data-id="${item.id}"]`).dispatchEvent(new page.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert.equal(page.document.querySelector('.board__editor'), null);
});

test('a diagram of code goes on the board; a bad code or a cancel does not', async () => {
  const page = open({ answers: ['code', 'code', 'code', undefined], prompts: [CODE, 'diagram bogus', null], markup: html.en });
  await page.insert();
  assert.equal(page.items().length, 1);
  assert.equal(page.items()[0].notation, '');
  await page.insert();
  assert.match(page.status(), /could not be drawn/);
  assert.equal(page.items().length, 1);
  await page.insert();
  assert.equal(page.items().length, 1);
  await page.insert();
  assert.equal(page.items().length, 1);
});

test('without a project with a diagram the board says so; a closed list adds nothing', async () => {
  const empty = open({ answers: ['project'], markup: html.en });
  await empty.insert();
  assert.match(empty.status(), /No projects/);
  const storage = memory();
  const saved = createProjectStore({ storage }).save({ title: 'Shop', notation: 'uml-class', source: CODE });
  const closed = open({ storage, answers: ['project', null] });
  await closed.insert();
  assert.equal(closed.items().length, 0);
  assert.ok(saved.id);
});

test('a project with a source that cannot be drawn is refused', async () => {
  const storage = memory();
  const saved = createProjectStore({ storage }).save({ title: 'Bad', notation: 'x', source: 'diagram bogus' });
  const page = open({ storage, answers: ['project', saved.id] });
  await page.insert();
  assert.match(page.status(), /не удалось нарисовать/);
});

test('a board that cannot be read takes no diagram', () => {
  const storage = memory();
  const bad = createProjectStore({ storage }).save({ title: 'New', notation: 'board', kind: 'board', source: '{"v":9}' });
  const page = open({ storage, query: `?p=${bad.id}` });
  assert.equal(page.document.querySelector('[data-insert-diagram]').disabled, true);
  assert.equal(page.document.querySelector('[data-tool="sticky"]').disabled, true);
});
