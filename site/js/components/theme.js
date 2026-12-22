import { notify } from './toast.js';
import { pageLanguage, pick } from '../utils/lang.js';
import { scopedKey } from '../storage/scope.js';

const TEXTS = {
  dark: { ru: 'Тема: тёмная', en: 'Theme: dark' },
  light: { ru: 'Тема: светлая', en: 'Theme: light' },
};

export const THEMES = ['light', 'dark'];

const STORAGE_KEY = 'theme';
const SAVED_VALUES = ['light', 'dark', 'auto'];
const DARK_QUERY = '(prefers-color-scheme: dark)';

export const applyTheme = (documentElement, theme) => {
  documentElement.dataset.theme = theme;
};

// The choice belongs to the signed-in account ("theme.<id>"); a guest, or an account that never chose, uses the plain key.
const readSaved = (storage) => {
  const value = storage.get(scopedKey(storage, STORAGE_KEY), storage.get(STORAGE_KEY, null));
  return SAVED_VALUES.includes(value) ? value : 'light';
};

const systemPrefersDark = (matchMedia) => typeof matchMedia === 'function' && matchMedia(DARK_QUERY).matches;

const resolveTheme = (choice, matchMedia) => {
  if (choice !== 'auto') return choice;
  return systemPrefersDark(matchMedia) ? 'dark' : 'light';
};

const defaultMatchMedia = (root) => {
  const view = root.defaultView;
  return view && typeof view.matchMedia === 'function' ? view.matchMedia.bind(view) : undefined;
};

// Without a saved choice the theme is light; the choice 'auto' follows the system, also its later changes.
const TEXTS_FULL = {
  ru: 'Тема не сохранена: хранилище браузера переполнено или отключено. Она действует до закрытия страницы.',
  en: 'The theme is not saved: the browser storage is full or off. It lasts until the page is closed.',
};

/** @param {{ root?: Document, storage?: any, matchMedia?: any }} [options] */
export const initTheme = ({ root = document, storage, matchMedia = defaultMatchMedia(root) } = {}) => {
  const html = root.documentElement;
  const toggle = /** @type {HTMLInputElement | null} */ (root.querySelector('.theme__input'));
  let choice = readSaved(storage);
  let current = resolveTheme(choice, matchMedia);

  const apply = (nextChoice) => {
    choice = nextChoice;
    current = resolveTheme(choice, matchMedia);
    applyTheme(html, current);
    if (toggle) toggle.checked = current === 'dark';
    /** @type {NodeListOf<HTMLInputElement>} */ (root.querySelectorAll('input[name="theme"]')).forEach((radio) => {
      radio.checked = radio.value === choice;
    });
  };

  apply(choice);

  // The theme is applied anyway; a refused write is told, because after a reload the old theme comes back.
  const save = (value) => {
    if (!storage.set(scopedKey(storage, STORAGE_KEY), value)) notify(root, pick(TEXTS_FULL, pageLanguage(root)), 'error');
  };

  toggle?.addEventListener('change', () => {
    const value = toggle.checked ? 'dark' : 'light';
    save(value);
    apply(value);
  });

  // The button of the page header switches between the light and the dark theme.
  root.addEventListener('click', (event) => {
    if (!(/** @type {Element} */ (event.target).closest('[data-theme-switch]'))) return;
    const value = current === 'dark' ? 'light' : 'dark';
    save(value);
    apply(value);
    notify(root, pick(TEXTS[value], pageLanguage(root)), 'info');
  });

  root.addEventListener('change', (event) => {
    const radio = /** @type {HTMLInputElement | null} */ (/** @type {Element} */ (event.target).closest('input[name="theme"]'));
    if (!radio || !SAVED_VALUES.includes(radio.value)) return;
    save(radio.value);
    apply(radio.value);
  });

  if (typeof matchMedia === 'function') {
    matchMedia(DARK_QUERY).addEventListener?.('change', () => {
      if (choice === 'auto') apply('auto');
    });
  }

  return { current: () => current, choice: () => choice };
};
