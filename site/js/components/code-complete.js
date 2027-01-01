import { KEYWORDS } from '../notations/templates.js';
import { pageLanguage, pick } from '../utils/lang.js';

const WORD_CHAR = /^[\p{L}\p{N}_]$/u;
const IDENTIFIER = /[\p{L}\p{N}_][\p{L}\p{N}_.-]*/gu;
const MAX_ITEMS = 8;
const WORD_LIMIT = 128;

const TEXTS = {
  label: { ru: 'Подсказки кода', en: 'Code suggestions' },
  keyword: { ru: 'ключевое слово', en: 'keyword' },
  name: { ru: 'имя из кода', en: 'name from the code' },
};

// The run of letters, digits and underscores that ends the text, found by walking back from the end (a regular expression anchored at the end can backtrack without limit).
const trailingWord = (text) => {
  const chars = Array.from(text.slice(-WORD_LIMIT));
  let start = chars.length;
  while (start > 0 && WORD_CHAR.test(chars[start - 1])) start -= 1;
  return chars.slice(start).join('');
};

// The word before the caret and the places it can be completed from: a word at the start of a line is a keyword of the language,
// a word further along is a name already used in the code (a block, a class, a participant).
/**
 * @param {string} text
 * @param {number} caret
 * @returns {{ word: string, items: { value: string, kind: string }[] } | null}
 */
export const suggestionsFor = (text, caret) => {
  const before = text.slice(0, caret);
  const word = trailingWord(before);
  if (!word) return null;
  const head = before.slice(before.lastIndexOf('\n') + 1, before.length - word.length);
  const lower = word.toLowerCase();
  const pool =
    head.trim() === ''
      ? [...KEYWORDS].map((value) => ({ value, kind: 'keyword' }))
      : [...new Set(text.match(IDENTIFIER))].map((value) => ({ value, kind: 'name' }));
  const items = pool
    .filter(({ value }) => value.toLowerCase().startsWith(lower) && value !== word)
    .sort((a, b) => a.value.localeCompare(b.value))
    .slice(0, MAX_ITEMS);
  return items.length > 0 ? { word, items } : null;
};

// A list under the line that is typed: Arrow keys choose, Enter inserts the suggestion that was chosen with them, Tab inserts the first or the chosen one, Escape closes.
// Enter alone stays a line break, so typing a whole line by hand never swaps a word for a suggestion. It never changes the code by itself.
/** @param {{ root?: Document }} [options] */
export const initCodeComplete = ({ root = document } = {}) => {
  const page = root.querySelector('.app-page--editor');
  const input = /** @type {HTMLTextAreaElement | null} */ (page?.querySelector('.code__input'));
  const code = /** @type {HTMLElement | null} */ (page?.querySelector('.code'));
  const codeLines = /** @type {HTMLElement | null} */ (page?.querySelector('.code__lines'));
  if (!input || !code || !codeLines) return null;
  const lang = pageLanguage(root);
  const list = root.createElement('ul');
  list.className = 'code-complete';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', pick(TEXTS.label, lang));
  list.hidden = true;
  code.append(list);
  /** @type {{ word: string, items: { value: string, kind: string }[] } | null} */
  let found = null;
  let chosen = 0;
  let touched = false;

  const close = () => {
    found = null;
    list.hidden = true;
    list.replaceChildren();
    input.removeAttribute('aria-activedescendant');
  };
  const paint = () => {
    [...list.children].forEach((item, index) => {
      item.setAttribute('aria-selected', String(index === chosen));
      item.classList.toggle('code-complete__item--chosen', index === chosen);
    });
    input.setAttribute('aria-activedescendant', list.children[chosen].id);
  };
  /** @param {{ word: string, items: { value: string, kind: string }[] }} result */
  const open = (result) => {
    found = result;
    chosen = 0;
    touched = false;
    list.replaceChildren(
      ...result.items.map(({ value, kind }, index) => {
        const item = root.createElement('li');
        item.id = `code-complete-${index}`;
        item.className = 'code-complete__item';
        item.setAttribute('role', 'option');
        item.title = pick(TEXTS[kind], lang);
        item.textContent = value;
        // A press on the list must not take the focus from the field.
        item.addEventListener('mousedown', (event) => {
          event.preventDefault();
          chosen = index;
          accept();
        });
        return item;
      }),
    );
    const line = /** @type {HTMLElement} */ (codeLines.children[input.value.slice(0, input.selectionStart).split('\n').length - 1]);
    list.style.top = `${line.offsetTop + line.offsetHeight}px`;
    list.hidden = false;
    paint();
  };
  const refresh = () => {
    const result =
      /** @type {HTMLElement} */ (page).dataset.autocomplete !== 'off' && input.selectionStart === input.selectionEnd
        ? suggestionsFor(input.value, input.selectionStart)
        : null;
    if (result) open(result);
    else close();
  };
  const accept = () => {
    const { value } = found.items[chosen];
    input.setRangeText(value, input.selectionStart - found.word.length, input.selectionStart, 'end');
    close();
    input.dispatchEvent(new /** @type {Window & typeof globalThis} */ (root.defaultView).Event('input', { bubbles: true }));
  };

  input.addEventListener('input', refresh);
  input.addEventListener('blur', close);
  // First in line, so that Enter and Tab choose a suggestion instead of the indent of the field.
  input.addEventListener(
    'keydown',
    (event) => {
      if (!found || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === 'Enter' && !touched) return;
      const last = found.items.length - 1;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        chosen = event.key === 'ArrowDown' ? (chosen >= last ? 0 : chosen + 1) : chosen <= 0 ? last : chosen - 1;
        touched = true;
        paint();
      } else if (event.key === 'Enter' || event.key === 'Tab') accept();
      else if (event.key === 'Escape') close();
      else return;
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    true,
  );
  return { close, isOpen: () => found !== null };
};
