import { blockRanges } from '../utils/format-code.js';
import { findMatches, innermostBlock, replaceMatches } from '../utils/code-search.js';
import { pageLanguage } from '../utils/lang.js';

const TEXTS = {
  label: { ru: 'Поиск и замена в коде', en: 'Find and replace in the code' },
  find: { ru: 'Найти', en: 'Find' },
  replace: { ru: 'Заменить на', en: 'Replace with' },
  matchCase: { ru: 'Учитывать регистр', en: 'Match case' },
  wholeWord: { ru: 'Слово целиком', en: 'Whole word' },
  next: { ru: 'Далее', en: 'Next' },
  replaceOne: { ru: 'Заменить', en: 'Replace' },
  replaceAll: { ru: 'Заменить все', en: 'Replace all' },
  fold: { ru: 'Свернуть блок', en: 'Fold block' },
  unfold: { ru: 'Развернуть всё', en: 'Unfold all' },
  close: { ru: 'Закрыть', en: 'Close' },
  count: { ru: (n) => `Найдено: ${n}`, en: (n) => `Matches: ${n}` },
  folded: { ru: 'Блок свёрнут: правка закрыта, разверните код', en: 'A block is folded: editing is off, unfold the code' },
};

// The panel with its fields, checkboxes and buttons.
/**
 * @param {Document} root
 * @param {(key: string, ...args: any[]) => any} text
 */
const buildPanel = (root, text) => {
  /**
   * @template {keyof HTMLElementTagNameMap} K
   * @param {K} tag
   * @param {string} [className]
   * @param {string} [content]
   * @returns {HTMLElementTagNameMap[K]}
   */
  const make = (tag, className, content) => {
    const element = root.createElement(tag);
    if (className) element.className = className;
    if (content !== undefined) element.textContent = content;
    return element;
  };
  /** @param {string} key */
  const field = (key) => {
    const item = make('input', 'code-search__field');
    item.type = 'text';
    item.setAttribute('aria-label', text(key));
    item.placeholder = text(key);
    return item;
  };
  /** @param {string} key */
  const check = (key) => {
    const label = make('label', 'code-search__check');
    const box = make('input');
    box.type = 'checkbox';
    label.append(box, text(key));
    return { label, box };
  };
  /** @param {string} key */
  const button = (key) => {
    const item = make('button', 'code-search__button', text(key));
    item.type = 'button';
    return item;
  };

  const panel = make('div', 'code-search');
  panel.setAttribute('role', 'search');
  panel.setAttribute('aria-label', text('label'));
  panel.hidden = true;
  const findField = field('find');
  const replaceField = field('replace');
  const matchCase = check('matchCase');
  const wholeWord = check('wholeWord');
  const next = button('next');
  const replaceOne = button('replaceOne');
  const replaceAll = button('replaceAll');
  const fold = button('fold');
  const unfold = button('unfold');
  const close = button('close');
  const count = make('span', 'code-search__count');
  count.setAttribute('role', 'status');
  panel.append(findField, replaceField, matchCase.label, wholeWord.label, next, replaceOne, replaceAll, fold, unfold, count, close);
  return { panel, findField, replaceField, matchCase, wholeWord, next, replaceOne, replaceAll, fold, unfold, close, count };
};

// Folding: hides the lines of a block in the drawing of the code and locks the field; the lines come back when they are drawn again.
const createFolding = ({ view, input, codeLines, message, announce }) => {
  let hiddenCount = 0;
  const isFolded = () => hiddenCount > 0;
  const unfoldAll = () => {
    [...codeLines.children].forEach((line) => {
      line.hidden = false;
      line.classList.remove('code__line--folded');
    });
    hiddenCount = 0;
    input.readOnly = false;
    input.removeAttribute('title');
  };
  const foldBlock = () => {
    const line = input.value.slice(0, input.selectionStart).split('\n').length - 1;
    const range = innermostBlock(blockRanges(input.value), line);
    if (!range || !codeLines.children[range.to]) return;
    codeLines.children[range.from].classList.add('code__line--folded');
    for (let index = range.from + 1; index <= range.to; index += 1) {
      if (!codeLines.children[index].hidden) hiddenCount += 1;
      codeLines.children[index].hidden = true;
    }
    input.readOnly = true;
    input.title = message;
    announce(message);
  };
  // Lines drawn again (typing is locked while folded, so this is undo, a template, an import): the folds are gone.
  new view.MutationObserver(() => {
    if (isFolded()) unfoldAll();
  }).observe(codeLines, { childList: true });
  return { isFolded, unfoldAll, foldBlock };
};

// Finding and replacing in the text of the field.
const createSearch = ({ view, input, codeLines, fields, text }) => {
  const { findField, replaceField, matchCase, wholeWord, count } = fields;
  const options = () => ({ matchCase: matchCase.box.checked, wholeWord: wholeWord.box.checked });
  const places = () => findMatches(input.value, findField.value, options());
  const changed = () => input.dispatchEvent(new view.Event('input', { bubbles: true }));
  const refresh = () => {
    count.textContent = findField.value === '' ? '' : text('count', places().length);
  };

  const select = (at) => {
    input.setSelectionRange(at, at + findField.value.length);
    const line = input.value.slice(0, at).split('\n').length - 1;
    codeLines.children[line].scrollIntoView({ block: 'nearest' });
  };
  const goNext = () => {
    const all = places();
    if (all.length === 0) return refresh();
    select(all.find((at) => at >= input.selectionEnd) ?? all[0]);
    return refresh();
  };
  const replaceCurrent = () => {
    const all = places();
    const at = all.find((place) => place >= input.selectionStart);
    if (at === undefined) return goNext();
    input.setRangeText(replaceField.value, at, at + findField.value.length, 'end');
    changed();
    return goNext();
  };
  const replaceEverywhere = () => {
    const all = places();
    if (all.length > 0) {
      input.value = replaceMatches(input.value, findField.value, replaceField.value, options(), all);
      changed();
    }
    return refresh();
  };
  return { refresh, goNext, replaceCurrent, replaceEverywhere };
};

// Find and replace (Ctrl+F, Ctrl+H) and folding of blocks (Ctrl+Shift+[ folds the block of the cursor, Ctrl+Shift+] unfolds all).
// Folding only hides lines of the drawing of the code and locks the field; the text itself is never changed by it.
/** @param {{ root?: Document }} [options] */
export const initCodeSearch = ({ root = document } = {}) => {
  const page = root.querySelector('.app-page--editor');
  const input = /** @type {HTMLTextAreaElement | null} */ (page?.querySelector('.code__input'));
  const code = /** @type {HTMLElement | null} */ (page?.querySelector('.code'));
  const codeLines = /** @type {HTMLElement | null} */ (page?.querySelector('.code__lines'));
  if (!input || !code || !codeLines) return null;
  const view = /** @type {Window & typeof globalThis} */ (root.defaultView);
  const lang = pageLanguage(root);
  /**
   * @param {string} key
   * @param {...any} args
   */
  const text = (key, ...args) => {
    const value = TEXTS[key][lang];
    return typeof value === 'function' ? value(...args) : value;
  };

  const { panel, findField, replaceField, matchCase, wholeWord, next, replaceOne, replaceAll, fold, unfold, close, count } = buildPanel(root, text);
  code.prepend(panel);

  const { refresh, goNext, replaceCurrent, replaceEverywhere } = createSearch({
    view,
    input,
    codeLines,
    fields: { findField, replaceField, matchCase, wholeWord, count },
    text,
  });

  const open = (focusReplace) => {
    if (isFolded()) unfoldAll();
    const picked = input.value.slice(input.selectionStart, input.selectionEnd);
    if (picked !== '' && !picked.includes('\n')) findField.value = picked;
    panel.hidden = false;
    refresh();
    (focusReplace ? replaceField : findField).focus();
    findField.select();
  };
  const closePanel = () => {
    panel.hidden = true;
    input.focus();
  };

  const { isFolded, unfoldAll, foldBlock } = createFolding({
    view,
    input,
    codeLines,
    message: text('folded'),
    announce: (message) => (count.textContent = message),
  });

  findField.addEventListener('input', refresh);
  matchCase.box.addEventListener('change', refresh);
  wholeWord.box.addEventListener('change', refresh);
  next.addEventListener('click', goNext);
  replaceOne.addEventListener('click', replaceCurrent);
  replaceAll.addEventListener('click', replaceEverywhere);
  fold.addEventListener('click', () => {
    foldBlock();
    input.focus();
  });
  unfold.addEventListener('click', () => {
    unfoldAll();
    refresh();
    input.focus();
  });
  close.addEventListener('click', closePanel);
  panel.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closePanel();
    } else if (event.key === 'Enter' && event.target === findField) {
      event.preventDefault();
      goNext();
    } else if (event.key === 'Enter' && event.target === replaceField) {
      event.preventDefault();
      replaceCurrent();
    }
  });
  input.addEventListener('keydown', (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    if (!event.shiftKey && (key === 'f' || key === 'h')) {
      event.preventDefault();
      open(key === 'h');
    } else if (event.shiftKey && (event.key === '[' || event.key === '{')) {
      event.preventDefault();
      foldBlock();
    } else if (event.shiftKey && (event.key === ']' || event.key === '}')) {
      event.preventDefault();
      unfoldAll();
    }
  });
  return { open, isFolded, foldBlock, unfoldAll, panel };
};
