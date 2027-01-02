import { createDialogs } from './dialog.js';
import { languageIndex, pageLanguage, pick } from '../utils/lang.js';

// The one list of the editor keys (the window of the menu, "?" and F1 read it): [scope, keys, ru, en].
export const EDITOR_KEYS = [
  ['g', 'Ctrl+S', 'Сохранить', 'Save'],
  ['g', 'Ctrl+Enter', 'Запустить (в поле кода)', 'Run (in the code field)'],
  ['g', 'Ctrl+Z', 'Отменить', 'Undo'],
  ['g', 'Ctrl+Shift+Z, Ctrl+Y', 'Повторить', 'Redo'],
  ['g', 'Ctrl+F', 'Поиск по проекту', 'Search the project'],
  ['g', '? , F1', 'Список горячих клавиш', 'List of hotkeys'],
  ['g', 'Esc', 'Закрыть окно, отменить соединение', 'Close a window, cancel connecting'],
  ['c', 'Tab, Shift+Tab', 'Следующий и предыдущий блок или кнопка', 'Next and previous block or button'],
  ['c', 'Enter, Space', 'Выбрать блок или конец связи', 'Select a block or a link end'],
  ['c', 'Arrows, Alt+Arrows', 'Сдвинуть блок или группу на малый и большой шаг', 'Move a block or a group by a small and a big step'],
  ['c', 'Shift+Arrows', 'Добавить в группу ближайший блок в этом направлении', 'Add the nearest block in that direction to the group'],
  ['c', 'Shift+click, Shift+drag a frame', 'Выбрать несколько блоков', 'Select several blocks'],
  ['c', 'F2', 'Переименовать блок или связь', 'Rename a block or a link'],
  ['c', 'Delete, Backspace', 'Удалить блок или связь', 'Remove a block or a link'],
  ['c', 'Ctrl+C, Ctrl+V', 'Копировать и вставить блок', 'Copy and paste a block'],
  ['c', '+, -, Ctrl+0', 'Увеличить, уменьшить, вписать', 'Zoom in, zoom out, fit'],
  ['c', 'Space + drag', 'Двигать холст', 'Pan the canvas'],
];

const TEXTS = {
  title: { ru: 'Горячие клавиши', en: 'Hotkeys' },
  g: { ru: 'Общие', en: 'General' },
  c: { ru: 'Холст', en: 'Canvas' },
  close: { ru: 'Закрыть', en: 'Close' },
};

export const keysText = (lang) => {
  const at = 2 + languageIndex(lang);
  const rows = ['g', 'c'].flatMap((scope) => [
    `${pick(TEXTS[scope], lang)}:`,
    ...EDITOR_KEYS.filter((row) => row[0] === scope).map((row) => `${row[1]} – ${row[at]}`),
  ]);
  return [pick(TEXTS.title, lang), ...rows].join('\n');
};

/** @param {{ root?: Document }} [options] */
export const initEditorKeys = ({ root = document } = {}) => {
  const buttons = [...root.querySelectorAll('[data-keys-list]')];
  if (!root.querySelector('.app-page--editor') || buttons.length === 0) return null;
  const lang = pageLanguage(root);
  let opened = false;
  const show = async () => {
    if (opened) return;
    opened = true;
    await createDialogs(root).choose(keysText(lang), [{ label: pick(TEXTS.close, lang), value: true }]);
    opened = false;
  };
  buttons.forEach((button) => button.addEventListener('click', show));
  root.addEventListener('keydown', (event) => {
    const plain =
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      !(/** @type {Element | null} */ (event.target)?.closest?.('textarea, input, select, [contenteditable="true"]'));
    if (event.key !== 'F1' && !(event.key === '?' && plain)) return;
    event.preventDefault();
    show();
  });
  return { show };
};
