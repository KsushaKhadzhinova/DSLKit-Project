import { pageLanguage, pick } from './utils/lang.js';
import { getStorage } from './utils/storage.js';
import { ANALYTICS_CONFIG } from './analytics-config.js';

const KEY = 'analytics-consent';

const TEXTS = {
  title: { ru: 'Аналитика и хранилище', en: 'Analytics and storage' },
  analytics: {
    ru: 'Аналитика: разрешить Google Analytics измерять посещения сайта?',
    en: 'Analytics: may Google Analytics measure the visits to the site?',
  },
  editor: {
    ru: 'В редакторе после согласия передаётся только название шага (редактор открыт, первая правка, сохранение, экспорт). Текст диаграмм, имена проектов и адреса не передаются.',
    en: 'In the editor, after consent, only the name of a step is sent (editor opened, first edit, save, export). Diagram text, project names and addresses are not sent.',
  },
  necessary: {
    ru: 'Необходимое хранилище (только информация): после входа сайт ставит cookie сеанса, проекты и настройки лежат в localStorage браузера.',
    en: 'Necessary storage (information only): after sign-in the site sets a session cookie, projects and settings stay in the localStorage of the browser.',
  },
  allow: { ru: 'Разрешить', en: 'Allow' },
  deny: { ru: 'Только необходимые', en: 'Necessary only' },
  more: { ru: 'Подробнее в политике конфиденциальности', en: 'More in the privacy policy' },
  privacy: { ru: '/privacy.html', en: '/en/privacy.html' },
};

const CAMPAIGN_KEYS = new Set(['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content']);

// The notice about analytics and necessary storage: a small window in the corner of every public page until the visitor chooses.
// It does not block the page; the privacy page can open it again with an element that has data-analytics-open.
export function initAnalytics({ root, storage = getStorage(root.defaultView), config = ANALYTICS_CONFIG }) {
  const win = root.defaultView;
  const flag = `ga-disable-${config.ga4Id}`;
  const lang = pageLanguage(root);
  // The pages of the app stay out of scope, except the editor: there the tag may load after consent, and only the four funnel steps are sent (utils/funnel.js).
  const editorPage = /^\/(en\/)?app\/editor\.html$/.test(win.location.pathname);
  if (win.location.origin !== 'https://dslkit.app' || (win.location.pathname.includes('/app/') && !editorPage)) return false;
  // The tag never loads while the address or the referrer carries a query or a fragment: they can hold private text.
  // The one exception is a campaign link: a query made only of the five utm_ parameters holds no private text, and the visit must be counted with its source.
  // The notice stays, so the choice can still be given or withdrawn there.
  const campaignOnly = (search) => [...new URLSearchParams(search).keys()].every((key) => CAMPAIGN_KEYS.has(key));
  const privateUrl = () => Boolean(win.location.hash) || (Boolean(win.location.search) && !campaignOnly(win.location.search)) || /[?#]/.test(root.referrer);

  const make = (tag, className, text) => {
    const node = root.createElement(tag);
    node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  const panel = make('aside', 'consent');
  panel.dataset.analyticsConsent = '';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'false');
  panel.setAttribute('aria-labelledby', 'consent-title');
  panel.hidden = true;
  const title = make('h2', 'consent__title', pick(TEXTS.title, lang));
  title.id = 'consent-title';
  const allow = make('button', 'button', pick(TEXTS.allow, lang));
  const deny = make('button', 'button', pick(TEXTS.deny, lang));
  [allow, deny].forEach((button) => {
    button.type = 'button';
    button.setAttribute('aria-pressed', 'false');
  });
  const more = make('a', 'consent__link', pick(TEXTS.more, lang));
  more.href = pick(TEXTS.privacy, lang);
  const actions = make('div', 'consent__actions');
  actions.append(allow, deny, more);
  panel.append(
    title,
    make('p', 'consent__text', pick(TEXTS.analytics, lang)),
    ...(editorPage ? [make('p', 'consent__text', pick(TEXTS.editor, lang))] : []),
    make('p', 'consent__text', pick(TEXTS.necessary, lang)),
    actions,
  );
  root.body.append(panel);

  let loaded = false;
  let livePush = null;

  function gtag(...args) {
    win['dataLayer'].push(args);
  }

  function clearCookies() {
    for (const entry of root.cookie.split(';')) {
      const name = entry.split('=')[0].trim();
      if (!/^_g(a|id|at)/.test(name)) continue;
      for (const domain of ['', '; Domain=dslkit.app', '; Domain=.dslkit.app']) {
        root.cookie = `${name}=; Path=/${domain}; Max-Age=0; Secure`;
      }
    }
  }

  function start() {
    if (loaded || !config.gtmId || privateUrl()) return;
    loaded = true;
    win[flag] = false;
    const queue = (win['dataLayer'] ??= []);
    const consent = (...args) => {
      queue.push(args);
    };
    consent('consent', 'default', {
      analytics_storage: 'denied',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    });
    consent('consent', 'update', { analytics_storage: 'granted' });
    // Measurement only: no Google signals, no ad personalization, cookies live two months at most.
    queue.push(['set', { allow_google_signals: false, allow_ad_personalization_signals: false, cookie_expires: 5184000 }]);
    queue.push({ 'gtm.start': Date.now(), event: 'gtm.js' });

    const script = root.createElement('script');
    script.src = 'https://www.googletagmanager.com/gtm.js?id=' + encodeURIComponent(config.gtmId);
    script.async = true;
    script.referrerPolicy = 'no-referrer';
    root.head.append(script);
  }

  // The event for the tag: the state of the choice only, no personal data.
  let last = '';
  function announce(state) {
    if (loaded && last !== state) win['dataLayer'].push({ event: 'consent_update', analytics_consent: state });
    last = state;
  }

  function select(granted, persist = true) {
    if (persist) storage.set(KEY, granted ? 'granted' : 'denied');
    allow.setAttribute('aria-pressed', String(granted));
    deny.setAttribute('aria-pressed', String(!granted));
    panel.hidden = true;
    if (granted) {
      win[flag] = false;
      if (livePush) {
        win['dataLayer'].push = livePush;
        livePush = null;
        gtag('consent', 'update', { analytics_storage: 'granted' });
      }
      start();
      announce('granted');
    } else {
      win[flag] = true;
      if (loaded && !livePush) {
        gtag('consent', 'update', { analytics_storage: 'denied' });
        announce('denied');
        livePush = win['dataLayer'].push;
        win['dataLayer'].push = () => 0;
      }
      // Cookies of an earlier visit go away as well, even if the tag did not load on this one.
      clearCookies();
    }
  }

  const saved = storage.get(KEY);
  allow.setAttribute('aria-pressed', String(saved === 'granted'));
  deny.setAttribute('aria-pressed', String(saved === 'denied'));
  if (saved === 'granted') start();
  // A choice made in another open tab applies here at once: withdrawing consent must stop the tag in every tab, not only in the one that was clicked.
  win.addEventListener('storage', (event) => {
    if (event.key !== null && event.key !== `dslkit.${KEY}`) return;
    const now = storage.get(KEY);
    if (now === 'granted' || now === 'denied') select(now === 'granted', false);
  });
  allow.addEventListener('click', () => select(true));
  deny.addEventListener('click', () => select(false));
  // Escape puts the notice away for this page; the choice is still asked on the next one.
  panel.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') panel.hidden = true;
  });
  root.querySelectorAll('[data-analytics-open]').forEach((opener) =>
    opener.addEventListener('click', () => {
      panel.hidden = false;
      allow.focus();
    }),
  );
  panel.hidden = saved === 'granted' || saved === 'denied';
  return true;
}
