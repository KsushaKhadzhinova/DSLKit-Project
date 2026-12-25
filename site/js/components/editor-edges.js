import { readCode, revealLine } from './code-lines.js';
import { openBoardField } from './board-field.js';
import { edgeAt, labelEdge, removeEdge } from '../utils/edge-edit.js';

const TEXTS = {
  link: { ru: 'Связь: {code}', en: 'Link: {code}' },
  picked: {
    ru: 'Выбрана связь: {code}. Delete удаляет её, F2 или двойной щелчок меняют подпись.',
    en: 'Link selected: {code}. Delete removes it, F2 or a double click changes its label.',
  },
  removed: { ru: 'Связь удалена: {code}.', en: 'Link removed: {code}.' },
  label: { ru: 'Подпись связи', en: 'Link label' },
  labelled: { ru: 'Подпись связи изменена.', en: 'The link label is changed.' },
  noLabel: { ru: 'У этой связи не может быть такой подписи.', en: 'This link cannot have such a label.' },
  stale: {
    ru: 'Схема ещё не обновилась после правки кода. Повторите чуть позже.',
    en: 'The drawing has not caught up with the code yet. Try again in a moment.',
  },
};
const HIT = '.notation__edge-hit';
const SVG = 'http://www.w3.org/2000/svg';

// A thin line is hard to press, so a wide invisible copy takes the pointer and the keyboard focus.
const addHits = (root, remote, code, name) => {
  remote.querySelectorAll('path.notation__edge[data-line]').forEach((path) => {
    if (path.nextElementSibling?.matches(HIT)) return;
    const hit = root.createElementNS(SVG, 'path');
    hit.setAttribute('class', 'notation__edge-hit');
    hit.setAttribute('d', path.getAttribute('d'));
    hit.setAttribute('data-line', path.dataset.line);
    hit.setAttribute('tabindex', '0');
    hit.setAttribute('role', 'button');
    const text = name(String(code[path.dataset.line - 1]).trim());
    hit.setAttribute('aria-label', text);
    // The hover hint of the browser: what the link is, in the words of the code.
    const hint = root.createElementNS(SVG, 'title');
    hint.textContent = text;
    hit.append(hint);
    path.after(hit);
  });
};

// Links of the drawing can be selected with the mouse, a finger or the keyboard, then deleted or relabelled.
// The owner of the selection tools (editor-palette) learns about a selection from onSelect.
export const initEdgeSelection = ({ root, remote, codeLines, lang, write, say, connecting, onSelect }) => {
  const t = (key, params = {}) => TEXTS[key][lang].replace(/\{(\w+)\}/g, (_, name) => params[name]);
  const lines = () => readCode(codeLines).split('\n');
  // The selection is remembered as a line and its text, so it is dropped when the code changes under it.
  let selected = null;
  // What gets the keyboard after the next drawing: the selected link or, after a deletion, the first one.
  let refocus = null;

  const hitOf = (line) => remote.querySelector(`${HIT}[data-line="${line}"]`);
  const mark = () => {
    remote.querySelectorAll('.notation__edge--picked').forEach((node) => node.classList.remove('notation__edge--picked'));
    if (!selected) return;
    remote.querySelectorAll(`[data-line="${selected.line}"].notation__edge`).forEach((node) => node.classList.add('notation__edge--picked'));
  };

  const decorate = () => {
    addHits(root, remote, lines(), (code) => t('link', { code }));
    mark();
    if (refocus) remote.querySelector(refocus)?.focus();
    refocus = null;
  };

  const clear = () => {
    selected = null;
    mark();
  };

  // True while the selected line still says what it said when it was selected.
  const current = () => selected !== null && lines()[selected.line - 1] === selected.text;

  const select = (hit) => {
    const line = Number(hit.dataset.line);
    const code = lines();
    if (!edgeAt(code.join('\n'), line)) return say(t('stale'));
    selected = { line, text: code[line - 1] };
    onSelect();
    mark();
    revealLine(codeLines, line);
    hit.focus({ preventScroll: true });
    return say(t('picked', { code: selected.text.trim() }));
  };

  const remove = () => {
    if (!current()) return say(t('stale'));
    const { line, text } = selected;
    clear();
    // The pressed link is gone, the keyboard goes to the first one.
    refocus = HIT;
    write(removeEdge(readCode(codeLines), line));
    return say(t('removed', { code: text.trim() }));
  };

  const rename = () => {
    if (!current()) return say(t('stale'));
    const { line } = selected;
    openBoardField({
      root,
      target: hitOf(line) ?? remote,
      value: edgeAt(readCode(codeLines), line).label,
      label: t('label'),
      done: (label) => {
        const next = current() ? labelEdge(readCode(codeLines), line, label) : null;
        if (next === null) return say(t('noLabel'));
        selected = { line, text: next.split('\n')[line - 1] };
        refocus = `${HIT}[data-line="${line}"]`;
        write(next);
        return say(t('labelled'));
      },
    });
    return line;
  };

  remote.addEventListener('keydown', (event) => {
    const hit = event.target.closest?.(HIT);
    if (!hit || connecting()) return;
    const action = { Enter: () => select(hit), ' ': () => select(hit), Delete: remove, Backspace: remove, F2: rename }[event.key];
    if (!action) return;
    event.preventDefault();
    // Delete and F2 work on the focused link, selected before or not.
    if (action === remove || action === rename) select(hit);
    action();
  });
  remote.addEventListener('dblclick', (event) => {
    const hit = event.target.closest?.(HIT);
    if (!hit || connecting()) return;
    select(hit);
    rename();
  });
  new root.defaultView.MutationObserver(decorate).observe(remote, { childList: true });
  decorate();

  return {
    select,
    remove,
    rename,
    clear,
    // Called after the code changed: a selection whose line says something else is dropped.
    sync: () => {
      if (!current()) clear();
      return selected !== null;
    },
    selected: () => selected !== null,
  };
};
