import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { initAnalytics } from '../site/js/analytics.js';

const url = 'https://dslkit.app/';
const markup =
  '<section data-analytics-consent hidden><button data-analytics-allow>Allow</button><button data-analytics-deny>Decline</button><p data-analytics-status data-granted="on" data-denied="off"></p></section>';

function setup(options = {}, html = markup) {
  const { window } = new JSDOM(html, { url, ...options });
  return { window, root: window.document };
}

test('analytics stays off for previews, callback URLs and pages outside its scope', () => {
  for (const [options, html] of [
    [{ url: 'https://preview.example/' }, markup],
    [{ url: url + '?project=private' }, markup],
    [{ url: url + '#private' }, markup],
    [{ referrer: url + 'app/editor.html?project=private' }, markup],
    [{}, '<main>Editor</main>'],
  ]) {
    const { window, root } = setup(options, html);
    assert.equal(initAnalytics({ root }), false);
    assert.equal(window.dataLayer, undefined);
  }
});

test('analytics loads once after consent and is disabled on withdrawal', () => {
  const { window, root } = setup();
  const panel = root.querySelector('[data-analytics-consent]');
  const allow = root.querySelector('[data-analytics-allow]');
  const deny = root.querySelector('[data-analytics-deny]');
  assert.equal(initAnalytics({ root }), true);
  assert.equal(panel.hidden, false);
  assert.equal(root.scripts.length, 0);
  deny.click();
  assert.equal(root.scripts.length, 0);
  allow.click();
  allow.click();
  assert.equal(root.scripts.length, 1);
  assert.match(root.scripts[0].src, /GTM-P7JQZNJR$/);
  assert.equal(window.dataLayer[0][2].ad_storage, 'denied');
  assert.equal(window.dataLayer[1][2].analytics_storage, 'granted');
  root.cookie = '_ga=sample; Path=/; Secure';
  deny.click();
  assert.equal(root.cookie, '');
  assert.equal(window['ga-disable-G-P87EGT69VL'], true);
  assert.equal(deny.getAttribute('aria-pressed'), 'true');
  allow.click();
  assert.equal(window['ga-disable-G-P87EGT69VL'], false);
  assert.equal(root.scripts.length, 1);
});

test('a saved choice is applied on the English homepage', () => {
  for (const choice of ['granted', 'denied']) {
    const { window, root } = setup({ url: url + 'en/' });
    window.localStorage.setItem('dslkit.analytics-consent', JSON.stringify(choice));
    initAnalytics({ root });
    assert.equal(root.scripts.length, Number(choice === 'granted'));
  }
});

test('withdrawing consent after the tag loaded denies storage, clears every _ga cookie and blocks later pushes', () => {
  const { window, root } = setup();
  const allow = root.querySelector('[data-analytics-allow]');
  const deny = root.querySelector('[data-analytics-deny]');
  initAnalytics({ root });
  allow.click();
  root.cookie = '_ga=a; Path=/; Secure';
  root.cookie = '_ga_ABC123=b; Path=/; Secure';
  root.cookie = '_gid=c; Path=/; Secure';
  root.cookie = 'keep=d; Path=/; Secure';
  deny.click();
  const update = window.dataLayer.at(-1);
  assert.deepEqual([update[0], update[1], update[2].analytics_storage], ['consent', 'update', 'denied']);
  assert.equal(root.cookie, 'keep=d');
  const length = window.dataLayer.length;
  window.dataLayer.push({ event: 'page_view' });
  assert.equal(window.dataLayer.length, length);
  allow.click();
  window.dataLayer.push({ event: 'page_view' });
  assert.equal(window.dataLayer.length, length + 2);
  assert.equal(window.dataLayer.at(-2)[2].analytics_storage, 'granted');
});
