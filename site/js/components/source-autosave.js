import { readCode, showCode } from './code-lines.js';
import { scopedKey } from '../storage/scope.js';
import { formatClock, pageLanguage, pick } from '../utils/lang.js';

export const AUTOSAVE_DELAY_MS = 1000;
const SOURCE_KEY = 'editor-source';

const TEXTS = {
  full: { ru: 'Не сохранено: хранилище браузера переполнено', en: 'Not saved: the browser storage is full' },
  saved: { ru: 'Сохранено', en: 'Saved' },
  unsaved: { ru: 'Есть несохранённые изменения', en: 'Unsaved changes' },
};

// Saves the code of the editor one second after the last change, when the autosave switch is on.
// The saved text comes back when the page is opened again. A damaged value is ignored.
export const initSourceAutosave = ({
  page,
  root,
  storage,
  onSaved = () => {},
  delay = AUTOSAVE_DELAY_MS,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  now = () => Date.now(),
}) => {
  const codeLines = page.querySelector('.code__lines');
  if (!codeLines) return null;
  const switchButton = page.querySelector('.editor-toolbar__switch');
  const note = page.querySelector('.editor-status__saved');
  const lang = pageLanguage(root);

  const saved = storage.get(scopedKey(storage, SOURCE_KEY), null);
  if (typeof saved === 'string' && saved.trim() !== '' && saved !== readCode(codeLines)) {
    showCode(root, codeLines, saved);
    onSaved();
  }

  let timer = null;
  // The Save button and Ctrl+S save at once, whatever the switch says; the timer saves only when the switch is on.
  const save = ({ force = false } = {}) => {
    timer = null;
    if (!force && switchButton && switchButton.getAttribute('aria-checked') !== 'true') {
      // The earlier "Saved 12:00" would contradict the code on the screen.
      if (note) note.textContent = pick(TEXTS.unsaved, lang);
      return false;
    }
    // A full browser storage refuses the write: the page says so instead of claiming the code is saved.
    if (!storage.set(scopedKey(storage, SOURCE_KEY), readCode(codeLines))) {
      const full = pick(TEXTS.full, lang);
      if (note) note.textContent = full;
      // The toast about the full storage comes from the project store (with the button that downloads the code); the status line says it here.
      return false;
    }
    if (note) note.textContent = `${pick(TEXTS.saved, lang)} ${formatClock(now(), lang)}`;
    onSaved();
    return true;
  };
  const schedule = () => {
    if (timer !== null) clearTimer(timer);
    timer = setTimer(save, delay);
  };
  page.addEventListener('dslkit:save', () => save({ force: true }));
  new root.defaultView.MutationObserver(schedule).observe(codeLines, { childList: true, subtree: true, characterData: true });
  return { save, pending: () => timer !== null };
};
