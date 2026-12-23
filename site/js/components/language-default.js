import { getStorage } from '../utils/storage.js';

// The language link remembers the choice of the visitor (dslkit.lang). The move of a first-time visitor to the English pages is made
// before the first paint by js/lang-early.js, which reads this key: a chosen language is stronger than the language of the browser.
/**
 * @param {{ root?: Document, storage?: { set(key: any, value: any): boolean } }} [options]
 */
export const initLanguageDefault = ({ root = document, storage = getStorage(root.defaultView) } = {}) => {
  const links = [...root.querySelectorAll('a[hreflang]')];
  links.forEach((link) => link.addEventListener('click', () => storage.set('lang', link.getAttribute('hreflang'))));
  return null;
};
