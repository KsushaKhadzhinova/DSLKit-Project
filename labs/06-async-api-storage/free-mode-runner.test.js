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

const open = (html) => {
  const window = new JSDOM(html, { url: 'http://localhost/' }).window;
  const storage = createStorage(createMemoryBackend());
  storage.set('settings', { 'diagram-engine': 'local' });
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
  const set = (lines) => $$('.code__line code').forEach((line, index) => (line.textContent = lines[index] ?? ''));
  const text = () =>
    $$('.code__line code')
      .map((line) => line.textContent)
      .join('\n');
  return { runner, $, $$, set, text };
};

test('free mode: kept in the text, rules fold into hints, syntax errors stay, the way back shows the count, RU and EN', async () => {
  for (const [html, free, strict, back] of [
    [ruHtml, 'Свободный режим', 'Строгая нотация', 'нарушений правил'],
    [enHtml, 'Free mode', 'Strict notation', 'rule violations'],
  ]) {
    const { $, $$, runner, set, text } = open(html);
    const button = $('.problems__free');
    assert.equal(button.textContent, strict);
    assert.equal(button.getAttribute('aria-pressed'), 'false');
    // The accessible name is the visible text: no aria-label may replace it; the explanation is the tooltip.
    assert.equal(button.hasAttribute('aria-label'), false);
    assert.equal(button.title, free === 'Free mode' ? 'Diagram mode' : 'Режим диаграммы');
    set(['diagram uml class "A"', 'class A', 'class A']);
    await runner.run();
    assert.ok($$('.problems__item .problems__icon--error').length > 0);
    button.click();
    await flush();
    assert.equal(button.textContent, free);
    assert.equal(button.getAttribute('aria-pressed'), 'true');
    assert.equal($('[data-mode]').dataset.mode, 'free');
    assert.ok(text().endsWith('// dslkit-mode: free'));
    assert.equal($$('.problems__item .problems__icon--error').length, 0);
    assert.equal($('.button--run').getAttribute('aria-disabled'), 'false');
    const soft = $('.problems__soft');
    assert.equal(soft.hidden, false);
    assert.ok($$('.problems__item--soft').every((item) => item.hidden));
    soft.click();
    assert.ok($$('.problems__item--soft').every((item) => !item.hidden));
    assert.equal(soft.getAttribute('aria-expanded'), 'true');
    soft.click();
    assert.ok($$('.problems__item--soft').every((item) => item.hidden));
    set(['diagram uml class "A"', 'class A', 'what is this ???', '// dslkit-mode: free']);
    await runner.run();
    assert.ok($$('.problems__item .problems__icon--error').length > 0);
    set(['diagram uml class "A"', 'class A', 'class A', '// dslkit-mode: free']);
    await runner.run();
    button.click();
    await flush();
    assert.equal(button.textContent, strict);
    assert.ok(!text().includes('dslkit-mode'));
    assert.ok($('.problems__mode-note').textContent.includes(back));
    assert.equal($('[data-mode]').dataset.mode, 'strict');
  }
});

test('a diagram with the free line opens in free mode; without hints the fold button stays hidden', async () => {
  const { $, runner, set } = open(ruHtml);
  set(['diagram flowchart "A"', '// dslkit-mode: free']);
  await runner.run();
  assert.equal($('.problems__free').getAttribute('aria-pressed'), 'true');
  assert.equal($('.problems__soft').hidden, true);
});
