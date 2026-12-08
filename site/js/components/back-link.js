import { pageLanguage, pick } from '../utils/lang.js';

// A way back on every inner page. It goes one step back in the history when the visitor came from a page of this site (so the browser Back and Forward
// keep working and no loop is made), and otherwise follows its address: the project list for the application, the home page for sign in and registration.
const TEXTS = {
  back: { ru: 'Назад', en: 'Back' },
  label: { ru: 'Назад на предыдущую страницу', en: 'Back to the previous page' },
};
const SKIP = /\/(dashboard|editor)\.html$/;

export const initBackLink = ({ root = document } = {}) => {
  const view = root.defaultView;
  const host = root.querySelector('.app-topbar, .header__inner');
  const path = view.location.pathname;
  if (!host || !/\/app\//.test(path) || SKIP.test(path) || host.querySelector('.back-link')) return null;
  const lang = pageLanguage(root);
  const auth = /\/(login|register)\.html$/.test(path);
  const link = root.createElement('a');
  link.className = 'back-link';
  link.href = auth ? '../index.html' : 'dashboard.html';
  const word = root.createElement('span');
  word.className = 'back-link__word';
  word.textContent = pick(TEXTS.back, lang);
  link.append('← ', word);
  link.title = pick(TEXTS.label, lang);
  link.setAttribute('aria-label', pick(TEXTS.label, lang));
  link.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const from = root.referrer ? new view.URL(root.referrer) : null;
    if (!from || from.origin !== view.location.origin || from.href === view.location.href || view.history.length < 2) return;
    event.preventDefault();
    view.history.back();
  });
  host.prepend(link);
  return { link };
};
