import { readCode, showCode } from './code-lines.js';
import { pageLanguage } from '../utils/lang.js';

export const RUN_DELAY_MS = 350;
export const MAX_RUN_DELAY_MS = 2500;
const DELAY_PER_LINE_MS = 0.6;
// Drawing a large diagram blocks the page for a second or more, so the pause that starts it grows with the code: a short stop between
// two words must not start it. Run and Ctrl+Enter still draw at once.
/** @param {string} text */
export const runDelay = (text) => Math.min(MAX_RUN_DELAY_MS, Math.max(RUN_DELAY_MS, Math.round(text.split('\n').length * DELAY_PER_LINE_MS)));

const INDENT = '  ';

const CURSOR_TEXT = {
  ru: (line, column) => `стр. ${line}, стлб. ${column}`,
  en: (line, column) => `line ${line}, col. ${column}`,
};
const CURSOR_PATTERN = { ru: /стр\. \d+, стлб\. \d+/, en: /line \d+, col\. \d+/ };

// The code of the editor is typed into a text field that lies over the coloured lines: the field is what the user edits, the lines are what the user sees.
// Both always hold the same text, so templates, import, undo and the palette (which write the lines) change the field too.
/** @param {{ root?: Document, setTimer?: (handler: () => void, delay: number) => any, clearTimer?: (id: any) => void }} [options] */
export const initCodeInput = ({ root = document, setTimer = setTimeout, clearTimer = clearTimeout } = {}) => {
  const page = root.querySelector('.app-page--editor');
  const input = /** @type {HTMLTextAreaElement | null} */ (page?.querySelector('.code__input'));
  const codeLines = /** @type {HTMLElement | null} */ (page?.querySelector('.code__lines'));
  if (!input || !codeLines) return null;
  const view = /** @type {Window & typeof globalThis} */ (root.defaultView);
  const lang = pageLanguage(root);
  const cursor = /** @type {HTMLElement | null} */ (page.querySelector('.editor-status__cursor'));
  /** @type {any} */
  let timer = null;

  const fit = () => {
    input.style.width = `${Math.max(codeLines.scrollWidth, input.parentElement.clientWidth)}px`;
    input.style.height = `${codeLines.scrollHeight + 8}px`;
  };

  const position = () => {
    const before = input.value.slice(0, input.selectionStart);
    const lines = before.split('\n');
    return { line: lines.length, column: lines[lines.length - 1].length + 1 };
  };
  // The block or the arrow that comes from the line of the cursor is marked in the drawing (the way from the text to the picture).
  const remote = page.querySelector('.canvas__remote');
  const markLinked = () => {
    const { line } = position();
    remote
      ?.querySelectorAll('[data-line]')
      .forEach((/** @type {HTMLElement} */ item) => item.classList.toggle('notation__item--linked', item.dataset.line === String(line)));
  };
  // The cursor came to a line with an error: the text of the error is read out through the live status of the problems panel.
  /** @param {number} line */
  const announceError = (line) => {
    const message = /** @type {HTMLElement | undefined} */ (codeLines.children[line - 1])?.dataset.message;
    const status = page.querySelector('.problems__status');
    if (message && status && status.textContent !== message) status.textContent = message;
  };
  const showCursor = () => {
    markLinked();
    if (!cursor) return;
    const { line, column } = position();
    announceError(line);
    cursor.textContent = cursor.textContent.replace(CURSOR_PATTERN[lang], CURSOR_TEXT[lang](line, column));
  };

  // The lines changed from outside (a template, an import, undo, the palette): the field follows.
  const pull = () => {
    const text = readCode(codeLines);
    if (input.value !== text) input.value = text;
    fit();
  };
  new view.MutationObserver(pull).observe(codeLines, { childList: true, subtree: true, characterData: true });
  // A hidden pane measures as empty, so the field is sized again when the lines get a size (a phone switches between Canvas and Code).
  if (view.ResizeObserver) new view.ResizeObserver(fit).observe(codeLines);
  pull();

  // The user typed: the lines are drawn again and, after a short pause, the drawing and the problems are updated.
  const run = () => {
    timer = null;
    page.dispatchEvent(new view.CustomEvent('dslkit:run', { bubbles: true }));
  };
  const change = () => {
    showCode(root, codeLines, input.value);
    if (timer !== null) clearTimer(timer);
    timer = setTimer(run, runDelay(input.value));
    showCursor();
  };
  // An IME composition (ja, zh, he, ar and others) is unfinished text: nothing is drawn or parsed until it ends, and the text is never touched.
  let composing = false;
  input.addEventListener('compositionstart', () => {
    composing = true;
    if (timer !== null) clearTimer(timer);
    timer = null;
  });
  input.addEventListener('compositionend', () => {
    composing = false;
    change();
  });
  input.addEventListener('input', (event) => {
    if (!composing && !event.isComposing) change();
  });

  // Tab writes an indent, Enter keeps the indent of the line and adds one more after an opening brace.
  /** @param {string} text */
  const insert = (text) => {
    input.setRangeText(text, input.selectionStart, input.selectionEnd, 'end');
    change();
  };
  // Escape releases the Tab key for one press, so a keyboard user is never trapped in the field: Escape, then Tab moves the focus on.
  let released = false;
  input.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    const wasReleased = released;
    released = event.key === 'Escape';
    if (event.key === 'Tab' && !event.shiftKey && !event.ctrlKey && !event.metaKey && !wasReleased) {
      event.preventDefault();
      const { selectionStart: from, selectionEnd: to, value } = input;
      if (from === to) insert(INDENT);
      else {
        // A selection is indented, not replaced by the indent.
        const start = value.lastIndexOf('\n', from - 1) + 1;
        const block = value.slice(start, to).replace(/^/gm, INDENT);
        input.setRangeText(block, start, to);
        input.setSelectionRange(from + INDENT.length, start + block.length);
        change();
      }
    } else if (event.key === 'Tab' && event.shiftKey && !event.ctrlKey && !event.metaKey && !wasReleased) {
      // Shift+Tab takes one indent off every selected line (or the line of the cursor); with nothing to take off it moves the focus back as usual.
      const { selectionStart: from, selectionEnd: to, value } = input;
      const start = value.lastIndexOf('\n', from - 1) + 1;
      const lineEnd = value.indexOf('\n', to);
      const end = lineEnd === -1 ? value.length : lineEnd;
      const block = value.slice(start, end);
      const outdented = block.replace(/^ {1,2}/gm, '');
      if (outdented !== block) {
        event.preventDefault();
        const firstCut = block.length - block.replace(/^ {1,2}/, '').length;
        input.setRangeText(outdented, start, end);
        const caret = Math.max(start, from - firstCut);
        input.setSelectionRange(caret, from === to ? caret : start + outdented.length);
        change();
      }
    } else if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      event.preventDefault();
      const start = input.value.lastIndexOf('\n', input.selectionStart - 1) + 1;
      const head = input.value.slice(start, input.selectionStart);
      const indent = /^\s*/.exec(head)[0];
      insert(`\n${indent}${head.trimEnd().endsWith('{') ? INDENT : ''}`);
    } else if (event.key === '}' && !event.ctrlKey && !event.metaKey) {
      // A closing brace on an indented empty line steps one indent back.
      const start = input.value.lastIndexOf('\n', input.selectionStart - 1) + 1;
      const head = input.value.slice(start, input.selectionStart);
      if (head !== '' && head.trim() === '' && head.endsWith(INDENT)) input.setSelectionRange(input.selectionStart - INDENT.length, input.selectionStart);
    }
  });
  ['keyup', 'click', 'focus'].forEach((name) => input.addEventListener(name, showCursor));

  // The drawing is made again after a change: the mark is put on the new elements.
  if (remote) new view.MutationObserver(markLinked).observe(remote, { childList: true });

  // A link of the problems panel puts the cursor on the line of the problem.
  page.addEventListener('click', (event) => {
    const link = /** @type {Element} */ (event.target).closest('.problems__location');
    const line = /#line-(\d+)/.exec(link?.getAttribute('href') ?? '')?.[1];
    if (!line) return;
    event.preventDefault();
    const offset =
      input.value
        .split('\n')
        .slice(0, Number(line) - 1)
        .join('\n').length + (Number(line) > 1 ? 1 : 0);
    input.focus();
    input.setSelectionRange(offset, offset);
    showCursor();
  });

  return { input, pull, position, pending: () => timer !== null };
};
