import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { initAnalytics as init } from '../site/js/analytics.js';
import { ANALYTICS_CONFIG } from '../site/js/analytics-config.js';

const config = { ga4Id: 'G-TEST000000', gtmId: 'GTM-TEST000' };
const initAnalytics = (options) => init({ config, ...options });

const url = 'https://dslkit.app/';
const markup = '<main>Home</main><button data-analytics-open>Change</button>';
const buttons = (root) => {
  const [allow, deny] = root.querySelectorAll('[data-analytics-consent] button');
  return { allow, deny };
};

function setup(options = {}, html = markup) {
  const { window } = new JSDOM(html, { url, ...options });
  return { window, root: window.document };
}

test('analytics stays off for previews, callback URLs and pages outside its scope', () => {
  for (const [options, html] of [
    [{ url: 'https://preview.example/' }, markup],
    [{ url: url + 'app/dashboard.html' }, markup],
  ]) {
    const { window, root } = setup(options, html);
    assert.equal(initAnalytics({ root }), false);
    assert.equal(window.dataLayer, undefined);
  }
});

test('with a query, a fragment or such a referrer the choice can be made, but the tag does not load', () => {
  for (const options of [{ url: url + '?project=private' }, { url: url + '#private' }, { referrer: url + 'app/editor.html?project=private' }]) {
    const { window, root } = setup(options);
    window.localStorage.setItem('dslkit.analytics-consent', JSON.stringify('granted'));
    root.cookie = '_ga=old; Path=/; Secure';
    assert.equal(initAnalytics({ root }), true);
    root.querySelector('[data-analytics-open]').click();
    assert.equal(root.querySelector('[data-analytics-consent]').hidden, false);
    buttons(root).deny.click();
    assert.equal(root.cookie, '');
    assert.equal(window.localStorage.getItem('dslkit.analytics-consent'), JSON.stringify('denied'));
    buttons(root).allow.click();
    assert.equal(window.localStorage.getItem('dslkit.analytics-consent'), JSON.stringify('granted'));
    assert.equal(root.scripts.length, 0);
    assert.equal(window.dataLayer, undefined);
  }
});

test('a campaign link with only utm parameters loads the tag after consent, any other parameter still blocks it', () => {
  const load = (search) => {
    const { window, root } = setup({ url: url + search });
    window.localStorage.setItem('dslkit.analytics-consent', JSON.stringify('granted'));
    initAnalytics({ root });
    return root.scripts.length;
  };
  assert.equal(load('?utm_source=ads&utm_medium=cpc&utm_campaign=start'), 1);
  assert.equal(load('?utm_source=ads&project=private'), 0);
});

test('analytics loads once after consent and is disabled on withdrawal', () => {
  const { window, root } = setup();
  assert.equal(initAnalytics({ root }), true);
  const panel = root.querySelector('[data-analytics-consent]');
  const { allow, deny } = buttons(root);
  assert.equal(panel.hidden, false);
  assert.equal(root.scripts.length, 0);
  deny.click();
  assert.equal(root.scripts.length, 0);
  allow.click();
  allow.click();
  assert.equal(root.scripts.length, 1);
  assert.match(root.scripts[0].src, /GTM-TEST000$/);
  assert.equal(window.dataLayer[0][2].ad_storage, 'denied');
  assert.equal(window.dataLayer[1][2].analytics_storage, 'granted');
  assert.deepEqual(window.dataLayer[2], ['set', { allow_google_signals: false, allow_ad_personalization_signals: false, cookie_expires: 5184000 }]);
  root.cookie = '_ga=sample; Path=/; Secure';
  deny.click();
  assert.equal(root.cookie, '');
  assert.equal(window['ga-disable-G-TEST000000'], true);
  assert.equal(deny.getAttribute('aria-pressed'), 'true');
  allow.click();
  assert.equal(window['ga-disable-G-TEST000000'], false);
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
  initAnalytics({ root });
  const { allow, deny } = buttons(root);
  allow.click();
  root.cookie = '_ga=a; Path=/; Secure';
  root.cookie = '_ga_ABC123=b; Path=/; Secure';
  root.cookie = '_gid=c; Path=/; Secure';
  root.cookie = 'keep=d; Path=/; Secure';
  deny.click();
  const update = window.dataLayer.at(-2);
  assert.deepEqual([update[0], update[1], update[2].analytics_storage], ['consent', 'update', 'denied']);
  assert.equal(root.cookie, 'keep=d');
  const length = window.dataLayer.length;
  window.dataLayer.push({ event: 'page_view' });
  assert.equal(window.dataLayer.length, length);
  allow.click();
  window.dataLayer.push({ event: 'page_view' });
  assert.equal(window.dataLayer.length, length + 3);
  assert.equal(window.dataLayer.at(-3)[2].analytics_storage, 'granted');
});

test('the notice is a non-blocking dialog with two lines, a link to the privacy page and both languages', () => {
  const { root } = setup();
  initAnalytics({ root });
  const panel = root.querySelector('[data-analytics-consent]');
  assert.equal(panel.getAttribute('role'), 'dialog');
  assert.equal(panel.getAttribute('aria-modal'), 'false');
  assert.equal(panel.hidden, false);
  assert.equal(panel.querySelectorAll('p').length, 2);
  assert.match(panel.textContent, /Аналитика/);
  assert.match(panel.textContent, /Необходимое хранилище/);
  assert.equal(panel.querySelector('a').getAttribute('href'), '/privacy.html');
  const { window } = new JSDOM('<html lang="en"><body><main>x</main></body></html>', { url: url + 'en/' });
  initAnalytics({ root: window.document });
  const note = window.document.querySelector('[data-analytics-consent]');
  assert.match(note.textContent, /Necessary storage/);
  assert.equal(note.querySelector('a').getAttribute('href'), '/en/privacy.html');
});

test('the notice is shown until the visitor chooses, the choice hides it and is remembered, Escape and the opener work', () => {
  const first = setup();
  initAnalytics({ root: first.root });
  const panel = first.root.querySelector('[data-analytics-consent]');
  assert.equal(panel.hidden, false);
  panel.dispatchEvent(new first.window.KeyboardEvent('keydown', { key: 'x', bubbles: true }));
  assert.equal(panel.hidden, false);
  panel.dispatchEvent(new first.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(panel.hidden, true);
  assert.equal(first.window.localStorage.getItem('dslkit.analytics-consent'), null, 'Escape is not a choice');
  first.root.querySelector('[data-analytics-open]').click();
  assert.equal(panel.hidden, false);
  assert.equal(first.root.activeElement, buttons(first.root).allow);
  buttons(first.root).deny.click();
  assert.equal(panel.hidden, true);
  assert.equal(first.window.localStorage.getItem('dslkit.analytics-consent'), JSON.stringify('denied'));
  for (const choice of ['granted', 'denied']) {
    const next = setup();
    next.window.localStorage.setItem('dslkit.analytics-consent', JSON.stringify(choice));
    initAnalytics({ root: next.root });
    assert.equal(next.root.querySelector('[data-analytics-consent]').hidden, true, `a saved ${choice} choice keeps the notice away`);
  }
});

test('the editor page shows the funnel note, loads the tag only after consent, other app pages stay off', () => {
  for (const path of ['app/editor.html', 'en/app/editor.html']) {
    const { window, root } = setup({ url: url + path });
    assert.equal(initAnalytics({ root }), true);
    assert.equal(root.scripts.length, 0);
    assert.match(root.querySelector('[data-analytics-consent]').textContent, /(Текст диаграмм|Diagram text)/);
    buttons(root).allow.click();
    assert.equal(root.scripts.length, 1);
    assert.ok(window.dataLayer.length > 0);
  }
  assert.doesNotMatch(
    (() => {
      const { root } = setup();
      initAnalytics({ root });
      return root.querySelector('[data-analytics-consent]').textContent;
    })(),
    /Diagram text|Текст диаграмм/,
  );
});

test('withdrawing consent in another tab disables analytics here through the storage event', () => {
  const { window, root } = setup();
  window.localStorage.setItem('dslkit.analytics-consent', JSON.stringify('granted'));
  initAnalytics({ root });
  assert.equal(root.scripts.length, 1);
  window.localStorage.setItem('dslkit.analytics-consent', JSON.stringify('denied'));
  window.dispatchEvent(new window.StorageEvent('storage', { key: 'dslkit.analytics-consent', newValue: JSON.stringify('denied') }));
  assert.equal(window['ga-disable-G-TEST000000'], true);
  assert.equal(buttons(root).deny.getAttribute('aria-pressed'), 'true');

  window.dataLayer.push({ x: 1 });
  const pushed = window.dataLayer.length;
  window.dataLayer.push({ y: 1 });
  assert.equal(window.dataLayer.length, pushed);
  window.dispatchEvent(new window.StorageEvent('storage', { key: 'other', newValue: 'x' }));
  window.localStorage.setItem('dslkit.analytics-consent', JSON.stringify('granted'));
  window.dispatchEvent(new window.StorageEvent('storage', { key: null }));
  assert.equal(window['ga-disable-G-TEST000000'], false);
});

test('the shipped config is empty and, while it is empty, nothing loads even after consent', () => {
  assert.deepEqual({ ...ANALYTICS_CONFIG }, { ga4Id: '', gtmId: '' });
  const { window, root } = setup();
  window.localStorage.setItem('dslkit.analytics-consent', JSON.stringify('granted'));
  assert.equal(init({ root }), true);
  buttons(root).allow.click();
  assert.equal(root.scripts.length, 0);
  assert.equal(window.dataLayer, undefined);
});

test('consent_update is sent once per change and holds only the state', () => {
  const { window, root } = setup();
  initAnalytics({ root });
  const { allow, deny } = buttons(root);
  allow.click();
  allow.click();
  deny.click();
  const events = window.dataLayer.filter((entry) => entry.event === 'consent_update');
  assert.deepEqual(events, [
    { event: 'consent_update', analytics_consent: 'granted' },
    { event: 'consent_update', analytics_consent: 'denied' },
  ]);
  assert.equal(root.querySelector('[data-analytics-consent] button:nth-of-type(2)').textContent, 'Только необходимые');
});
