import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { PRICING } from './site-pages-pricing.js';

// One template of the page frame (header, footer, head) and one dictionary per language.
// Both site/<slug>.html and site/en/<slug>.html are written from them, so a change of the frame is made once.
// `npm run pages` rewrites the files; the test compares the output with the files on disk, so they cannot drift apart.

const CHROME = {
  ru: {
    skip: 'Перейти к основному содержимому',
    menu: 'Меню',
    navLabel: 'Основная навигация',
    notations: 'Нотации',
    how: 'Как это работает',
    pricing: 'Тарифы',
    signIn: 'Войти',
    signUp: 'Регистрация',
    account: 'Аккаунт',
    signOut: 'Выйти',
    langLabel: 'English',
    langCode: 'en',
    dark: 'Тёмная тема',
    create: 'Создать',
    footerLabel: 'Нижняя навигация',
    docs: 'Документация',
    compare: 'Сравнение с PlantUML, Mermaid и draw.io',
    faq: 'Вопросы и ответы',
    request: 'Заявка на связь',
    privacy: 'Политика конфиденциальности',
    langLink: 'English version',
    contacts: 'Контакты',
    issues: 'обращения на GitHub',
  },
  en: {
    skip: 'Skip to main content',
    menu: 'Menu',
    navLabel: 'Main navigation',
    notations: 'Notations',
    how: 'How it works',
    pricing: 'Pricing',
    signIn: 'Sign in',
    signUp: 'Sign up',
    account: 'Account',
    signOut: 'Sign out',
    langLabel: 'Русский',
    langCode: 'ru',
    dark: 'Dark theme',
    create: 'Create',
    footerLabel: 'Footer navigation',
    docs: 'Documentation',
    compare: 'Compared with PlantUML, Mermaid and draw.io',
    faq: 'Questions and answers',
    request: 'Contact request',
    privacy: 'Privacy policy',
    langLink: 'Русская версия',
    contacts: 'Contacts',
    issues: 'issues on GitHub',
  },
};

const THEME_ICONS = `<svg class="theme__icon theme__icon--moon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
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
            >`;

// The text of the pages that are built from the template: the title of the tab, the id of the heading and the markup inside <main>.
const section = (id, body) => `<section class="section" aria-labelledby="${id}">
        ${body}
      </section>`;

export const PAGES = {
  pricing: PRICING,
  thanks: {
    ru: {
      title: 'Заявка сохранена в этом браузере – DSLKit',
      main: section(
        'thanks-title',
        `<h1 class="section__title" id="thanks-title">Заявка сохранена в этом браузере</h1>
        <p class="section__lead">
          Спасибо за интерес к DSLKit. Заявка записана в память вашего браузера (LocalStorage) и больше никуда не отправлена: письмо не придёт, потому что
          сервера для рассылки пока нет.
        </p>
        <p class="section__lead">
          Редактор открыт уже сейчас, регистрация не нужна: можно попробовать, а аккаунт создать, когда понадобится сохранить проекты.
        </p>
        <p class="actions">
          <a class="button button--primary" href="app/editor.html">Открыть редактор</a>
          <a class="button" href="./">На главную</a>
        </p>`,
      ),
    },
    en: {
      title: 'Your request is saved in this browser – DSLKit',
      main: section(
        'thanks-title',
        `<h1 class="section__title" id="thanks-title">Your request is saved in this browser</h1>
        <p class="section__lead">
          Thank you for your interest in DSLKit. The request is written to the memory of your browser (LocalStorage) and is not sent anywhere: no email will
          arrive, because there is no mailing server yet.
        </p>
        <p class="section__lead">The editor is open right now and needs no sign-up: try it, and create an account when you need to keep your projects.</p>
        <p class="actions">
          <a class="button button--primary" href="app/editor.html">Open the editor</a>
          <a class="button" href="./">Home page</a>
        </p>`,
      ),
    },
  },
  'request-received': {
    ru: {
      title: 'Заявка получена · DSLKit',
      main: section(
        'request-title',
        `<h1 class="section__title" id="request-title">Заявка получена</h1>
        <p class="section__lead">Заявка сохранена на сервере. Если отправка почты настроена, подтверждение придёт на указанный адрес.</p>
        <p class="actions"><a class="button button--primary" href="app/editor.html">Открыть редактор</a></p>`,
      ),
    },
    en: {
      title: 'Request received · DSLKit',
      main: section(
        'request-title',
        `<h1 class="section__title" id="request-title">Request received</h1>
        <p class="section__lead">Your request is saved on the server. If email delivery is configured, a confirmation will go to the address you provided.</p>
        <p class="actions"><a class="button button--primary" href="app/editor.html">Open the editor</a></p>`,
      ),
    },
  },
};

// A <meta> tag on one line, or one attribute per line when it is longer than the print width of Prettier (as Prettier writes it).
const meta = (first, second) => {
  const line = `    <meta ${first} ${second} />`;
  return line.length <= 160 ? line : `    <meta\n      ${first}\n      ${second}\n    />`;
};

// The part of <head> between the viewport and the icons: a service page is closed for robots, a page with a `description` is indexed and has the social and language tags.
const headBody = (slug, lang, up, here) => {
  const page = PAGES[slug][lang];
  const icons = `    <link rel="icon" href="${up}images/favicon.svg" type="image/svg+xml" />\n    <link rel="apple-touch-icon" href="${up}images/icons/apple-touch-icon.png" />\n${lang === 'ru' && PAGES[slug].early ? '    <script src="js/lang-early.js"></script>\n' : ''}    <link rel="stylesheet" href="${up}css/style.css" />`;
  const canonical = `    <link rel="canonical" href="https://dslkit.app/${here}" />`;
  if (!page.description) {
    return `    <meta name="robots" content="noindex" />\n    <title>${page.title}</title>\n    <meta name="theme-color" content="#2563eb" />\n${canonical}\n${icons}`;
  }
  const url = (path) => `https://dslkit.app/${path}`;
  const slugPath = `${slug}.html`;
  return [
    `    <title>${page.title}</title>`,
    meta('name="description"', `content="${page.description}"`),
    '    <meta name="theme-color" content="#2563eb" />',
    canonical,
    '    <meta property="og:type" content="website" />',
    '    <meta property="og:site_name" content="DSLKit" />',
    `    <meta property="og:title" content="${page.title}" />`,
    meta('property="og:description"', `content="${page.description}"`),
    `    <meta property="og:url" content="${url(here)}" />`,
    `    <meta property="og:locale" content="${lang === 'ru' ? 'ru_RU' : 'en_US'}" />`,
    `    <meta property="og:locale:alternate" content="${lang === 'ru' ? 'en_US' : 'ru_RU'}" />`,
    `    <link rel="alternate" hreflang="ru" href="${url(slugPath)}" />`,
    `    <link rel="alternate" hreflang="en" href="${url(`en/${slugPath}`)}" />`,
    `    <link rel="alternate" hreflang="x-default" href="${url(`en/${slugPath}`)}" />`,
    icons,
  ].join('\n');
};

export const renderPage = (slug, lang) => {
  const page = PAGES[slug];
  const t = CHROME[lang];
  const up = lang === 'en' ? '../' : '';
  const here = lang === 'en' ? `en/${slug}.html` : `${slug}.html`;
  const otherHref = lang === 'en' ? `../${slug}.html` : `en/${slug}.html`;
  const alt = `href="${otherHref}" hreflang="${t.langCode}" lang="${t.langCode}"`;
  return `<!doctype html>
<html lang="${lang}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
${headBody(slug, lang, up, here)}
  </head>
  <body class="page">
    <a class="skip-link" href="#main">${t.skip}</a>
    <header class="header">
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
            <li class="nav__item"><a class="nav__link" href="./#notations">${t.notations}</a></li>
            <li class="nav__item"><a class="nav__link" href="./#how">${t.how}</a></li>
            <li class="nav__item"><a class="nav__link" href="./#pricing">${t.pricing}</a></li>
            <li class="nav__item"><a class="nav__link" href="./#faq">FAQ</a></li>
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
          <a class="header__lang" ${alt}>${t.langLabel}</a>
          <input class="theme__input" type="checkbox" id="theme-toggle" />
          <label class="theme__button" for="theme-toggle" title="${t.dark}"
            >${THEME_ICONS}<span class="theme__label">${t.dark}</span></label
          >
          <a class="button header__cta" href="app/editor.html">${t.create}</a>
        </div>
      </div>
    </header>
    <main class="main" id="main">
      ${page[lang].main}
    </main>
    <footer class="footer">
      <div class="footer__inner">
        <nav class="footer__nav" aria-label="${t.footerLabel}">
          <ul class="footer__list">
            <li class="footer__item"><a class="footer__link" href="./#notations">${t.notations}</a></li>
            <li class="footer__item"><a class="footer__link" href="app/docs.html">${t.docs}</a></li>
            <li class="footer__item"><a class="footer__link" href="./#pricing">${t.pricing}</a></li>
            <li class="footer__item"><a class="footer__link" href="compare.html">${t.compare}</a></li>
            <li class="footer__item"><a class="footer__link" href="./#faq">${t.faq}</a></li>
            <li class="footer__item"><a class="footer__link" href="request.html">${t.request}</a></li>
            <li class="footer__item"><a class="footer__link" href="privacy.html">${t.privacy}</a></li>
            <li class="footer__item"><a class="footer__link" ${alt}>${t.langLink}</a></li>
          </ul>
        </nav>
        <address class="footer__address">
          ${t.contacts}: <a class="footer__link" href="https://github.com/KsushaKhadzhinova/DSLKit-Project/issues">${t.issues}</a>
        </address>
        <p class="footer__copy"><small>© 2026 DSLKit.</small></p>
      </div>
    </footer>
    <script type="module" src="${up}js/script.js"></script>
  </body>
</html>
`;
};

// Every page of the dictionary in both languages, as { path (relative to the site folder): html }.
export const renderAll = () =>
  Object.fromEntries(
    Object.keys(PAGES).flatMap((slug) => [
      [`${slug}.html`, renderPage(slug, 'ru')],
      [`en/${slug}.html`, renderPage(slug, 'en')],
    ]),
  );

export const writePages = (to = 'site') => {
  Object.entries(renderAll()).forEach(([path, html]) => {
    mkdirSync(dirname(join(to, path)), { recursive: true });
    writeFileSync(join(to, path), html);
  });
};
