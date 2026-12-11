import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { readCode } from '../../site/js/components/code-lines.js';
import { initEditorActions } from '../../site/js/components/editor-actions.js';
import { initEditorProjects } from '../../site/js/components/editor-projects.js';
import { createDraftStore } from '../../site/js/storage/drafts.js';
import { createProjectStore, createTemplateStore } from '../../site/js/storage/projects.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const editorHtml = readFileSync('site/app/editor.html', 'utf8');
const SHARED = 'diagram graph "Shared"';
const hash = `#s=${Buffer.from(SHARED).toString('base64url')}`;
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

// The two parts of the editor in the order of the page.
const open = ({ storage, search = '', answer = null }) => {
  const { window } = new JSDOM(editorHtml, { url: `http://localhost/app/editor.html${search}${hash}` });
  const { document } = window;
  const asked = [];
  const went = [];
  const api = initEditorProjects({
    root: document,
    storage,
    seed: false,
    dialogs: { choose: async (message) => (asked.push(message), answer) },
    navigate: (url) => went.push(url),
    setTimer: () => 0,
    clearTimer: () => {},
  });
  initEditorActions({ root: document, storage });
  return { api, asked, went, window, code: () => readCode(document.querySelector('.code__lines')) };
};
const withDraft = (source = 'diagram graph "Mine"') => {
  const storage = createStorage(createMemoryBackend());
  createDraftStore({ storage }).set('new', source, 0);
  return storage;
};
const draftOf = (storage) => createDraftStore({ storage }).get('new')?.source;

test('a share link asks before it replaces an unsaved draft', async () => {
  for (const [answer, shown, kept] of [
    ['keep', 'diagram graph "Mine"', 'diagram graph "Mine"'],
    ['open', SHARED, undefined],
    [null, null, 'diagram graph "Mine"'],
  ]) {
    const storage = withDraft();
    const page = open({ storage, answer });
    assert.notEqual(page.code(), SHARED, 'nothing is replaced before the answer');
    assert.equal(page.window.location.hash, '');
    await page.api.pending;
    await tick();
    assert.equal(page.asked.length, 1);
    if (shown !== null) assert.equal(page.code(), shown);
    else assert.notEqual(page.code(), SHARED);
    assert.equal(draftOf(storage), kept);
  }
});

test('a share link opens at once when there is nothing to lose', () => {
  for (const storage of [createStorage(createMemoryBackend()), withDraft(SHARED)]) {
    const page = open({ storage });
    assert.equal(page.code(), SHARED);
    assert.equal(page.asked.length, 0);
  }
});

test('a share link on a saved project or a template opens as a new diagram and leaves them alone', () => {
  const storage = createStorage(createMemoryBackend());
  const project = createProjectStore({ storage, owner: null }).save({ title: 'P', notation: 'graph', source: 'diagram graph "P"' });
  const template = createTemplateStore({ storage, owner: null }).save({ title: 'T', notation: 'graph', source: 'diagram graph "T"' });
  for (const [search, source] of [
    [`?p=${project.id}`, project.source],
    [`?tpl=${template.id}`, template.source],
  ]) {
    const page = open({ storage, search });
    assert.equal(page.code(), source);
    assert.deepEqual(page.went, [`/app/editor.html${hash}`]);
    assert.equal(page.window.location.hash, '');
  }
});
