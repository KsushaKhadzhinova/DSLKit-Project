import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { initDiagramRunner } from '../../site/js/components/diagram-runner.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const ruHtml = readFileSync('site/app/editor.html', 'utf8');
const enHtml = readFileSync('site/en/app/editor.html', 'utf8');
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="5" height="5"/></svg>';
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const open = (html, saved) => {
  const window = new JSDOM(html, { url: 'http://localhost/' }).window;
  const storage = createStorage(createMemoryBackend());
  storage.set('settings', { 'diagram-engine': 'local' });
  if (saved !== undefined) storage.set('dslkit.strictness', saved);
  const runner = initDiagramRunner({
    root: window.document,
    storage,
    api: { renderDiagram: async () => SVG, checkHealth: async () => ({}) },
    logger: { error() {} },
    autoRun: false,
    isOnline: () => true,
  });
  const $ = (selector) => window.document.querySelector(selector);
  const $$ = (selector) => [...window.document.querySelectorAll(selector)];
  return { window, runner, storage, $, $$ };
};

test('the strictness selector is a named native control, announces its mode and applies it, RU and EN', async () => {
  for (const [html, label, mode] of [
    [ruHtml, 'Строгость проверки', 'Мягко'],
    [enHtml, 'Check strictness', 'Relaxed'],
  ]) {
    const { $, $$, runner, window, storage } = open(html);
    const select = $('.problems__strictness');
    assert.equal(select.getAttribute('aria-label'), label);
    assert.equal(select.tagName, 'SELECT');
    assert.equal(select.value, 'strict');
    assert.equal($('.problems__strictness-note').getAttribute('role'), 'status');
    $$('.code__line code').forEach((line, index) => (line.textContent = index === 0 ? 'diagram bpmn' : index === 1 ? 'task a "A"' : ''));
    await runner.run();
    assert.ok($$('.problems__item .problems__icon--error').length > 0);
    assert.equal($('.button--run').getAttribute('aria-disabled'), 'true');
    select.value = 'relaxed';
    select.dispatchEvent(new window.Event('change'));
    await flush();
    assert.ok($('.problems__strictness-note').textContent.startsWith(`${label}: `));
    assert.ok($('.problems__strictness-note').textContent.includes(mode));
    assert.equal($$('.problems__item .problems__icon--error').length, 0);
    assert.equal($('.button--run').getAttribute('aria-disabled'), 'false');
    assert.equal(storage.get('dslkit.strictness', null), 'relaxed');
  }
});

test('a saved strictness is applied on load and an unknown saved value falls back to strict', () => {
  assert.equal(open(ruHtml).$('.problems__strictness').value, 'strict');
  assert.equal(open(ruHtml, 'relaxed').$('.problems__strictness').value, 'relaxed');
  assert.equal(open(enHtml, 'nonsense').$('.problems__strictness').value, 'strict');
});
