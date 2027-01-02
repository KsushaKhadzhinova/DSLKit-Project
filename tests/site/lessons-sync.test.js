import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { createFakeServer } from '../../labs/05-javascript-interactivity/fake-server.js';
import { initLessons } from '../../site/js/components/lessons.js';
import { LESSONS, mergeProgress, readProgress, writeProgress } from '../../site/js/lessons/engine.js';
import { createServerApi } from '../../site/js/storage/server-api.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const [lesson] = LESSONS;
const ids = lesson.steps.map((step) => step.id);
const page = readFileSync('site/app/lessons.html', 'utf8');
const memory = () => createStorage(createMemoryBackend());

const signedIn = async (server) => {
  const storage = memory();
  const api = createServerApi({ storage, fetchImpl: server.fetchImpl });
  assert.equal((await api.register({ email: 'ann@example.test', displayName: 'Ann' })).ok, true);
  return { storage, api };
};
const open = (storage, api) => {
  const { document } = new JSDOM(page, { url: 'http://localhost/app/lessons.html' }).window;
  return { document, view: initLessons({ root: document, storage, api }) };
};

test('mergeProgress joins two maps in the order of the lesson and drops unknown lessons and steps', () => {
  assert.deepEqual(mergeProgress({}, {}), {});
  assert.deepEqual(mergeProgress({ [lesson.id]: [ids[2], ids[0]] }, { [lesson.id]: [ids[1], 'nope'], other: ['x'] }), { [lesson.id]: ids.slice(0, 3) });
  const storage = memory();
  writeProgress(storage, { [lesson.id]: [ids[0]] });
  assert.deepEqual(readProgress(storage), { [lesson.id]: [ids[0]] });
});

test('a guest keeps the progress locally and never calls the server', async () => {
  const server = createFakeServer();
  const storage = memory();
  const { view, document } = open(storage, createServerApi({ storage, fetchImpl: server.fetchImpl }));
  await view.synced;
  assert.deepEqual(server.state.calls, []);
  assert.equal(document.querySelector('.lessons__badge'), null);
});

test('a signed-in account merges local and server progress both ways and shows the done badge', async () => {
  const server = createFakeServer();
  const { storage, api } = await signedIn(server);
  writeProgress(storage, { [lesson.id]: [ids[0]] });
  assert.equal((await api.saveLessonProgress({ [lesson.id]: [ids[1]] })).ok, true);
  const first = open(storage, api);
  await first.view.synced;
  assert.deepEqual(readProgress(storage), { [lesson.id]: [ids[0], ids[1]] });
  assert.deepEqual((await api.lessonProgress()).progress[lesson.id].sort(), [ids[0], ids[1]].sort());
  assert.match(first.document.querySelector('.lessons__list').textContent, /2 из 4/);
  // The rest done on the server (another device): the page shows the badge once it has pulled.
  await api.saveLessonProgress({ [lesson.id]: ids });
  const second = open(storage, api);
  await second.view.synced;
  assert.match(second.document.querySelector('.lessons__badge').textContent, /✓ Пройден/);
  // Everything already equal: no extra save.
  const before = server.state.calls.length;
  await open(storage, api).view.synced;
  assert.equal(server.state.calls.length - before, 1);
});

test('a failing server leaves the local progress alone', async () => {
  const server = createFakeServer();
  const { storage, api } = await signedIn(server);
  writeProgress(storage, { [lesson.id]: [ids[0]] });
  server.state.down = true;
  const { view } = open(storage, api);
  await view.synced;
  assert.deepEqual(readProgress(storage), { [lesson.id]: [ids[0]] });
  assert.equal((await api.saveLessonProgress({})).ok, false);
  assert.equal((await api.lessonProgress()).ok, false);
});

test('a step done while signed in is pushed to the account', async () => {
  const server = createFakeServer();
  const { storage, api } = await signedIn(server);
  const { view, document } = open(storage, api);
  await view.synced;
  view.showLesson(lesson);
  const context = [
    'diagram idef0 "Orders"',
    'box A-0 "Handle orders" {',
    ' input: Request',
    ' control: Policy',
    ' output: Order',
    ' mechanism: Clerk',
    '}',
  ].join(String.fromCharCode(10));
  document.querySelector('#lessons-code').value = context;
  const check = [...document.querySelectorAll('button')].find((node) => node.textContent === 'Проверить');
  check.dispatchEvent(new document.defaultView.MouseEvent('click', { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.deepEqual((await api.lessonProgress()).progress, { [lesson.id]: [ids[0]] });
});

test('progress pulled while a lesson is open does not replace the open lesson', async () => {
  const server = createFakeServer();
  const { storage, api } = await signedIn(server);
  await api.saveLessonProgress({ [lesson.id]: [ids[0]] });
  const { view, document } = open(storage, api);
  view.showLesson(lesson);
  await view.synced;
  assert.equal(document.querySelector('.lessons__view').hidden, false);
  assert.deepEqual(readProgress(storage), { [lesson.id]: [ids[0]] });
});

test('progress made as a guest is sent to the account on the first visit after signing in', async () => {
  const server = createFakeServer();
  const { storage, api } = await signedIn(server);
  writeProgress(storage, { [lesson.id]: [ids[0]] });
  await open(storage, api).view.synced;
  assert.deepEqual((await api.lessonProgress()).progress, { [lesson.id]: [ids[0]] });
});

test('the default API uses the fetch of the page', async () => {
  const server = createFakeServer();
  const { window } = new JSDOM(page, { url: 'http://localhost/app/lessons.html' });
  window.fetch = server.fetchImpl;
  await initLessons({ root: window.document, storage: memory() }).synced;
  assert.deepEqual(server.state.calls, []);
});
