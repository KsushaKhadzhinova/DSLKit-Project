import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initFilePick } from '../../site/js/components/file-pick.js';

const page = (lang) => new JSDOM(`<!doctype html><html lang="${lang}"><body><input id="f" type="file" class="form__input" /></body></html>`).window;

test('the file input gets a button and a file name in the language of the page', () => {
  const window = page('ru');
  const document = window.document;
  assert.deepEqual(initFilePick({ root: document }), { count: 1 });
  const input = document.querySelector('input');
  const name = document.querySelector('.file-pick__name');
  assert.equal(document.querySelector('label[for="f"]').textContent, 'Выбрать файл');
  assert.equal(name.textContent, 'Файл не выбран');
  Object.defineProperty(input, 'files', { configurable: true, value: [{ name: 'a.json' }] });
  input.dispatchEvent(new window.Event('change'));
  assert.equal(name.textContent, 'a.json');
  Object.defineProperty(input, 'files', { configurable: true, value: [] });
  input.dispatchEvent(new window.Event('change'));
  assert.equal(name.textContent, 'Файл не выбран');
});

test('English page and a page without file inputs', () => {
  const document = page('en').document;
  initFilePick({ root: document });
  assert.equal(document.querySelector('label').textContent, 'Choose a file');
  assert.equal(initFilePick({ root: new JSDOM('').window.document }), null);
});
