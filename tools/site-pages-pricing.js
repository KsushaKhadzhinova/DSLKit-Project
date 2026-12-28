// The pricing page. The prices (in USD) and the quotas are written once and shared by both languages; the texts are in the dictionary.
export const PLANS = {
  free: { price: 0, perDay: 20, total: 500, storage: 50, ai: 20, aiPerMinute: 5 },
  pro: { price: 5, perDay: 100, total: 5000, storage: 500, ai: 200, aiPerMinute: 15 },
};

const T = {
  ru: {
    title: 'Тарифы и цены — DSLKit',
    description: 'Тарифы DSLKit: Free с квотами и Pro (скоро). Цены в USD, онлайн-оплаты пока нет.',
    h1: 'Тарифы',
    lead: 'Онлайн-оплаты пока нет: Pro появится позже, цена может измениться.',
    free: 'бесплатно, с квотами',
    pro: 'в месяц, ориентир',
    soon: 'скоро',
    start: 'Начать бесплатно',
    notations: 'Все доступные нотации',
    exportFiles: 'Экспорт в SVG и PNG',
    diagrams: (p) => `До ${p.perDay} новых диаграмм в день${p === PLANS.free ? ' (UTC)' : ''}, до ${p.total} всего`,
    storage: (p) => `Хранилище до ${p.storage} МБ`,
    ai: (p) => `ИИ: ${p.ai} запросов в сутки, ${p.aiPerMinute} в минуту`,
  },
  en: {
    title: 'Plans and prices — DSLKit',
    description: 'DSLKit plans: Free with quotas and Pro (soon). Prices in USD, no online payment yet.',
    h1: 'Pricing',
    lead: 'There is no online payment yet: Pro comes later, the price may change.',
    free: 'free, with quotas',
    pro: 'a month, guideline',
    soon: 'soon',
    start: 'Start for free',
    notations: 'All available notations',
    exportFiles: 'Export to SVG and PNG',
    diagrams: (p) => `Up to ${p.perDay} new diagrams a day${p === PLANS.free ? ' (UTC)' : ''}, ${p.total} in total`,
    storage: (p) => `Storage up to ${p.storage} MB`,
    ai: (p) => `AI: ${p.ai} requests a day, ${p.aiPerMinute} a minute`,
  },
};

const main = (lang) => {
  const t = T[lang];
  const li = (items) => items.map((item) => `              <li>${item}</li>`).join('\n');
  const quotas = (plan) => [t.diagrams(plan), t.storage(plan), t.ai(plan)];
  const usd = (plan) => `${plan.price} USD`;
  return `<section class="section" aria-labelledby="pricing-title">
        <h1 class="section__title" id="pricing-title">${t.h1}</h1>
        <p class="section__lead">${t.lead}</p>
        <div class="plans">
          <article class="plan" aria-labelledby="plan-free">
            <h2 class="plan__title" id="plan-free">Free</h2>
            <p class="plan__price"><span class="plan__amount">${usd(PLANS.free)}</span> <span class="plan__period">${t.free}</span></p>
            <ul class="plan__list">
${li([...quotas(PLANS.free), t.notations, t.exportFiles])}
            </ul>
            <a class="button button--primary plan__action" href="app/register.html">${t.start}</a>
          </article>
          <article class="plan" aria-labelledby="plan-pro">
            <h2 class="plan__title" id="plan-pro">Pro <span class="badge badge--planned">${t.soon}</span></h2>
            <p class="plan__price"><span class="plan__amount">${usd(PLANS.pro)}</span> <span class="plan__period">${t.pro}</span></p>
            <ul class="plan__list">
${li(quotas(PLANS.pro))}
            </ul>
          </article>
        </div>
      </section>`;
};

export const PRICING = {
  early: true,
  ru: { title: T.ru.title, description: T.ru.description, main: main('ru') },
  en: { title: T.en.title, description: T.en.description, main: main('en') },
};
