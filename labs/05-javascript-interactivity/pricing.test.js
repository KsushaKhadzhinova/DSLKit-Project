import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { CURRENCY_KEY, TAX_RATES, checkout, convert, formatPrice, initPricing } from '../../site/js/components/pricing.js';
import { boot } from '../../site/js/script.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

const load = (page) => new JSDOM(readFileSync(`site/${page}`, 'utf8'), { url: 'http://localhost/' }).window.document;
const plain = (text) => text.replace(/\s+/g, ' ').trim();
const texts = (root, selector) => [...root.querySelectorAll(selector)].map((element) => plain(element.textContent));
const sums = (root) => texts(root, '[data-sum]');
const press = (root, code) => root.querySelector(`[data-currency="${code}"]`).click();
const pressed = (root) => root.querySelector('[data-currency][aria-pressed="true"]').getAttribute('data-currency');
const choose = (root, id, value) => {
  const select = root.querySelector(id);
  select.value = value;
  select.dispatchEvent(new root.defaultView.Event('change'));
};

test('prices are converted from US dollars with the National Bank rates', () => {
  assert.equal(convert(40, 'usd'), 40);
  assert.equal(convert(40, 'byn').toFixed(2), '119.77');
  assert.equal(convert(40, 'eur').toFixed(2), '36.39');
  assert.equal(plain(formatPrice(8, 'usd', 'ru')), '8 USD');
  assert.equal(plain(formatPrice(8, 'byn', 'en')), 'BYN 23.95');
  assert.equal(plain(formatPrice(15, 'eur', 'ru')), '13,65 EUR');
  assert.equal(plain(formatPrice(0, 'eur', 'en')), 'EUR 0');
});

test('the tax follows the country of the buyer and an unlisted country gets no figure', () => {
  assert.deepEqual(TAX_RATES, { BY: 20, RU: 22, DE: 19, LT: 21, LV: 21, PL: 23 });
  assert.deepEqual(checkout(40, 'usd', 'BY'), { price: 40, rate: 20, tax: 8, total: 48 });
  assert.deepEqual(checkout(8, 'byn', 'RU'), { price: 23.95, rate: 22, tax: 5.27, total: 29.22 });
  assert.deepEqual(checkout(15, 'eur', 'DE'), { price: 13.65, rate: 19, tax: 2.59, total: 16.24 });
  for (const country of ['', 'other', 'toString']) assert.deepEqual(checkout(40, 'usd', country), { price: 40, rate: null, tax: null, total: null }, country);
});

test('both pages carry the written prices and offer every country that has a rate', () => {
  for (const [page, lang] of [
    ['pricing.html', 'ru'],
    ['en/pricing.html', 'en'],
  ]) {
    const root = load(page);
    assert.deepEqual(
      texts(root, '[data-price]'),
      [0, 5, 36, 5, 12, 2.5].map((usd) => plain(formatPrice(usd, 'usd', lang))),
      page,
    );
    const offered = [...root.querySelectorAll('#checkout-country option')].map((option) => option.value);
    assert.deepEqual(offered, ['', ...Object.keys(TAX_RATES), 'other'], page);
    assert.equal(root.querySelector('#checkout').hidden, true, page);
    assert.equal(root.querySelector('#checkout button').getAttribute('aria-disabled'), 'true', page);
  }
});

test('the buttons change every price, announce the prices and remember the choice', () => {
  assert.ok(boot(load('pricing.html')).includes('initPricing'));
  const storage = createStorage(createMemoryBackend());
  const page = load('pricing.html');
  initPricing({ root: page, storage });
  assert.equal(page.querySelectorAll('[data-needs-script][hidden]').length, 0);
  press(page, 'byn');
  assert.equal(storage.get(CURRENCY_KEY), 'byn');
  assert.equal(pressed(page), 'byn');
  assert.equal(texts(page, '[data-price]')[2], '107,79 BYN');
  assert.match(
    plain(page.querySelector('[data-price-status]').textContent),
    /^Цены пересчитаны\. Free: 0 BYN; Pro \(за пользователя в месяц\): 14,97 BYN; Pro \(за пользователя в год при оплате за год\): 107,79 BYN;/,
  );

  const again = load('en/pricing.html');
  initPricing({ root: again, storage });
  assert.equal(pressed(again), 'byn');
  assert.equal(texts(again, '[data-price]')[3], 'BYN 14.97');
});

test('the checkout summary shows the price, the tax and the total for the chosen plan, country and currency', () => {
  const page = load('en/pricing.html');
  initPricing({ root: page, storage: createStorage(createMemoryBackend()) });
  assert.deepEqual(sums(page), ['USD 36', '—', '—']);
  choose(page, '#checkout-country', 'BY');
  assert.deepEqual(sums(page), ['USD 36', 'USD 7.20 (20%)', 'USD 43.20']);
  page.querySelector('[data-choose="team"]').click();
  assert.equal(page.querySelector('#checkout-plan').value, 'team');
  assert.deepEqual(sums(page), ['USD 5', 'USD 1 (20%)', 'USD 6']);
  choose(page, '#checkout-plan', 'enterprise');
  press(page, 'eur');
  assert.deepEqual(sums(page), ['EUR 10.92', 'EUR 2.18 (20%)', 'EUR 13.10']);
  choose(page, '#checkout-country', 'other');
  assert.deepEqual(sums(page), ['EUR 10.92', 'calculated by the payment provider', 'calculated by the payment provider']);
});

test('a damaged or unknown saved currency gives US dollars, a page without the switch is left alone', () => {
  for (const raw of ['{broken', '"gbp"', '42']) {
    const backend = createMemoryBackend();
    backend.setItem(`dslkit.${CURRENCY_KEY}`, raw);
    const root = load('en/pricing.html');
    initPricing({ root, storage: createStorage(backend) });
    assert.equal(pressed(root), 'usd', raw);
    assert.equal(texts(root, '[data-price]')[2], 'USD 36', raw);
  }
  assert.equal(initPricing({ root: load('privacy.html') }), null);
});

test('the student plan costs 2.50 USD a month and is counted with tax in whole cents', () => {
  assert.deepEqual(checkout(2.5, 'usd', 'BY'), { price: 2.5, rate: 20, tax: 0.5, total: 3 });
  for (const page of ['site/pricing.html', 'site/en/pricing.html']) {
    const html = readFileSync(page, 'utf8');
    assert.match(html, /data-price="2\.5"/, page);
    assert.match(html, /<option value="student" data-usd="2\.5">/, page);
  }
});

const names = (page) => texts(load(page.replace('index', 'pricing')), '.plan__title');

test('every page shows the same two Pro prices, and the student plan is half of the monthly one', () => {
  const pro = { month: 5, year: 36 };
  for (const page of ['pricing.html', 'en/pricing.html']) {
    const document = load(page);
    const card = document.querySelector('[aria-labelledby="plan-pro"]');
    assert.deepEqual(
      [...card.querySelectorAll('[data-price]')].map((item) => Number(item.dataset.price)),
      [pro.month, pro.year],
      page,
    );
    assert.equal(Number(document.querySelector('option[value="pro"]').dataset.usd), pro.year, page);
    assert.equal(Number(document.querySelector('option[value="pro-month"]').dataset.usd), pro.month, page);
    assert.equal(Number(document.querySelector('option[value="student"]').dataset.usd), pro.month / 2, page);
  }
  for (const page of ['index.html', 'en/index.html']) {
    const cards = [...load(page).querySelectorAll('#pricing .plan')];
    assert.deepEqual(texts({ querySelectorAll: () => cards.map((card) => card.querySelector('.plan__title')) }, ''), names(page), page);
    assert.deepEqual(
      cards.flatMap((card) => texts(card, '.plan__amount')),
      texts(load(page.replace('index', 'pricing')), '.plan__amount'),
      page,
    );
  }
});
