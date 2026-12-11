import { getStorage } from './utils/storage.js';

const KEY = 'analytics-consent';
const MEASUREMENT_ID = 'G-P87EGT69VL';

export function initAnalytics({ root, storage = getStorage(root.defaultView) }) {
  const panel = root.querySelector('[data-analytics-consent]');
  const win = root.defaultView;
  if (!panel || win.location.origin !== 'https://dslkit.app') return false;
  // The tag never loads while the address or the referrer carries a query or a fragment: they can hold private text.
  // The panel stays, so the choice can still be given or withdrawn there.
  const privateUrl = () => Boolean(win.location.search || win.location.hash) || /[?#]/.test(root.referrer);

  const allow = panel.querySelector('[data-analytics-allow]');
  const deny = panel.querySelector('[data-analytics-deny]');
  const status = panel.querySelector('[data-analytics-status]');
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
    if (loaded || privateUrl()) return;
    loaded = true;
    win['ga-disable-' + MEASUREMENT_ID] = false;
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
    queue.push({ 'gtm.start': Date.now(), event: 'gtm.js' });

    const script = root.createElement('script');
    script.src = 'https://www.googletagmanager.com/gtm.js?id=GTM-P7JQZNJR';
    script.async = true;
    script.referrerPolicy = 'no-referrer';
    root.head.append(script);
  }

  function select(granted) {
    storage.set(KEY, granted ? 'granted' : 'denied');
    allow.setAttribute('aria-pressed', String(granted));
    deny.setAttribute('aria-pressed', String(!granted));
    status.textContent = status.dataset[granted ? 'granted' : 'denied'];
    if (granted) {
      win['ga-disable-' + MEASUREMENT_ID] = false;
      if (livePush) {
        win['dataLayer'].push = livePush;
        livePush = null;
        gtag('consent', 'update', { analytics_storage: 'granted' });
      }
      start();
    } else {
      win['ga-disable-' + MEASUREMENT_ID] = true;
      if (loaded && !livePush) {
        gtag('consent', 'update', { analytics_storage: 'denied' });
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
  allow.addEventListener('click', () => select(true));
  deny.addEventListener('click', () => select(false));
  panel.removeAttribute('hidden');
  return true;
}
