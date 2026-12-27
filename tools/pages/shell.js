// The shared frame of a page that exists in two languages: head, header, footer and the closing script.
// The text of the frame is a small dictionary per language; the content of <main> comes from tools/pages/content/.
const ORIGIN = 'https://dslkit.app';

const FOOTER = [
  ['./#notations', 'notations'],
  ['app/docs.html', 'docs'],
  ['./#pricing', 'pricing'],
  ['compare.html', 'compare'],
  ['./#faq', 'faq'],
  ['request.html', 'request'],
  ['privacy.html', 'privacy'],
  ['terms.html', 'terms'],
  ['offer.html', 'offer'],
  ['refund.html', 'refund'],
];

export const TEXT = {
  ru: {
    locale: 'ru_RU',
    other: 'en_US',
    skip: 'Перейти к основному содержимому',
    menu: 'Меню',
    navLabel: 'Основная навигация',
    nav: { notations: 'Нотации', how: 'Как это работает', pricing: 'Тарифы', faq: 'FAQ' },
    signIn: 'Войти',
    signUp: 'Регистрация',
    account: 'Аккаунт',
    signOut: 'Выйти',
    theme: 'Тёмная тема',
    create: 'Создать',
    footerLabel: 'Нижняя навигация',
    footer: {
      notations: 'Нотации',
      docs: 'Документация',
      pricing: 'Тарифы',
      compare: 'Сравнение с PlantUML, Mermaid и draw.io',
      faq: 'Вопросы и ответы',
      request: 'Заявка на связь',
      privacy: 'Политика конфиденциальности',
      terms: 'Условия использования',
      offer: 'Оферта',
      refund: 'Возврат',
    },
    switchHeader: 'English',
    switchFooter: 'English version',
    contacts: 'Контакты:',
    head: '<script src="js/lang-early.js"></script>\n    ',
  },
  en: {
    locale: 'en_US',
    other: 'ru_RU',
    skip: 'Skip to main content',
    menu: 'Menu',
    navLabel: 'Main navigation',
    nav: { notations: 'Notations', how: 'How it works', pricing: 'Pricing', faq: 'FAQ' },
    signIn: 'Sign in',
    signUp: 'Sign up',
    account: 'Account',
    signOut: 'Sign out',
    theme: 'Dark theme',
    create: 'Create',
    footerLabel: 'Footer navigation',
    footer: {
      notations: 'Notations',
      docs: 'Documentation',
      pricing: 'Pricing',
      compare: 'Compared with PlantUML, Mermaid and draw.io',
      faq: 'Questions and answers',
      request: 'Contact request',
      privacy: 'Privacy policy',
      terms: 'Terms of use',
      offer: 'Offer',
      refund: 'Refunds',
    },
    switchHeader: 'Русский',
    switchFooter: 'Русская версия',
    contacts: 'Contacts:',
    head: '',
  },
};

const attr = (value) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

function renderHeader(t, up, switchHref, switchLang) {
  return `    <header class="header">
      <div class="header__inner">
        <a class="header__logo" href="./">
          <img class="header__logo-image" src="${up}images/logo.svg" alt="" width="32" height="32" />
          <span class="header__logo-text">DSLKit</span>
        </a>
        <input class="burger__input" type="checkbox" id="burger-toggle" />
        <label class="burger__button" for="burger-toggle">
          <span class="burger__label">${t.menu}</span>
          <span class="burger__icon" aria-hidden="true"></span>
        </label>
        <nav class="nav" aria-label="${t.navLabel}">
          <ul class="nav__list">
            <li class="nav__item"><a class="nav__link" href="./#notations">${t.nav.notations}</a></li>
            <li class="nav__item"><a class="nav__link" href="./#how">${t.nav.how}</a></li>
            <li class="nav__item"><a class="nav__link" href="./#pricing">${t.nav.pricing}</a></li>
            <li class="nav__item"><a class="nav__link" href="./#faq">${t.nav.faq}</a></li>
            <li class="nav__item nav__item--auth">
              <div class="auth" data-auth data-home="./">
                <a class="button auth__button" href="app/login.html" data-auth-guest>${t.signIn}</a>
                <a class="button auth__button" href="app/register.html" data-auth-guest>${t.signUp}</a>
                <a class="auth__link" href="app/dashboard.html" data-auth-user hidden><span data-auth-name>${t.account}</span></a>
                <button type="button" class="button auth__button" data-auth-logout data-auth-user hidden>${t.signOut}</button>
              </div>
            </li>
          </ul>
        </nav>
        <div class="header__tools">
          <a class="header__lang" href="${switchHref}" hreflang="${switchLang[0]}" lang="${switchLang[0]}">${t.switchHeader}</a>
          <input class="theme__input" type="checkbox" id="theme-toggle" />
          <label class="theme__button" for="theme-toggle" title="${t.theme}"
            ><svg class="theme__icon theme__icon--moon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
              <path
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"
              /></svg
            ><svg class="theme__icon theme__icon--sun" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
              <circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2" />
              <path
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"
              /></svg
            ><span class="theme__label">${t.theme}</span></label
          >
          <a class="button header__cta" href="app/editor.html">${t.create}</a>
        </div>
      </div>
    </header>
`;
}

// page: { name, ru: { title, description }, en: { title, description } }; main: the inner HTML of <main>.
export function renderPage(page, lang, main) {
  const t = TEXT[lang];
  const own = page[lang];
  const ru = lang === 'ru';
  const up = ru ? '' : '../';
  const path = ru ? page.name : `en/${page.name}`;
  const url = `${ORIGIN}/${path}`;
  const switchHref = ru ? `en/${page.name}` : `../${page.name}`;
  const switchLang = ru ? ['en', 'English version'] : ['ru', 'Русская версия'];
  const items = FOOTER.map(([href, key]) => `            <li class="footer__item"><a class="footer__link" href="${href}">${t.footer[key]}</a></li>`);
  items.push(
    `            <li class="footer__item"><a class="footer__link" href="${switchHref}" hreflang="${switchLang[0]}" lang="${switchLang[0]}">${t.switchFooter}</a></li>`,
  );
  return `<!doctype html>
<html lang="${lang}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <title>${own.title}</title>
    <meta
      name="description"
      content="${attr(own.description)}"
    />
    <meta name="theme-color" content="#2563eb" />
    <link rel="canonical" href="${url}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="DSLKit" />
    <meta property="og:title" content="${attr(own.title)}" />
    <meta
      property="og:description"
      content="${attr(own.description)}"
    />
    <meta property="og:url" content="${url}" />
    <meta property="og:locale" content="${t.locale}" />
    <meta property="og:locale:alternate" content="${t.other}" />
    <link rel="alternate" hreflang="ru" href="${ORIGIN}/${page.name}" />
    <link rel="alternate" hreflang="en" href="${ORIGIN}/en/${page.name}" />
    <link rel="alternate" hreflang="x-default" href="${ORIGIN}/en/${page.name}" />
    <link rel="icon" href="${up}images/favicon.svg" type="image/svg+xml" />
    <link rel="apple-touch-icon" href="${up}images/icons/apple-touch-icon.png" />
    ${t.head}<link rel="stylesheet" href="${up}css/style.css" />
  </head>
  <body class="page">
    <a class="skip-link" href="#main">${t.skip}</a>
${renderHeader(t, up, switchHref, switchLang)}    <main class="main" id="main">
${main}    </main>
    <footer class="footer">
      <div class="footer__inner">
        <nav class="footer__nav" aria-label="${t.footerLabel}">
          <ul class="footer__list">
${items.join('\n')}
          </ul>
        </nav>
        <address class="footer__address">${t.contacts} <a class="footer__link" href="mailto:hello@dslkit.app">hello@dslkit.app</a></address>
        <p class="footer__copy"><small>© 2026 DSLKit.</small></p>
      </div>
    </footer>
    <script type="module" src="${up}js/script.js"></script>
  </body>
</html>
`;
}
