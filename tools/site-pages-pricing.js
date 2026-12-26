// The pricing page. The prices (in USD) are written once and shared by both languages; the texts are in the dictionary.
export const PRICES = { free: 0, proMonth: 5, proYear: 36, team: 5, enterprise: 12, student: 2.5 };
export const RATES = { date: '2026-11-21', usdToByn: '2,9943', eurToUsd: '1,0992' };

const T = {
  ru: {
    title: 'Тарифы и цены — DSLKit',
    description: 'Тарифы DSLKit: Free, Pro, Team и Enterprise. Цены в USD, EUR и BYN, расчёт налога по стране покупателя перед оплатой.',
    money: (n) => `${Number.isInteger(n) ? n : n.toFixed(2).replace('.', ',')}\u00a0USD`,
    h1: 'Тарифы',
    lead: 'Цены указаны без налога. Налог зависит от страны покупателя и добавляется на шаге оплаты. Онлайн-оплата появится в следующей версии.',
    currency: 'Валюта цен',
    free: 'бесплатно, с квотами',
    freeList: ['До 5 новых диаграмм в календарный день (UTC) в бета-версии, сброс в 00:00 UTC', 'Все доступные нотации', 'Экспорт в SVG и PNG'],
    start: 'Начать бесплатно',
    perUserMonth: 'за пользователя в месяц',
    perUserYear: 'за пользователя в год при оплате за год',
    perSeatMonth: 'за место в месяц',
    proList: ['Без дневного лимита', 'История версий'],
    planned: 'в планах',
    teamList: ['Для команд', 'Оплата по числу мест'],
    enterpriseList: ['Для компаний', 'Лицензия на компанию', 'Оплата по числу мест'],
    student: 'Для студентов',
    studentList: ['На 50% дешевле помесячного Pro'],
    calc: 'Рассчитать с налогом',
    noteLabel: 'Курс и налог',
    note: (d) =>
      `Курс Национального банка Республики Беларусь на <time datetime="2026-11-21">21.11.2026</time>: 1 USD = ${RATES.usdToByn} BYN, 1 EUR = ${RATES.eurToUsd} USD. Суммы в EUR и\n            BYN пересчитаны из USD и округлены.`,
    checkout: 'Расчёт при оплате',
    prototype: 'Это прототип: заказ не создаётся, деньги не списываются.',
    plan: 'Тариф',
    proYearOpt: 'Pro, за пользователя в год при оплате за год',
    proMonthOpt: 'Pro, за пользователя в месяц',
    teamOpt: 'Team (в планах), за место в месяц',
    enterpriseOpt: 'Enterprise (в планах), за место в месяц',
    studentOpt: 'Для студентов, за пользователя в месяц',
    country: 'Страна покупателя',
    choose: 'Выберите страну',
    countries: ['Беларусь', 'Россия', 'Германия', 'Литва', 'Латвия', 'Польша', 'Другая страна'],
    priceNoTax: 'Цена без налога',
    tax: 'Налог',
    total: 'Итого с налогом',
    pay: 'Оплата — в следующей версии',
    payNote: 'Сейчас купить платный тариф нельзя.',
    vat: 'Стандартные ставки НДС для частных покупателей, проверены <time datetime="2026-12-03">03.12.2026</time>. Для организаций порядок может отличаться.\n            Для других стран налог рассчитает платёжный провайдер.',
  },
  en: {
    title: 'Plans and prices — DSLKit',
    description: 'DSLKit plans: Free, Pro, Team and Enterprise. Prices in USD, EUR and BYN, with the tax of the buyer’s country worked out before payment.',
    money: (n) => `USD\u00a0${Number.isInteger(n) ? n : n.toFixed(2)}`,
    h1: 'Pricing',
    lead: 'Prices are shown without tax. Tax depends on the country of the buyer and is added at the payment step. Online payment will arrive in a later version.',
    currency: 'Price currency',
    free: 'free, with quotas',
    freeList: ['Up to 5 new diagrams per calendar day (UTC) during the beta, renewed at 00:00 UTC', 'All available notations', 'Export to SVG and PNG'],
    start: 'Start for free',
    perUserMonth: 'per user per month',
    perUserYear: 'per user per year, billed yearly',
    perSeatMonth: 'per seat per month',
    proList: ['No daily limit', 'Version history'],
    planned: 'planned',
    teamList: ['For teams', 'Billed by the number of seats'],
    enterpriseList: ['For companies', 'Company license', 'Billed by the number of seats'],
    student: 'Students',
    studentList: ['50% cheaper than monthly Pro'],
    calc: 'See price with tax',
    noteLabel: 'Rate and tax',
    note: () =>
      `National Bank of the Republic of Belarus rate as of <time datetime="2026-11-21">21.11.2026</time>: 1 USD = ${RATES.usdToByn.replace(',', '.')} BYN, 1 EUR = ${RATES.eurToUsd.replace(',', '.')} USD. Amounts\n            in EUR and BYN are converted from USD and rounded.`,
    checkout: 'Checkout summary',
    prototype: 'This is a prototype: no order is created and nothing is charged.',
    plan: 'Plan',
    proYearOpt: 'Pro, per user per year, billed yearly',
    proMonthOpt: 'Pro, per user per month',
    teamOpt: 'Team (planned), per seat per month',
    enterpriseOpt: 'Enterprise (planned), per seat per month',
    studentOpt: 'Students, per user per month',
    country: 'Country of the buyer',
    choose: 'Choose a country',
    countries: ['Belarus', 'Russia', 'Germany', 'Lithuania', 'Latvia', 'Poland', 'Another country'],
    priceNoTax: 'Price without tax',
    tax: 'Tax',
    total: 'Total with tax',
    pay: 'Payment in a later version',
    payNote: 'Paid plans cannot be bought yet.',
    vat: 'Standard VAT rates for private buyers, checked on <time datetime="2026-12-03">03.12.2026</time>. Rules for organisations may differ. For other\n            countries the payment provider calculates the tax.',
  },
};

const COUNTRY_CODES = ['BY', 'RU', 'DE', 'LT', 'LV', 'PL', 'other'];

const plans = (t) => {
  const li = (items) => items.map((item) => `              <li>${item}</li>`).join('\n');
  const amount = (key) => `<span class="plan__amount" data-price="${PRICES[key]}">${t.money(PRICES[key])}</span>`;
  const choose = (id, name) => `<a class="button plan__action" href="#checkout" data-choose="${id}" data-needs-script hidden>${t.calc}: ${name}</a>`;
  const badge = `<span class="badge badge--planned">${t.planned}</span>`;
  const yearLine = `<span class="plan__amount" data-price="36">${t.money(PRICES.proYear)}</span> <span class="plan__period">${t.perUserYear}</span>`;
  return `<section class="section" aria-labelledby="pricing-title">
        <h1 class="section__title" id="pricing-title">${t.h1}</h1>
        <p class="section__lead">
          ${t.lead}
        </p>
        <div class="currency" role="group" aria-labelledby="currency-label" data-needs-script hidden>
          <span class="form__label" id="currency-label">${t.currency}</span>
          <button class="button currency__button" type="button" data-currency="usd" aria-pressed="true">USD</button>
          <button class="button currency__button" type="button" data-currency="eur" aria-pressed="false">EUR</button>
          <button class="button currency__button" type="button" data-currency="byn" aria-pressed="false">BYN</button>
        </div>
        <p class="visually-hidden" role="status" aria-live="polite" data-price-status></p>
        <div class="plans plans--four">
          <article class="plan" aria-labelledby="plan-free">
            <h2 class="plan__title" id="plan-free">Free</h2>
            <p class="plan__price">${amount('free')} <span class="plan__period">${t.free}</span></p>
            <ul class="plan__list">
${li(t.freeList)}
            </ul>
            <a class="button button--primary plan__action" href="app/register.html">${t.start}</a>
          </article>
          <article class="plan" aria-labelledby="plan-pro">
            <h2 class="plan__title" id="plan-pro">Pro</h2>
            <p class="plan__price">${amount('proMonth')} <span class="plan__period">${t.perUserMonth}</span></p>
            <p class="plan__price">
              ${yearLine}
            </p>
            <ul class="plan__list">
${li(t.proList)}
            </ul>
            ${choose('pro', 'Pro')}
          </article>
          <article class="plan" aria-labelledby="plan-team">
            <h2 class="plan__title" id="plan-team">Team ${badge}</h2>
            <p class="plan__price">${amount('team')} <span class="plan__period">${t.perSeatMonth}</span></p>
            <ul class="plan__list">
${li(t.teamList)}
            </ul>
            ${choose('team', 'Team')}
          </article>
          <article class="plan" aria-labelledby="plan-enterprise">
            <h2 class="plan__title" id="plan-enterprise">Enterprise ${badge}</h2>
            <p class="plan__price">${amount('enterprise')} <span class="plan__period">${t.perSeatMonth}</span></p>
            <ul class="plan__list">
${li(t.enterpriseList)}
            </ul>
            ${choose('enterprise', 'Enterprise')}
          </article>
          <article class="plan" aria-labelledby="plan-student">
            <h2 class="plan__title" id="plan-student">${t.student}</h2>
            <p class="plan__price">${amount('student')} <span class="plan__period">${t.perUserMonth}</span></p>
            <ul class="plan__list">
${li(t.studentList)}
            </ul>
            ${choose('student', t.student)}
          </article>
        </div>
        <aside class="note" aria-label="${t.noteLabel}">
          <p class="note__text">
            ${t.note()}
          </p>
        </aside>
      </section>`;
};

const checkout = (t) => {
  const countries = t.countries.map((name, i) => `              <option value="${COUNTRY_CODES[i]}">${name}</option>`).join('\n');
  return `<section class="section" id="checkout" aria-labelledby="checkout-title" data-needs-script hidden>
        <h2 class="section__title" id="checkout-title">${t.checkout}</h2>
        <p class="section__lead">${t.prototype}</p>
        <div class="form checkout">
          <div class="form__field">
            <label class="form__label" for="checkout-plan">${t.plan}</label>
            <select class="form__input" id="checkout-plan">
              <option value="pro" data-usd="${PRICES.proYear}">${t.proYearOpt}</option>
              <option value="pro-month" data-usd="${PRICES.proMonth}">${t.proMonthOpt}</option>
              <option value="team" data-usd="${PRICES.team}">${t.teamOpt}</option>
              <option value="enterprise" data-usd="${PRICES.enterprise}">${t.enterpriseOpt}</option>
              <option value="student" data-usd="${PRICES.student}">${t.studentOpt}</option>
            </select>
          </div>
          <div class="form__field">
            <label class="form__label" for="checkout-country">${t.country}</label>
            <select class="form__input" id="checkout-country">
              <option value="">${t.choose}</option>
${countries}
            </select>
          </div>
          <dl class="checkout__summary" aria-live="polite" aria-atomic="true">
            <div class="checkout__row">
              <dt class="checkout__term">${t.priceNoTax}</dt>
              <dd class="checkout__value" data-sum="price">—</dd>
            </div>
            <div class="checkout__row">
              <dt class="checkout__term">${t.tax}</dt>
              <dd class="checkout__value" data-sum="tax">—</dd>
            </div>
            <div class="checkout__row">
              <dt class="checkout__term">${t.total}</dt>
              <dd class="checkout__value" data-sum="total">—</dd>
            </div>
          </dl>
          <button class="button form__submit" type="button" aria-disabled="true" aria-describedby="payment-note">${t.pay}</button>
          <p class="form__hint" id="payment-note">${t.payNote}</p>
          <p class="form__hint">
            ${t.vat}
          </p>
        </div>
      </section>`;
};

const main = (lang) => `${plans(T[lang])}
      ${checkout(T[lang])}`;

export const PRICING = {
  early: true,
  ru: { title: T.ru.title, description: T.ru.description, main: main('ru') },
  en: { title: T.en.title, description: T.en.description, main: main('en') },
};
