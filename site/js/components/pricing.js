import { formatNumber, pageLanguage, pick } from '../utils/lang.js';

// National Bank of the Republic of Belarus, 21.11.2026. The base prices are in US dollars.
export const RATES = { bynPerUsd: 2.9943, usdPerEur: 1.0992 };
export const CURRENCIES = ['usd', 'eur', 'byn'];
export const CURRENCY_KEY = 'currency';

// Standard VAT rates in percent by the country of the buyer, checked on 2026-12-03. A country that is not listed is left to the payment provider.
// BY: Tax Code of the Republic of Belarus, Special Part, article 122 paragraph 3: https://pravo.by/document/?guid=3871&p0=hk0900071
// RU: Federal Tax Service, 22% from 2026-01-01 (Federal Law No. 425-FZ of 2025-11-28): https://www.nalog.gov.ru/rn26/news/smi/16596761/
// DE, LT, LV, PL: European Union, Your Europe, page "last checked 13/07/2026":
// https://europa.eu/youreurope/business/taxation/vat/vat-rules-rates/index_en.htm
export const TAX_RATES = { BY: 20, RU: 22, DE: 19, LT: 21, LV: 21, PL: 23 };

const TEXTS = {
  status: { ru: 'Цены пересчитаны. {prices}', en: 'Prices updated. {prices}' },
  provider: { ru: 'рассчитает платёжный провайдер', en: 'calculated by the payment provider' },
  rate: { ru: '{amount} ({rate} %)', en: '{amount} ({rate}%)' },
};

const toCents = (value) => Math.round(value * 100);

export const convert = (usd, currency) => {
  if (currency === 'byn') return usd * RATES.bynPerUsd;
  return currency === 'eur' ? usd / RATES.usdPerEur : usd;
};

// An amount already in the currency: whole amounts without a fraction, the others with two digits, the currency as its code.
const money = (value, currency, lang) => {
  const digits = Number.isInteger(value) ? 0 : 2;
  return formatNumber(value, lang, {
    style: 'currency',
    currency: currency.toUpperCase(),
    currencyDisplay: 'code',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
};

// A price given in US dollars as text in the chosen currency.
export const formatPrice = (usd, currency, lang) => money(toCents(convert(usd, currency)) / 100, currency, lang);

// The tax is counted from the rounded price in the chosen currency, so the three shown amounts always add up.
// Without a known rate of the country the tax and the total are null.
export const checkout = (usd, currency, country) => {
  // The sums are counted in whole cents and divided back only for the answer.
  const priceCents = toCents(convert(usd, currency));
  const price = priceCents / 100;
  const rate = Object.hasOwn(TAX_RATES, country) ? TAX_RATES[country] : null;
  if (rate === null) return { price, rate, tax: null, total: null };
  const taxCents = Math.round((priceCents * rate) / 100);
  return { price, rate, tax: taxCents / 100, total: (priceCents + taxCents) / 100 };
};

/** @param {{ root?: Document, storage?: any }} [options] */
export const initPricing = ({ root = document, storage } = {}) => {
  const buttons = /** @type {HTMLElement[]} */ ([...root.querySelectorAll('[data-currency]')]);
  if (buttons.length === 0) return null;
  const lang = pageLanguage(root);
  const status = root.querySelector('[data-price-status]');
  const prices = [...root.querySelectorAll('[data-price]')];
  const plan = /** @type {HTMLSelectElement} */ (root.querySelector('#checkout-plan'));
  const country = /** @type {HTMLSelectElement} */ (root.querySelector('#checkout-country'));
  let currency;

  const summary = () => {
    const sums = checkout(Number(plan.selectedOptions[0].getAttribute('data-usd')), currency, country.value);
    const write = (key, text) => {
      root.querySelector(`[data-sum="${key}"]`).textContent = text;
    };
    const unknown = country.value ? pick(TEXTS.provider, lang) : '—';
    write('price', money(sums.price, currency, lang));
    write('tax', sums.rate === null ? unknown : pick(TEXTS.rate, lang, { amount: money(sums.tax, currency, lang), rate: sums.rate }));
    write('total', sums.rate === null ? unknown : money(sums.total, currency, lang));
  };

  const show = (next) => {
    currency = next;
    buttons.forEach((button) => button.setAttribute('aria-pressed', String(button.getAttribute('data-currency') === currency)));
    prices.forEach((price) => {
      price.textContent = formatPrice(Number(price.getAttribute('data-price')), currency, lang);
    });
    summary();
  };

  // A missing, damaged or unknown saved value gives the base currency.
  const saved = storage.get(CURRENCY_KEY);
  show(CURRENCIES.includes(saved) ? saved : CURRENCIES[0]);
  // Without scripts the prices stay as written in the page, and the switch and the checkout summary are not offered.
  root.querySelectorAll('[data-needs-script]').forEach((element) => element.removeAttribute('hidden'));

  buttons.forEach((button) =>
    button.addEventListener('click', () => {
      storage.set(CURRENCY_KEY, button.getAttribute('data-currency'));
      show(button.getAttribute('data-currency'));
      const list = prices.map((price) => {
        const card = price.closest('.plan');
        // A plan with two prices also names the period of each one.
        const period = card.querySelectorAll('[data-price]').length > 1 ? ` (${price.parentElement.querySelector('.plan__period').textContent})` : '';
        return `${card.querySelector('.plan__title').textContent}${period}: ${price.textContent}`;
      });
      status.textContent = pick(TEXTS.status, lang, { prices: list.join('; ') });
    }),
  );
  // The link of a plan leads to the summary and chooses the plan there.
  root.querySelectorAll('[data-choose]').forEach((link) =>
    link.addEventListener('click', () => {
      plan.value = link.getAttribute('data-choose');
      summary();
    }),
  );
  plan.addEventListener('change', summary);
  country.addEventListener('change', summary);

  return { show };
};
