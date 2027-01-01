import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { showCode } from '../../site/js/components/code-lines.js';
import { initEditorProperties } from '../../site/js/components/editor-properties.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const page = readFileSync('site/app/editor.html', 'utf8');
const item = (id, title, notation, source) => ({ id, title, notation, source, updated: 1, created: 1, rev: 1 });
const BAKE = 'diagram idef0 "Bake"\nbox A0 "Bake" {\n output: Pizza\n}';
const KITCHEN = 'diagram idef0 "Kitchen"\nbox A1 "Bake" {\n output: Pizza\n}';

const open = (source, projects, search = '?p=here') => {
  const window = new JSDOM(page, { url: `http://localhost/${search}`, pretendToBeVisual: true }).window;
  const { document } = window;
  const storage = createStorage(createMemoryBackend());
  storage.set('projects', projects);
  showCode(document, document.querySelector('.code__lines'), source);
  initEditorProperties({ root: document, storage });
  const pick = (id) => document.querySelector('.app-page--editor').dispatchEvent(new window.CustomEvent('dslkit:pick', { bubbles: true, detail: { id } }));
  return { document, pick };
};

test('the panel lists the same element and the IDEF0 decomposition of the other projects', () => {
  const t = open(KITCHEN, [item('here', 'Kitchen', 'idef0', KITCHEN), item('p1', 'Bake', 'idef0', BAKE)]);
  t.pick('A1');
  const links = [...t.document.querySelectorAll('.props__other a')];
  assert.equal(links.length, 1);
  assert.match(links[0].textContent, /Bake/);
  assert.equal(links[0].getAttribute('href'), '?p=p1');
  assert.equal(t.document.querySelector('#props-other-heading').hidden, false);
});

test('the context box names its parent, and the same id in another diagram is listed with its line', () => {
  const t = open(BAKE, [item('here', 'Bake', 'idef0', BAKE), item('p2', 'Kitchen', 'idef0', 'diagram idef0 "Kitchen"\nbox A0 "Bake" {\n}')]);
  t.pick('A0');
  const texts = [...t.document.querySelectorAll('.props__other a')].map((link) => link.textContent);
  assert.equal(texts.length, 2);
  assert.ok(texts.some((text) => text.includes('Kitchen: строка 2')));
  assert.ok(texts.some((text) => text.includes('Родитель')));
});

test('with nothing elsewhere the list is hidden', () => {
  const t = open(BAKE, [item('here', 'Bake', 'idef0', BAKE)]);
  t.pick('A0');
  assert.equal(t.document.querySelector('.props__other').hidden, true);
  assert.equal(t.document.querySelector('#props-other-heading').hidden, true);
});

test('another notation shows the same-named element only, and a page without a saved list stays quiet', () => {
  const dfd = 'diagram dfd "A"\nentity user "User"';
  const t = open(dfd, [item('here', 'A', 'dfd', dfd), item('d2', 'B', 'dfd', dfd)], '');
  t.pick('user');
  assert.equal(t.document.querySelectorAll('.props__other a').length, 1);
});
