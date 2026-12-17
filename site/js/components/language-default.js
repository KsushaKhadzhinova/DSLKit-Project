import { getStorage } from '../utils/storage.js';

// English is the default language of the site. The Russian pages that have an English pair send a first-time visitor whose browser
// is not set to a Russian-speaking language to that pair. A visitor who chose a language (the language link) is never moved,
// and neither is one who comes from another page of the site, so a link to a Russian page keeps working.
const ORIGIN = 'https://dslkit.app';
const RUSSIAN_SPEAKING = new Set(['ru', 'be', 'uk', 'kk']);
const PAIRS = new Map([
  ['/', '/en/'],
  ['/index.html', '/en/'],
  ['/pricing.html', '/en/pricing.html'],
  ['/compare.html', '/en/compare.html'],
  ['/privacy.html', '/en/privacy.html'],
]);

/**
 * @param {{ root?: Document, storage?: { get(key: any, fallback?: any): any, set(key: any, value: any): boolean }, navigate?: (url: string) => void }} [options]
 */
export const initLanguageDefault = ({ root = document, storage = getStorage(root.defaultView), navigate } = {}) => {
  const view = root.defaultView;
  const { origin, pathname, search, hash } = view.location;
  // The choice is remembered on the language link, on every page that has one.
  root.querySelectorAll('a[hreflang]').forEach((link) => link.addEventListener('click', () => storage.set('lang', link.getAttribute('hreflang'))));
  const target = PAIRS.get(pathname);
  if (origin !== ORIGIN || !target || storage.get('lang', null)) return null;
  if (root.referrer.startsWith(`${ORIGIN}/`)) return null;
  const language = (view.navigator.languages?.[0] ?? view.navigator.language ?? '').toLowerCase().split('-')[0];
  if (!language || RUSSIAN_SPEAKING.has(language)) return null;
  const go = navigate ?? ((url) => view.location.replace(url));
  go(`${target}${search}${hash}`);
  return target;
};
