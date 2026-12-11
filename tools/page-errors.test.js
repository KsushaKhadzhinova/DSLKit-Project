import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { watchPageErrors } from '../site/js/utils/page-errors.js';

test('an uncaught error and a rejected promise are logged, and the visitor is told once', () => {
  const { window } = new JSDOM('<html lang="en"><body></body></html>');
  const logged = [];
  const toasts = [];
  window.document.addEventListener('dslkit:toast', (event) => toasts.push(event.detail));
  watchPageErrors(window.document, { logger: { error: (...args) => logged.push(args) } });
  const emit = (type, props) => window.dispatchEvent(Object.assign(new window.Event(type), props));

  emit('error', {});
  emit('unhandledrejection', { reason: { name: 'AbortError' } });
  assert.equal(logged.length, 0);
  window.dispatchEvent(new window.ErrorEvent('error', { error: new Error('broken') }));
  emit('unhandledrejection', { reason: undefined });
  assert.equal(logged.length, 2);
  assert.deepEqual(toasts, [{ text: 'Something went wrong. Reload the page if the action did not work.', kind: 'error' }]);
  window.close();
});

test('the console is the default log', (t) => {
  const { window } = new JSDOM('<html lang="ru"><body></body></html>');
  const spy = t.mock.method(console, 'error', () => {});
  watchPageErrors(window.document);
  window.dispatchEvent(Object.assign(new window.Event('unhandledrejection'), { reason: new Error('x') }));
  assert.equal(spy.mock.callCount(), 1);
  window.close();
});
