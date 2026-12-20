import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { TOUR_KEY, TOUR_STEPS, initTour } from '../../site/js/components/tour.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const html = readFileSync('site/app/editor.html', 'utf8');
const htmlEn = readFileSync('site/en/app/editor.html', 'utf8');
const memory = () => createStorage(createMemoryBackend());
const setup = ({ page = html, storage = memory() } = {}) => {
  const window = new JSDOM(page, { url: 'http://localhost/' }).window;
  const document = window.document;
  const api = initTour({ root: document, storage });
  return { window, document, storage, api };
};
const card = (document) => document.querySelector('.tour');
const buttons = (document) => [...card(document).querySelectorAll('button')].map((button) => button.textContent);
const press = (document, label) => [...card(document).querySelectorAll('button')].find((button) => button.textContent === label).click();

test('the editor tour has twelve steps', () => {
  assert.equal(TOUR_STEPS, 11);
});

test('a page without the editor or without the parts of the tour has no tour', () => {
  const plain = new JSDOM('<!doctype html><html><body></body></html>').window;
  assert.equal(initTour({ root: plain.document, storage: memory() }), null);
  const empty = new JSDOM('<!doctype html><html><body><div class="app-page--editor"></div></body></html>').window;
  assert.equal(initTour({ root: empty.document, storage: memory() }), null);
});

test('a new visitor sees the first step and the part it talks about is outlined', () => {
  const { document, api } = setup();
  assert.equal(api.isOpen(), true);
  assert.equal(card(document).getAttribute('role'), 'dialog');
  assert.equal(card(document).querySelector('.tour__title').textContent, 'Код диаграммы');
  assert.equal(card(document).querySelector('.tour__count').textContent, 'Шаг 1 из 11');
  assert.deepEqual(buttons(document), ['Пропустить', 'Далее']);
  assert.equal(document.querySelectorAll('.tour__target').length, 1);
  assert.ok(document.querySelector('.code').classList.contains('tour__target'));
  assert.equal(document.activeElement.textContent, 'Далее');
});

test('Next and Back walk through all the steps, the last one says Done and remembers it', () => {
  const { document, storage, api } = setup();
  const titles = [];
  for (let step = 0; step < 10; step += 1) {
    titles.push(card(document).querySelector('.tour__title').textContent);
    press(document, 'Далее');
  }
  titles.push(card(document).querySelector('.tour__title').textContent);
  assert.deepEqual(titles.slice(0, 4), ['Код диаграммы', 'Шаблоны', 'Запуск', 'Холст']);
  assert.equal(titles.at(-1), 'Остальные действия');
  assert.deepEqual(buttons(document), ['Назад', 'Пропустить', 'Готово']);
  assert.equal(api.step(), 10);
  press(document, 'Назад');
  assert.equal(api.step(), 9);
  assert.equal(document.querySelectorAll('.tour__target').length, 1);
  press(document, 'Далее');
  press(document, 'Готово');
  assert.equal(api.isOpen(), false);
  assert.equal(card(document), null);
  assert.equal(document.querySelector('.tour__target'), null);
  assert.equal(storage.get(TOUR_KEY), true);
});

test('Skip and Escape close the tour for good', () => {
  const skipped = setup();
  press(skipped.document, 'Пропустить');
  assert.equal(skipped.api.isOpen(), false);
  assert.equal(skipped.storage.get(TOUR_KEY), true);
  const escaped = setup();
  escaped.document.dispatchEvent(new escaped.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert.equal(escaped.api.isOpen(), true, 'other keys do nothing');
  escaped.document.dispatchEvent(new escaped.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(escaped.api.isOpen(), false);
  assert.equal(escaped.storage.get(TOUR_KEY), true);
  escaped.document.dispatchEvent(new escaped.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(escaped.api.isOpen(), false, 'the key listener is gone');
});

test('a visitor who has seen the tour is not interrupted, the menu opens it again', () => {
  const storage = memory();
  storage.set(TOUR_KEY, true);
  const { document, api } = setup({ storage });
  assert.equal(api.isOpen(), false);
  document.querySelector('[data-tour-start]').click();
  assert.equal(api.isOpen(), true);
  assert.equal(card(document).querySelector('.tour__count').textContent, 'Шаг 1 из 11');
  press(document, 'Далее');
  document.querySelector('[data-tour-start]').click();
  assert.equal(document.querySelectorAll('.tour').length, 1, 'there is never more than one card');
  assert.equal(api.step(), 0);
});

test('the API can go on and close the tour', () => {
  const { document, api } = setup();
  api.next();
  assert.equal(api.step(), 1);
  api.close();
  assert.equal(api.isOpen(), false);
  api.next();
  assert.equal(api.isOpen(), false, 'there is nothing to go on with');
  api.start();
  for (let step = 0; step < 10; step += 1) api.next();
  assert.equal(api.step(), 10);
  api.next();
  assert.equal(api.isOpen(), false, 'after the last step the tour ends');
  assert.equal(document.querySelector('.tour'), null);
});

test('the English page has the tour in English', () => {
  const { document } = setup({ page: htmlEn });
  assert.equal(card(document).querySelector('.tour__title').textContent, 'Diagram code');
  assert.equal(card(document).querySelector('.tour__count').textContent, 'Step 1 of 11');
  assert.deepEqual(buttons(document), ['Skip', 'Next']);
  press(document, 'Next');
  assert.deepEqual(buttons(document), ['Back', 'Skip', 'Next']);
});

test('the outlined part is scrolled into view where the browser can do it', () => {
  const window = new JSDOM(html, { url: 'http://localhost/' }).window;
  const scrolled = [];
  window.HTMLElement.prototype.scrollIntoView = function scrollIntoView(options) {
    scrolled.push([this.className, options]);
  };
  initTour({ root: window.document, storage: memory() });
  assert.deepEqual(scrolled, [[scrolled[0][0], { block: 'nearest' }]]);
  assert.match(scrolled[0][0], /tour__target/);
});

test('U2: a press outside the card closes the tour for good, a press inside or on the start button does not', () => {
  const { document, window, storage, api } = setup();
  const click = (node) => node.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  click(card(document).querySelector('.tour__text'));
  assert.equal(api.isOpen(), true);
  const start = document.querySelector('[data-tour-start]');
  click(start);
  assert.equal(api.isOpen(), true);
  click(document.querySelector('.problems') ?? document.body);
  assert.equal(api.isOpen(), false);
  assert.equal(storage.get(TOUR_KEY), true);
  // After it is closed a press anywhere changes nothing, and the document itself is no element with closest().
  click(document.body);
  document.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(api.isOpen(), false);
});

test('low screens: the card keeps its buttons outside the scrolling text and is placed away from the outlined part', () => {
  const { document, window } = setup();
  const view = card(document);
  assert.ok(view.querySelector('.tour__body .tour__text'), 'the text scrolls in its own box');
  assert.equal(view.querySelector('.tour__body .tour__actions'), null, 'the buttons stay reachable');
  assert.ok(['top', 'bottom'].includes(view.dataset.placement));
  window.HTMLElement.prototype.getBoundingClientRect = function rect() {
    return this.classList.contains('tour__target') ? { top: 10, bottom: 50, left: 0, right: 10 } : { top: 0, bottom: 0, left: 0, right: 0 };
  };
  press(document, 'Далее');
  assert.equal(card(document).dataset.placement, 'bottom', 'a target in the top half leaves the bottom for the card');
  window.HTMLElement.prototype.getBoundingClientRect = function rect() {
    return this.classList.contains('tour__target') ? { top: 600, bottom: 700, left: 0, right: 10 } : { top: 0, bottom: 0, left: 0, right: 0 };
  };
  press(document, 'Далее');
  assert.equal(card(document).dataset.placement, 'top', 'a target in the bottom half leaves the top for the card');
  assert.equal(card(document).dataset.side, 'end', 'a target on the left leaves the right side');
  window.HTMLElement.prototype.getBoundingClientRect = function rect() {
    return this.classList.contains('tour__target') ? { top: 600, bottom: 700, left: 900, right: 1000 } : { top: 0, bottom: 0, left: 0, right: 0 };
  };
  press(document, 'Назад');
  assert.equal(card(document).dataset.side, 'start', 'a target on the right leaves the left side');
});

test('low screens: the card is focusable and Tab stays inside it', () => {
  const { document, window } = setup();
  const view = card(document);
  assert.equal(view.getAttribute('tabindex'), '-1');
  const tab = (shiftKey) => {
    const event = new window.KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
    document.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const [skip, next] = view.querySelectorAll('button');
  next.focus();
  assert.equal(tab(false), true, 'Tab from the last button wraps');
  assert.equal(document.activeElement, skip);
  assert.equal(tab(true), true, 'Shift+Tab from the first button wraps');
  assert.equal(document.activeElement, next);
  assert.equal(tab(false), true);
  document.activeElement.blur();
  assert.equal(tab(true), true, 'focus outside the card is brought back');
  document.activeElement.blur();
  assert.equal(tab(false), true, 'forward from outside lands on the first button');
  assert.equal(document.activeElement, skip);
  assert.equal(tab(false), false, 'Tab between the buttons is left to the browser');
});

test('low screens: the stylesheet fits the card to the viewport and gives touch buttons 44px', () => {
  const css = readFileSync('site/css/editor.css', 'utf8');
  const block = css.slice(css.indexOf('\n.tour {'), css.indexOf('.tour__target {'));
  assert.match(block, /max-height:\s*calc\(100dvh/);
  assert.match(block, /\.tour__body\s*{[^}]*overflow-y:\s*auto/);
  assert.match(block, /min-height:\s*44px/);
});

test('a hidden part is not outlined: the view that holds it is opened, and the choice of the visitor comes back', () => {
  const window = new JSDOM(html, { url: 'http://localhost/' }).window;
  const document = window.document;
  const views = [...document.querySelectorAll('[data-view]')];
  const choose = (name) => views.forEach((node) => node.setAttribute('aria-pressed', String(node.dataset.view === name)));
  views.forEach((node) => node.addEventListener('click', () => choose(node.dataset.view)));
  choose('canvas');
  const code = () => document.querySelector('[data-view="code"][aria-pressed="true"]') !== null;
  const visible = (node) => !node.matches('.code') || code();
  const api = initTour({ root: document, storage: memory(), visible });
  assert.equal(api.isOpen(), true, 'the press on the switch is not taken for a press outside');
  assert.ok(document.querySelector('.code').classList.contains('tour__target'));
  api.close();
  assert.equal(code(), false);
  assert.equal(document.querySelector('[data-view="canvas"]').getAttribute('aria-pressed'), 'true');
  const none = initTour({ root: document, storage: memory(), visible: () => false });
  assert.equal(none.isOpen(), true);
  assert.equal(document.querySelector('.tour__target'), null, 'with nothing on the screen nothing is outlined');
  for (let step = 1; step < TOUR_STEPS; step += 1) none.next();
  assert.equal(document.querySelector('.tour__target'), null);
});

test('the browser check leaves out what is hidden, empty or pushed off the screen', () => {
  const window = new JSDOM(html, { url: 'http://localhost/' }).window;
  const document = window.document;
  let box = { width: 10, right: 10, left: 0, top: 0, bottom: 10 };
  window.HTMLElement.prototype.checkVisibility = () => true;
  window.HTMLElement.prototype.getBoundingClientRect = () => box;
  const api = initTour({ root: document, storage: memory() });
  assert.ok(document.querySelector('.tour__target'));
  for (const off of [{ width: 0 }, { right: -1 }, { left: 5000 }]) {
    box = { width: 10, right: 10, left: 0, top: 0, bottom: 10, ...off };
    api.start();
    assert.equal(document.querySelector('.tour__target'), null);
  }
  box = { width: 10, right: 10, left: 0, top: 0, bottom: 10 };
  document.querySelector('.code').setAttribute('hidden', '');
  api.start();
  assert.equal(document.querySelector('.code').classList.contains('tour__target'), false);
});

test('the dashboard, templates, docs, expert and decision pages have their own tour with its own memory', () => {
  for (const [file, name] of [
    ['dashboard', 'dashboard'],
    ['welcome', 'templates'],
    ['docs', 'docs'],
    ['expert', 'expert'],
    ['decision', 'decision'],
  ]) {
    for (const folder of ['site/app/', 'site/en/app/']) {
      const { document, storage, api } = setup({ page: readFileSync(`${folder}${file}.html`, 'utf8') });
      assert.equal(api.isOpen(), true, `${folder}${file}`);
      const total = Number(card(document).querySelector('.tour__count').textContent.split(' ').at(-1));
      assert.ok(total >= 3, `${folder}${file}`);
      for (let step = 1; step < total; step += 1) api.next();
      api.next();
      assert.equal(storage.get(`${TOUR_KEY}-${name}`), true);
      assert.equal(storage.get(TOUR_KEY, false), false);
      document.querySelector('.tour-start').click();
      assert.equal(api.isOpen(), true);
    }
  }
});

test('the tour opens on the next frame, when the page is drawn, and only once', () => {
  for (const early of [false, true]) {
    const window = new JSDOM(html, { url: 'http://localhost/' }).window;
    const frames = [];
    window.requestAnimationFrame = (callback) => frames.push(callback);
    const api = initTour({ root: window.document, storage: memory() });
    assert.equal(api.isOpen(), false);
    if (early) api.start();
    frames.forEach((frame) => frame());
    assert.equal(api.isOpen(), true);
    assert.equal(window.document.querySelectorAll('.tour').length, 1);
  }
});
