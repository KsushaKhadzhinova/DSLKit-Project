import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mock, test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initBackLink } from '../../site/js/components/back-link.js';
import { initEditor } from '../../site/js/components/editor.js';
import { bindOverlay } from '../../site/js/components/overlay.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const key = (window, target, name, extra = {}) => {
  const event = new window.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...extra });
  target.dispatchEvent(event);
  return event;
};
const press = (window, target) => target.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true }));

const overlayPage = (inner = '<button id="a">A</button><button id="b">B</button><button id="c" hidden>C</button>') => {
  const window = new JSDOM(
    `<!doctype html><body><button id="opener">open</button><div id="out">outside</div><section id="panel" hidden>${inner}</section></body>`,
  ).window;
  const { document } = window;
  const panel = document.querySelector('#panel');
  const close = mock.fn(() => {
    panel.hidden = true;
    overlay.closed();
  });
  const overlay = bindOverlay({ root: document, panel, close });
  const open = () => {
    overlay.opened();
    panel.hidden = false;
    document.querySelector('#a')?.focus();
  };
  return { window, document, panel, close, overlay, open };
};

test('overlay: Escape and a press outside close the panel and the focus goes back to the opener', () => {
  const t = overlayPage();
  t.document.querySelector('#opener').focus();
  key(t.window, t.document.body, 'Escape');
  assert.equal(t.close.mock.callCount(), 0, 'nothing is open yet');
  t.open();
  t.overlay.opened();
  press(t.window, t.document.querySelector('#a'));
  assert.equal(t.close.mock.callCount(), 0, 'a press inside is not outside');
  const escape = key(t.window, t.document.body, 'Escape');
  assert.equal(escape.defaultPrevented, true);
  assert.equal(t.close.mock.callCount(), 1);
  assert.equal(t.document.activeElement.id, 'opener');
  t.open();
  press(t.window, t.document.querySelector('#out'));
  assert.equal(t.close.mock.callCount(), 2);
  press(t.window, t.document.querySelector('#out'));
  assert.equal(t.close.mock.callCount(), 2, 'a closed panel ignores presses');
});

test('overlay: windows and toasts opened over the panel belong to it', () => {
  const t = overlayPage();
  t.open();
  const toast = t.document.createElement('div');
  toast.className = 'toasts';
  t.document.body.append(toast);
  press(t.window, toast);
  assert.equal(t.close.mock.callCount(), 0);
  const dialog = t.document.createElement('div');
  dialog.className = 'dialog';
  t.document.body.append(dialog);
  key(t.window, dialog, 'Escape');
  assert.equal(t.close.mock.callCount(), 0, 'Escape belongs to the own dialog first');
  dialog.remove();
  key(t.window, t.document.body, 'Escape');
  assert.equal(t.close.mock.callCount(), 1);
});

test('overlay: Tab stays inside the panel and skips hidden controls', () => {
  const t = overlayPage();
  t.open();
  const a = t.document.querySelector('#a');
  const b = t.document.querySelector('#b');
  b.focus();
  assert.equal(key(t.window, b, 'Tab').defaultPrevented, true);
  assert.equal(t.document.activeElement, a, 'the last control leads to the first');
  assert.equal(key(t.window, a, 'Tab', { shiftKey: true }).defaultPrevented, true);
  assert.equal(t.document.activeElement, b, 'the first control leads back to the last');
  a.focus();
  assert.equal(key(t.window, a, 'Tab').defaultPrevented, false, 'in the middle the browser moves the focus itself');
  t.document.querySelector('#opener').focus();
  key(t.window, t.document.body, 'Tab');
  assert.equal(t.document.activeElement, a, 'the focus outside is pulled in');
});

test('overlay: a panel with no controls lets Tab go; a lost opener is not focused', () => {
  const t = overlayPage('<p>text</p>');
  t.open();
  assert.equal(key(t.window, t.document.body, 'Tab').defaultPrevented, false);
  t.document.querySelector('#opener').remove();
  t.document.querySelector('#out').focus();
  t.close();
  t.overlay.closed();
  assert.equal(t.document.activeElement, t.document.body);
  const none = overlayPage();
  none.overlay.closed();
});

const html = { ru: readFileSync('site/app/editor.html', 'utf8'), en: readFileSync('site/en/app/editor.html', 'utf8') };

test('the unsaved changes window has a close button and a press on the backdrop is Cancel', () => {
  for (const lang of ['ru', 'en']) {
    const window = new JSDOM(html[lang], { url: 'http://localhost/app/editor.html' }).window;
    const { document } = window;
    initEditor({ root: document, storage: createStorage(createMemoryBackend()), setTimer: () => 0, clearTimer: () => {} });
    const dialog = document.querySelector('#close-tab-modal');
    const x = dialog.querySelector('.modal__close');
    assert.equal(x.getAttribute('aria-label'), lang === 'ru' ? 'Закрыть окно' : 'Close the window');
    assert.equal(x.value, 'cancel');
    dialog.setAttribute('open', '');
    dialog.close = mock.fn();
    dialog.querySelector('.modal__text').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    assert.equal(dialog.close.mock.callCount(), 0, 'a press inside the window keeps it');
    dialog.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    assert.equal(dialog.close.mock.callCount(), 1);
    // One rule for the logo: it leads to the home page; the project list stays one step away in the menu.
    const logo = document.querySelector('.editor-toolbar__logo');
    assert.equal(logo.getAttribute('href'), '../index.html');
    assert.match(logo.getAttribute('aria-label'), /DSLKit: (на главную|home)/);
    assert.match(document.querySelector('.editor-menu a[href="dashboard.html"]').textContent.trim(), /^(Мои проекты|My projects)$/);
  }
});

const inner = (path, { referrer = '', length = 3, lang = 'ru', bar = 'app-topbar' } = {}) => {
  const window = new JSDOM(`<!doctype html><html lang="${lang}"><body><header class="${bar}"><a>logo</a></header><main></main></body></html>`, {
    url: `http://localhost${path}`,
    ...(referrer ? { referrer } : {}),
  }).window;
  const back = mock.fn();
  Object.defineProperty(window, 'history', { value: { length, back } });
  return { window, document: window.document, back };
};

test('back link: one step back in the history after a page of this site, otherwise its own address', () => {
  const t = inner('/app/settings.html', { referrer: 'http://localhost/app/docs.html' });
  const { link } = initBackLink({ root: t.document });
  assert.equal(t.document.querySelector('.app-topbar').firstChild, link);
  assert.equal(link.getAttribute('href'), 'dashboard.html');
  assert.equal(link.getAttribute('aria-label'), 'Назад на предыдущую страницу');
  assert.equal(link.textContent, '← Назад');
  assert.equal(initBackLink({ root: t.document }), null, 'one link only');
  const event = new t.window.MouseEvent('click', { bubbles: true, cancelable: true });
  link.dispatchEvent(event);
  assert.equal(event.defaultPrevented, true);
  assert.equal(t.back.mock.callCount(), 1);
});

test('back link preserves native navigation for modified and non-primary clicks', () => {
  const t = inner('/app/settings.html', { referrer: 'http://localhost/app/docs.html' });
  const { link } = initBackLink({ root: t.document });
  for (const options of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
    const event = new t.window.MouseEvent('click', { bubbles: true, cancelable: true, ...options });
    link.dispatchEvent(event);
    assert.equal(event.defaultPrevented, false);
  }
  const canceled = new t.window.MouseEvent('click', { bubbles: true, cancelable: true });
  canceled.preventDefault();
  link.dispatchEvent(canceled);
  assert.equal(t.back.mock.callCount(), 0);
  t.window.close();
});

test('back link: no history to use means the link is followed; the sign in pages go to the home page; the editor and the project list have none', () => {
  const followed = (options) => {
    const t = inner('/en/app/docs.html', { lang: 'en', ...options });
    const { link } = initBackLink({ root: t.document });
    const event = new t.window.MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(event);
    assert.equal(event.defaultPrevented, false);
    assert.equal(t.back.mock.callCount(), 0);
    assert.equal(link.textContent, '← Back');
  };
  followed({});
  followed({ referrer: 'https://other.example/page' });
  followed({ referrer: 'http://localhost/en/app/docs.html' });
  followed({ referrer: 'http://localhost/en/app/settings.html', length: 1 });
  const auth = inner('/app/login.html', { bar: 'header__inner' });
  assert.equal(initBackLink({ root: auth.document }).link.getAttribute('href'), '../index.html');
  assert.equal(initBackLink({ root: inner('/app/dashboard.html').document }), null);
  assert.equal(initBackLink({ root: inner('/app/editor.html').document }), null);
  assert.equal(initBackLink({ root: inner('/index.html').document }), null);
  assert.equal(initBackLink({ root: new JSDOM('<!doctype html><body></body>', { url: 'http://localhost/app/docs.html' }).window.document }), null);
});

test('the editor shows a labelled My projects link in the toolbar and in the explorer, and the logo still leads home', () => {
  for (const lang of ['ru', 'en']) {
    const { document } = new JSDOM(html[lang], { url: 'http://localhost/app/editor.html' }).window;
    const word = lang === 'ru' ? 'Мои проекты' : 'My projects';
    const toolbar = document.querySelector('.editor-toolbar__row > a.editor-toolbar__projects');
    const side = document.querySelector('.editor-sidebar > a.editor-sidebar__projects');
    for (const link of [toolbar, side]) {
      assert.equal(link.getAttribute('href'), 'dashboard.html');
      assert.equal(link.textContent.trim(), word);
    }
    assert.equal(document.querySelector('.editor-toolbar__logo').getAttribute('href'), '../index.html');
    assert.equal(document.querySelector('.editor-sidebar > h2:first-child').textContent.length > 0, true);
  }
});

test('the navigation style sheet is part of the bundle', () => {
  assert.match(readFileSync('site/css/style.css', 'utf8'), /navigation\.css/);
});
