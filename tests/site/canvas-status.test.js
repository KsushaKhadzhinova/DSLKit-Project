import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initDiagramRunner } from '../../site/js/components/diagram-runner.js';
import { showCode } from '../../site/js/components/code-lines.js';
import { initCodeInput } from '../../site/js/components/code-input.js';
import { TEMPLATES } from '../../site/js/notations/index.js';
import { initExport } from '../../site/js/components/export-menu.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const pages = { ru: readFileSync('site/app/editor.html', 'utf8'), en: readFileSync('site/en/app/editor.html', 'utf8') };
const BAD = 'box ??? broken (((';

// The runner and the export menu on one editor page, as the real page has them.
const setup = ({ template = 'idef0', lang = 'ru', storage = createStorage(createMemoryBackend()), api } = {}) => {
  const window = new JSDOM(pages[lang], { url: 'http://localhost/' }).window;
  const { document } = window;
  const saved = [];
  const runner = initDiagramRunner({ root: document, storage, api, logger: { error() {} }, autoRun: false, isOnline: () => true });
  const menu = initExport({ root: document, save: (blob, name) => saved.push({ blob, name }) });
  showCode(document, document.querySelector('.code__lines'), TEMPLATES[template]);
  const $ = (selector) => document.querySelector(selector);
  const lines = () => [...document.querySelectorAll('.code__line code')];
  const read = (blob) =>
    new Promise((resolve) => {
      const reader = new window.FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsText(blob);
    });
  return { window, document, runner, menu, saved, $, lines, read };
};

const GOOD_STATUS = 'Диаграмма готова.';
const ERRORS_LABEL = 'Есть ошибки, показана последняя успешная диаграмма';

test('a clean run is Ready: label at the canvas, in the status bar and in the accessible name', async () => {
  const { runner, $ } = setup();
  await runner.run();
  assert.equal($('.canvas__status').textContent, GOOD_STATUS);
  assert.equal($('.canvas').dataset.state, 'ready');
  assert.equal($('.canvas__state').textContent, 'Готово');
  assert.equal($('.editor-status__canvas').textContent, 'Готово');
  // The accessible description of the canvas is the state, the name of the drawing and the exported file stay clean.
  assert.equal($('.canvas').getAttribute('aria-describedby'), $('.canvas__state').id);
  assert.doesNotMatch($('.canvas__remote svg').getAttribute('aria-label'), /ошибки/);
});

test('a run with errors does not say the diagram is ready and keeps the last good drawing', async () => {
  const { runner, $, lines } = setup();
  await runner.run();
  const before = $('.canvas__remote').innerHTML;
  lines()[2].textContent = BAD;
  assert.equal(await runner.run(), false);
  assert.notEqual($('.canvas__status').textContent, GOOD_STATUS);
  assert.equal($('.canvas__status').textContent, `${ERRORS_LABEL}.`);
  assert.equal($('.canvas__status').dataset.state, 'note', 'the note stays visible');
  assert.equal($('.canvas').dataset.state, 'errors');
  assert.equal($('.canvas__state').textContent, ERRORS_LABEL);
  assert.equal($('.editor-status__canvas').textContent, ERRORS_LABEL);
  assert.equal($('.canvas__remote').innerHTML, before, 'the drawing of the last good code is still there');
  assert.equal($('#' + $('.canvas').getAttribute('aria-describedby')).textContent, ERRORS_LABEL);
  // Fixing the code returns to Ready.
  lines()[2].textContent = ' input: Order';
  await runner.run();
  assert.equal($('.canvas').dataset.state, 'ready');
  assert.equal($('.canvas__status').textContent, GOOD_STATUS);
  assert.equal($('.canvas__state').textContent, 'Готово');
});

test('errors in the very first run have no good drawing to fall back to, and the label says so', async () => {
  const { runner, $, lines } = setup();
  lines()[2].textContent = BAD;
  await runner.run();
  assert.equal($('.canvas').dataset.state, 'errors-first');
  assert.equal($('.canvas__state').textContent, 'Есть ошибки, диаграмма может быть неполной');
  assert.equal($('.canvas__status').textContent, 'Есть ошибки, диаграмма может быть неполной.');
  assert.ok($('.canvas__remote svg'), 'the drawing that could be read is shown');
});

test('the English page says the same in English', async () => {
  const { runner, $, lines } = setup({ lang: 'en' });
  await runner.run();
  assert.equal($('.canvas__state').textContent, 'Ready');
  assert.equal($('.canvas__status').textContent, 'The diagram is ready.');
  lines()[2].textContent = BAD;
  await runner.run();
  assert.equal($('.canvas__state').textContent, 'Has errors, the last successful diagram is shown');
  assert.equal($('.editor-status__canvas').textContent, 'Has errors, the last successful diagram is shown');
  assert.equal($('.canvas__status').textContent, 'Has errors, the last successful diagram is shown.');
});

test('while Kroki draws the state is Building, an empty editor has no state', async () => {
  const storage = createStorage(createMemoryBackend());
  storage.set('settings', { 'diagram-engine': 'graphviz' });
  let release;
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="5" height="5"/></svg>';
  const api = { renderDiagram: () => new Promise((resolve) => (release = () => resolve(svg))), checkHealth: async () => ({}) };
  const { runner, $, document } = setup({ storage, api });
  const pending = runner.run();
  assert.equal($('.canvas').dataset.state, 'building');
  assert.equal($('.canvas__state').textContent, 'Строится');
  assert.equal($('.editor-status__canvas').textContent, 'Строится');
  release();
  await pending;
  assert.equal($('.canvas').dataset.state, 'ready');
  document.querySelectorAll('.code__line code').forEach((line) => (line.textContent = ''));
  await runner.run();
  assert.equal($('.canvas').dataset.state, 'empty');
  assert.equal($('.canvas__state').textContent, '');
});

test('export with errors: every format uses the last good diagram and the menu says so', async () => {
  const { runner, menu, saved, $, lines, read } = setup({ template: 'dfd' });
  await runner.run();
  const goodSvg = await (async () => {
    await menu.exportAs('svg');
    return read(saved.at(-1).blob);
  })();
  assert.match(goodSvg, /Validate/);
  assert.match($('[data-export-note]').textContent, /не хранят тип нотации/);
  lines()[3].textContent = 'process 1 "Changed title"';
  lines()[2].textContent = BAD;
  await runner.run();
  assert.match($('[data-export-note]').textContent, /Есть ошибки в коде: будет выгружена последняя успешная схема/);
  // The label is on the buttons before the click, for the picture formats and the text formats alike.
  for (const format of ['svg', 'png', 'puml']) assert.match($(`[data-export="${format}"]`).title, /последняя успешная схема/);
  assert.equal($('[data-export="svg"]').dataset.lastGood, 'true');
  // SVG: the same file as before the mistake, not the broken one.
  assert.equal(await menu.exportAs('svg'), true);
  assert.equal(await read(saved.at(-1).blob), goodSvg);
  assert.doesNotMatch(await read(saved.at(-1).blob), /Changed title/);
  // Text formats are not switched off, they carry the last good code.
  const puml = $('[data-export="puml"]');
  assert.equal(puml.getAttribute('aria-disabled'), 'false');
  assert.equal(await menu.exportAs('puml'), true);
  const text = await read(saved.at(-1).blob);
  assert.match(text, /Validate/);
  assert.doesNotMatch(text, /Changed title|broken/);
  // HTML and the archive hold the good code as their source.
  assert.equal(await menu.exportAs('html'), true);
  const html = await read(saved.at(-1).blob);
  assert.match(html, /Validate/);
  assert.doesNotMatch(html, /broken/);
  // After the fix the label is gone.
  lines()[3].textContent = 'process 1 "Validate order"';
  lines()[2].textContent = 'entity Bank "Payment bank"';
  await runner.run();
  assert.equal($('[data-export-note]').textContent.includes('Есть ошибки'), false);
  assert.equal($('[data-export="svg"]').title, '');
  assert.equal($('[data-export="svg"]').dataset.lastGood, undefined);
});

test('export with errors but without any good diagram still refuses text and names the reason', async () => {
  const { runner, menu, saved, $, lines } = setup();
  lines()[2].textContent = BAD;
  await runner.run();
  assert.equal($('[data-export="puml"]').getAttribute('aria-disabled'), 'true');
  assert.equal(await menu.exportAs('puml'), false);
  assert.equal(saved.length, 0);
});

test('the English export menu names the last good diagram in English', async () => {
  const { runner, $, lines } = setup({ lang: 'en' });
  await runner.run();
  lines()[2].textContent = BAD;
  await runner.run();
  assert.match($('[data-export-note]').textContent, /The code has errors: the last successful diagram will be exported/);
});

test('the drawing of an earlier run is marked, and the mark goes when the code is fixed without a manual run (T014)', async () => {
  const { runner, window, document, $, lines } = setup({ lang: 'en' });
  const timers = [];
  initCodeInput({ root: document, setTimer: (fn) => timers.push(fn), clearTimer: () => {} });
  await runner.run();
  assert.equal($('.canvas__remote').dataset.stale, undefined);
  const input = $('.code__input');
  const type = (text) => {
    input.value = text;
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  };
  const good = lines()
    .map((line) => line.textContent)
    .join('\n');
  const broken = good.split('\n');
  broken[2] = BAD;
  type(broken.join('\n'));
  timers.pop()();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal($('.canvas').dataset.state, 'errors');
  assert.equal($('.canvas__remote').dataset.stale, 'The canvas shows an earlier version: the code has errors');
  type(good);
  timers.pop()();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal($('.canvas').dataset.state, 'ready', 'the scheme returns without pressing Run');
  assert.equal($('.canvas__remote').dataset.stale, undefined);
});
