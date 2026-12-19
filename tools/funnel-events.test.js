import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { initFunnelEvents } from '../site/js/components/funnel-events.js';
import { createMemoryBackend, createStorage } from '../site/js/utils/storage.js';

const setup = (html = '<main class="app-page--editor"></main>') => {
  const { window } = new JSDOM(html, { url: 'https://dslkit.app/app/editor.html' });
  const storage = createStorage(createMemoryBackend());
  storage.set('analytics-consent', 'granted');
  window.dataLayer = [];
  return { window, root: window.document, storage };
};
const state = (window, page, name, source) => page.dispatchEvent(new window.CustomEvent('dslkit:canvas-state', { detail: { state: name, source } }));

test('without the editor page nothing starts', () => {
  const { root, storage } = setup('<main></main>');
  assert.equal(initFunnelEvents({ root, storage }), null);
});

test('the four steps are reported once each, by name only', () => {
  const { window, root, storage } = setup();
  const page = root.querySelector('.app-page--editor');
  assert.ok(initFunnelEvents({ root, storage }));
  state(window, page, 'building', null);
  state(window, page, 'ready', 'a');
  state(window, page, 'ready', 'a');
  state(window, page, 'ready', 'ab');
  state(window, page, 'ready', 'abc');
  page.dispatchEvent(new window.CustomEvent('dslkit:autosaved'));
  page.dispatchEvent(new window.CustomEvent('dslkit:exported'));
  assert.deepEqual(
    window.dataLayer.map((entry) => entry.funnel_step),
    ['editor_ready', 'first_valid_edit', 'save_confirmed', 'export_done'],
  );
  assert.equal(JSON.stringify(window.dataLayer).includes('abc'), false);
});
