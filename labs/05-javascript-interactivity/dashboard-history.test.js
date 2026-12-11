import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initDashboard } from '../../site/js/components/dashboard.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

test('Back and Forward move between the sections of the project list', () => {
  const window = new JSDOM(readFileSync('site/app/dashboard.html', 'utf8'), { url: 'http://localhost/app/dashboard.html' }).window;
  const api = initDashboard({ root: window.document, storage: createStorage(createMemoryBackend()) });
  const open = (name) => window.document.querySelector(`[data-section="${name}"]`).click();
  const back = (hash) => {
    window.history.replaceState(null, '', `/app/dashboard.html${hash}`);
    window.dispatchEvent(new window.PopStateEvent('popstate'));
  };
  open('trash');
  assert.equal(window.location.hash, '#trash');
  assert.equal(api.section(), 'trash');
  open('trash');
  open('mine');
  assert.equal(window.location.hash, '');
  back('#trash');
  assert.equal(api.section(), 'trash');
  back('');
  assert.equal(api.section(), 'mine');
});
