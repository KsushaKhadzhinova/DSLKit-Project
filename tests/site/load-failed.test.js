import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { JSDOM } from 'jsdom';

const source = readFileSync(new URL('../../site/js/early.js', import.meta.url), 'utf8');

const open = (lang) => {
  const dom = new JSDOM(`<!doctype html><html lang="${lang}"><body><script type="module" src="x.js"></script><img src="y.png"></body></html>`, {
    url: `http://localhost/${lang}/app/editor.html`,
    runScripts: 'outside-only',
  });
  dom.window.eval(source);
  return dom.window;
};
const fail = (window, node) => node.dispatchEvent(new window.Event('error'));

test('a module script that fails shows one visible message with a retry button, in the language of the page', () => {
  for (const [lang, text, button] of [
    ['ru', 'Не удалось загрузить страницу.', 'Повторить'],
    ['en', 'The page could not be loaded.', 'Retry'],
  ]) {
    const window = open(lang);
    const script = window.document.querySelector('script');
    fail(window, script);
    fail(window, script);
    const boxes = window.document.querySelectorAll('.load-failed');
    assert.equal(boxes.length, 1);
    assert.equal(boxes[0].getAttribute('role'), 'alert');
    assert.match(boxes[0].textContent, new RegExp(text));
    assert.equal(boxes[0].querySelector('button').textContent, button);
    assert.equal(typeof boxes[0].querySelector('button').onclick, 'function');
  }
});

test('other failing nodes and the page itself raise no message', () => {
  const window = open('en');
  fail(window, window.document.querySelector('img'));
  window.document.dispatchEvent(new window.Event('error'));
  assert.equal(window.document.querySelector('.load-failed'), null);
});
