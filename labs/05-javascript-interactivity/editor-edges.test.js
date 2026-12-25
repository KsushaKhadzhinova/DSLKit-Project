import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { readCode, showCode } from '../../site/js/components/code-lines.js';
import { initEditorPalette } from '../../site/js/components/editor-palette.js';
import { parseDiagram, renderNotation } from '../../site/js/notations/index.js';
import { edgeAt, labelEdge, removeEdge } from '../../site/js/utils/edge-edit.js';
import { serializeSvg } from '../../site/js/utils/exporters.js';

const pages = { ru: readFileSync('site/app/editor.html', 'utf8'), en: readFileSync('site/en/app/editor.html', 'utf8') };
const CODE = 'diagram bpmn "Flow"\nstart s "Go"\ntask t "Work"\nend e\nflow s -> t\nflow t -> e "Done"';
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

const setup = async ({ lang = 'ru', code = CODE } = {}) => {
  const window = new JSDOM(pages[lang], { url: 'http://localhost/', pretendToBeVisual: true }).window;
  const { document } = window;
  const $ = (selector) => document.querySelector(selector);
  const codeLines = $('.code__lines');
  const remote = $('.canvas__remote');
  showCode(document, codeLines, code);
  const draw = () => {
    remote.hidden = false;
    remote.innerHTML = renderNotation(parseDiagram(readCode(codeLines)));
  };
  draw();
  $('.app-page--editor').addEventListener('dslkit:run', draw);
  const api = initEditorPalette({ root: document });
  await tick();
  const fire = (target, type, init = {}) => {
    const Event = type.startsWith('key') ? window.KeyboardEvent : window.MouseEvent;
    const event = new Event(type, { bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
  };
  const hit = (line) => remote.querySelector(`.notation__edge-hit[data-line="${line}"]`);
  const say = () => $('.palette__message').textContent;
  return { window, document, $, api, remote, codeLines, fire, hit, say, draw, code: () => readCode(codeLines) };
};
const picked = (t) => [...t.remote.querySelectorAll('.notation__edge--picked')].map((node) => node.dataset.line);
const field = (t) => t.$('.board-edit');

test('every link gets a wide keyboard reachable copy named by its line', async () => {
  const t = await setup({ lang: 'en' });
  const hits = [...t.remote.querySelectorAll('.notation__edge-hit')];
  assert.equal(hits.length, 2);
  assert.equal(hits[0].getAttribute('tabindex'), '0');
  assert.equal(hits[0].getAttribute('role'), 'button');
  assert.equal(hits[0].getAttribute('aria-label'), 'Link: flow s -> t');
  assert.equal(hits[0].querySelector('title').textContent, 'Link: flow s -> t', 'the hover hint names the link');
  assert.equal(hits[1].querySelector('title').textContent, 'Link: flow t -> e "Done"');
  t.remote.append(t.document.createElement('i'));
  await tick();
  assert.equal(t.remote.querySelectorAll('.notation__edge-hit').length, 2);
  const svg = t.remote.querySelector('svg');
  assert.ok(!serializeSvg(svg, t.window).includes('notation__edge-hit'));
});

test('a click selects a link, marks its code line and the toolbar deletes it', async () => {
  const t = await setup();
  t.fire(t.hit(5), 'click');
  assert.deepEqual(picked(t), ['5']);
  assert.equal(t.codeLines.querySelector('.code__line--found').textContent, 'flow s -> t');
  assert.equal(t.$('.palette__remove').getAttribute('aria-disabled'), 'false');
  assert.match(t.say(), /^Выбрана связь: flow s -> t/);
  t.fire(t.$('.palette__remove'), 'click');
  await tick();
  assert.equal(t.code(), removeEdge(CODE, 5));
  assert.equal(t.say(), 'Связь удалена: flow s -> t.');
  assert.equal(t.document.activeElement, t.hit(5), 'the keyboard goes to the link that is left');
  assert.deepEqual(picked(t), []);
});

test('the keyboard selects, deletes and relabels a link', async () => {
  const t = await setup();
  t.fire(t.hit(5), 'keydown', { key: 'Enter' });
  assert.deepEqual(picked(t), ['5']);
  t.fire(t.hit(5), 'keydown', { key: 'a' });
  t.fire(t.remote, 'keydown', { key: 'Delete' });
  t.fire(t.hit(6), 'keydown', { key: 'F2' });
  assert.equal(field(t).value, 'Done');
  field(t).value = 'Ready';
  t.fire(field(t), 'keydown', { key: 'Enter' });
  await tick();
  assert.match(t.code(), /flow t -> e "Ready"/);
  assert.deepEqual(picked(t), ['6']);
  assert.equal(t.say(), 'Подпись связи изменена.');
  t.fire(t.hit(6), 'keydown', { key: ' ' });
  t.fire(t.hit(6), 'keydown', { key: 'Backspace' });
  assert.ok(!t.code().includes('Ready'));
});

test('a double click and the rename button relabel a link; Escape keeps the old label', async () => {
  const t = await setup();
  t.fire(t.hit(5), 'dblclick');
  field(t).value = 'Yes';
  t.fire(field(t), 'keydown', { key: 'Escape' });
  assert.equal(t.code(), CODE);
  t.fire(t.$('.palette__edit'), 'click');
  field(t).value = 'Yes';
  field(t).dispatchEvent(new t.window.Event('blur'));
  assert.match(t.code(), /flow s -> t "Yes"/);
});

test('a block and a link are never selected together', async () => {
  const t = await setup();
  const node = t.remote.querySelector('.notation__node');
  t.fire(node, 'click');
  t.fire(t.hit(5), 'click');
  assert.equal(t.remote.querySelectorAll('.notation__node--picked').length, 0);
  t.fire(t.remote.querySelector('.notation__node'), 'click');
  assert.deepEqual(picked(t), []);
});

test('a selection is dropped when its line changes, and a drawing behind the code is refused', async () => {
  const t = await setup();
  t.fire(t.hit(5), 'click');
  t.$('.app-page--editor').dispatchEvent(new t.window.CustomEvent('dslkit:run'));
  await tick();
  assert.deepEqual(picked(t), ['5']);
  showCode(t.document, t.codeLines, CODE.replace('flow s -> t\n', 'flow s -> e\n'));
  t.fire(t.$('.palette__remove'), 'click');
  assert.match(t.say(), /ещё не обновилась/);
  t.fire(t.$('.palette__edit'), 'click');
  assert.match(t.say(), /ещё не обновилась/);
  t.$('.app-page--editor').dispatchEvent(new t.window.CustomEvent('dslkit:run'));
  await tick();
  assert.deepEqual(picked(t), []);
  showCode(t.document, t.codeLines, 'diagram bpmn "x"');
  t.fire(t.hit(6), 'click');
  assert.match(t.say(), /ещё не обновилась/);
});

test('the label is not written when the line changed while the field was open', async () => {
  const t = await setup();
  t.fire(t.hit(5), 'dblclick');
  showCode(t.document, t.codeLines, CODE.replace('flow s -> t\n', 'flow s -> e\n'));
  field(t).value = 'Late';
  t.fire(field(t), 'keydown', { key: 'Enter' });
  assert.ok(!t.code().includes('Late'));
  assert.equal(t.say(), 'У этой связи не может быть такой подписи.');
});

test('in the Connect mode a link is not selected', async () => {
  const t = await setup();
  t.fire(t.$('.palette__mode'), 'click');
  t.fire(t.hit(5), 'click');
  t.fire(t.hit(5), 'keydown', { key: 'Enter' });
  t.fire(t.hit(5), 'dblclick');
  assert.deepEqual(picked(t), []);
  assert.equal(field(t), null);
});

test('labelEdge writes the label the way each notation spells it', () => {
  const of = (code, line, label) => labelEdge(code, line, label)?.split('\n')[line - 1];
  const bpmn = 'diagram bpmn\nstart s "S"\nend e "E"\nflow s -> e color=#ff0000';
  assert.equal(of(bpmn, 4, 'a "b" \\c'), 'flow s -> e "a \\"b\\" \\\\c" color=#ff0000');
  const classes = 'diagram uml class\nclass A\nclass B\nA "1" --> "*" B\nA --|> B : old';
  assert.equal(of(classes, 4, 'uses'), 'A "1" --> "*" B : uses');
  assert.equal(of(classes, 5, 'new'), 'A --|> B : new');
  const er = 'diagram erd\nentity A {\n  id: int pk\n}\nentity B {\n  id: int pk\n}\nrelationship A 1:N B';
  assert.equal(of(er, 8, 'owns'), 'relationship A 1:N B "owns"');
  const useCase = 'diagram uml usecase\nactor a "A"\nusecase u "U"\nusecase v "V"\ninclude u -> v';
  assert.equal(labelEdge(useCase, 5, 'x'), null);
  assert.equal(labelEdge(bpmn, 2, 'x'), null);
  assert.equal(edgeAt('diagram bpmn', 1), null);
  const category = 'diagram idef1x\nentity P {\n  id: int pk\n}\nentity C dependent {\n  id: int pk fk\n}\ncategory P complete kind : C';
  assert.equal(labelEdge(category, 8, 'x'), null);
});

test('a drawing that lost its links does not break renaming, deleting or the focus', async () => {
  const t = await setup();
  t.fire(t.hit(5), 'click');
  t.hit(5).remove();
  t.hit(6).remove();
  t.fire(t.$('.palette__edit'), 'click');
  field(t).value = 'Gone';
  t.fire(field(t), 'keydown', { key: 'Enter' });
  t.remote.textContent = '';
  await tick();
  assert.match(t.code(), /flow s -> t "Gone"/);
  t.fire(t.$('.palette__remove'), 'click');
  await tick();
  assert.ok(!t.code().includes('Gone'));
});

test('a redraw that does not have the selected link keeps the focus where it is', async () => {
  const t = await setup();
  t.fire(t.hit(5), 'dblclick');
  t.$('.app-page--editor').addEventListener('dslkit:run', () => (t.remote.innerHTML = '<p></p>'));
  field(t).value = 'Yes';
  t.fire(field(t), 'keydown', { key: 'Enter' });
  await tick();
  assert.match(t.code(), /flow s -> t "Yes"/);
  t.fire(t.$('.palette__remove'), 'click');
  assert.ok(!t.code().includes('Yes'));
});

test('deleting the only link leaves no link to focus', async () => {
  const t = await setup({ code: 'diagram bpmn "One"\nstart s "Go"\nend e\nflow s -> e' });
  t.fire(t.hit(4), 'keydown', { key: 'Delete' });
  await tick();
  assert.ok(!t.code().includes('flow'));
});
