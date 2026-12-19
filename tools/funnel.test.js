import assert from 'node:assert/strict';
import test from 'node:test';
import { createFunnel, FUNNEL_STEPS } from '../site/js/utils/funnel.js';
import { createMemoryBackend, createStorage } from '../site/js/utils/storage.js';

const make = (consent, dataLayer) => {
  const storage = createStorage(createMemoryBackend());
  if (consent) storage.set('analytics-consent', consent);
  const win = dataLayer ? { dataLayer } : {};
  return { track: createFunnel({ win, storage }), win };
};

test('a step is sent once, with the name only, after consent and with a loaded tag', () => {
  const { track, win } = make('granted', []);
  assert.equal(track('editor_ready'), true);
  assert.equal(track('editor_ready'), false);
  assert.deepEqual(win.dataLayer, [{ event: 'dslkit_funnel', funnel_step: 'editor_ready' }]);
  assert.equal(FUNNEL_STEPS.length, 4);
});

test('nothing is sent without consent, without the tag or for an unknown step', () => {
  assert.equal(make('denied', []).track('editor_ready'), false);
  assert.equal(make(null, []).track('editor_ready'), false);
  assert.equal(make('granted').track('editor_ready'), false);
  assert.equal(make('granted', []).track('typed text'), false);
});
