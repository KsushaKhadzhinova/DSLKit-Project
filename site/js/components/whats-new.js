import { WHATS_NEW } from '../config/whats-new.js';
import { createDialogs } from './dialog.js';
import { pageLanguage, pick } from '../utils/lang.js';

const SEEN_KEY = 'whats-new-seen';
const TEXTS = {
  title: { ru: 'Что нового', en: "What's new" },
  close: { ru: 'Понятно', en: 'Got it' },
};

// The "What's new" window of the editor menu: the notes of the releases in the language of the page. The button carries a mark until the newest
// release is read once.
/** @param {{ root?: Document, storage?: any, notes?: typeof WHATS_NEW }} [options] */
export const initWhatsNew = ({ root = document, storage, notes = WHATS_NEW } = {}) => {
  const buttons = [...root.querySelectorAll('[data-whats-new]')];
  if (buttons.length === 0 || notes.length === 0) return null;
  const lang = pageLanguage(root);
  const newest = notes[0].id;
  const unseen = () => storage?.get(SEEN_KEY, null) !== newest;
  const mark = () =>
    buttons.forEach((button) => {
      const target = /** @type {HTMLElement} */ (button);
      target.dataset.unseen = String(unseen());
    });
  const text = () => [pick(TEXTS.title, lang), ...notes.flatMap((entry) => [`${entry.date}`, ...entry[lang].map((line) => `• ${line}`)])].join('\n');
  const show = async () => {
    storage?.set(SEEN_KEY, newest);
    mark();
    await createDialogs(root).choose(text(), [{ label: pick(TEXTS.close, lang), value: true }]);
  };
  buttons.forEach((button) => button.addEventListener('click', show));
  mark();
  return { show, unseen };
};
