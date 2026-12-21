import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initEditor } from '../../site/js/components/editor.js';
import { TEMPLATES, TEMPLATES_RU } from '../../site/js/notations/index.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const pages = { ru: readFileSync('site/app/editor.html', 'utf8'), en: readFileSync('site/en/app/editor.html', 'utf8') };

const open = (lang = 'ru', search = '') => {
  const window = new JSDOM(pages[lang], { url: `http://localhost/app/editor.html${search}` }).window;
  const { document } = window;
  const editor = initEditor({ root: document, storage: createStorage(createMemoryBackend()) });
  const choice = document.querySelector('[data-template-lang]');
  const second = () => document.querySelectorAll('.code__line')[1].textContent;
  const choose = (value) => {
    choice.value = value;
    choice.dispatchEvent(new window.Event('change'));
  };
  return { window, document, editor, choice, second, choose, firstLine: () => document.querySelector('.code__line').textContent };
};

test('the Russian page offers the template in Russian first and in English next to it', () => {
  const { choice, editor, second, choose, firstLine } = open('ru');
  assert.deepEqual(
    [...choice.options].map((option) => [option.value, option.textContent]),
    [
      ['ru', 'Шаблон: русский'],
      ['en', 'Шаблон: English'],
    ],
  );
  assert.equal(choice.value, 'ru');
  assert.equal(choice.getAttribute('aria-label'), 'Язык шаблона');
  editor.loadTemplate('dfd');
  assert.equal(second(), 'entity Клиент');
  // Nothing was edited, so the same template is shown again in the other language.
  choose('en');
  assert.equal(second(), 'entity Customer');
  assert.equal(firstLine(), TEMPLATES.dfd.split('\n')[0]);
  choose('ru');
  assert.equal(firstLine(), TEMPLATES_RU.dfd.split('\n')[0]);
});

test('an edited text is never replaced by a change of the template language, the next template follows the choice', () => {
  const { editor, document, second, choose, firstLine } = open('ru');
  editor.loadTemplate('erd');
  document.querySelector('.code__line code').textContent = 'diagram erd "Мой текст"';
  choose('en');
  assert.equal(firstLine(), 'diagram erd "Мой текст"');
  editor.loadTemplate('dfd');
  assert.equal(second(), 'entity Customer');
});

test('a change of the language before any template was loaded only remembers the choice', () => {
  const { editor, second, choose } = open('ru');
  choose('en');
  editor.loadTemplate('dfd');
  assert.equal(second(), 'entity Customer');
});

test('the English page starts with English and offers Russian', () => {
  const { choice, editor, second, choose } = open('en');
  assert.equal(choice.value, 'en');
  assert.equal(choice.getAttribute('aria-label'), 'Template language');
  assert.equal(choice.options[0].textContent, 'Template: Russian');
  editor.loadTemplate('dfd');
  assert.equal(second(), 'entity Customer');
  choose('ru');
  assert.equal(second(), 'entity Клиент');
});

test('?tl= in the address picks the template language and a wrong value is ignored', () => {
  const ru = open('en', '?tl=ru');
  assert.equal(ru.choice.value, 'ru');
  ru.editor.loadTemplate('dfd');
  assert.equal(ru.second(), 'entity Клиент');
  assert.equal(open('en', '?tl=xx').choice.value, 'en');
});

test('the title of the page names the notation of the loaded starter and keeps the name of an opened project', () => {
  const starter = open('en');
  starter.editor.loadTemplate('dfd');
  assert.equal(starter.document.title, 'Editor DFD — data flow diagram – DSLKit');
  const mine = open('ru', '?p=missing');
  const before = mine.document.title;
  mine.editor.loadTemplate('dfd');
  assert.equal(mine.document.title, before);
});

test('a loaded template shows in the list, in the address and in the name of the close button', () => {
  const { editor, document, window } = open('en');
  editor.loadTemplate('bpmn');
  assert.equal(document.querySelector('[data-notation-select]').value, 'bpmn');
  assert.equal(new window.URLSearchParams(window.location.search).get('template'), 'bpmn');
  const close = document.querySelector('.editor-tabs__close');
  assert.equal(close.getAttribute('aria-label'), 'Close the file bpmn.dsl');
  assert.equal(close.dataset.tip, 'Close the file bpmn.dsl');
  editor.loadTemplate('dfd');
  assert.equal(new window.URLSearchParams(window.location.search).get('template'), 'dfd');
  assert.equal(close.getAttribute('aria-label'), 'Close the file dfd.dsl');
});

test('the address of a project or a template of the user is not rewritten by a starter, a shared source is dropped', () => {
  const kept = open('en', '?p=abc');
  kept.editor.loadTemplate('bpmn');
  assert.equal(kept.window.location.search, '?p=abc');
  const shared = open('en', '?template=idef0#s=abc');
  shared.editor.loadTemplate('bpmn');
  assert.equal(shared.window.location.hash, '');
});

test('a page without the close button or the list of notations still loads a template', () => {
  const { editor, document } = open('en');
  document.querySelector('.editor-tabs__close').remove();
  editor.loadTemplate('erd');
  document.querySelector('[data-notation-select]').remove();
  assert.equal(editor.loadTemplate('dfd'), true);
});
