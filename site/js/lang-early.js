// Runs in the head, before the first paint, once per visit: a first-time visitor of a Russian page that has an English pair goes to that pair
// when the language of the browser is not Russian. The choice of the visitor (the language link, key dslkit.lang) is stronger than the browser.
// Nothing is sent to a server, so a crawler, a link with /en/ in the address and a visit from another page of the site are never moved.
// The list of languages is the same as LANGUAGES of utils/lang.js (a test keeps them equal); the order of the visitor's languages decides.
(function () {
  try {
    const LANGUAGES = ['ru', 'en'];
    const FALLBACK = 'en';
    const ORIGIN = 'https://dslkit.app';
    const PAGES = /^\/(?:(?:index|pricing|compare|privacy)\.html|app\/(?:dashboard|decision|docs|editor|expert|login|register|reset|settings|welcome)\.html)?$/;
    const view = window;
    const where = view.location;
    const nav = view.navigator;
    if (where.origin !== ORIGIN || !PAGES.test(where.pathname) || /bot|crawl|spider|slurp|lighthouse|prerender/i.test(nav.userAgent || '')) return;
    const referrer = document.referrer || '';
    if (referrer.indexOf(ORIGIN + '/') === 0) return;
    let saved = null;
    try {
      saved = JSON.parse(view.localStorage.getItem('dslkit.lang'));
    } catch (error) {
      saved = null;
    }
    const list = nav.languages && nav.languages.length ? nav.languages : [nav.language];
    let language = LANGUAGES.indexOf(saved) >= 0 ? saved : FALLBACK;
    if (LANGUAGES.indexOf(saved) < 0) {
      for (let i = 0; i < list.length; i += 1) {
        const base = String(list[i] || '')
          .toLowerCase()
          .split('-')[0];
        if (LANGUAGES.indexOf(base) >= 0) {
          language = base;
          break;
        }
      }
    }
    if (language !== 'en') return;
    const path = where.pathname === '/' || where.pathname === '/index.html' ? '/en/' : '/en' + where.pathname;
    where.replace(path + where.search + where.hash);
  } catch (error) {
    /* the page still works in its own language */
  }
})();
