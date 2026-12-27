import { createDialogs } from './dialog.js';
import { pageLanguage, pick } from '../utils/lang.js';

// The one list of the editor keys: the window of the menu and the "?" key read it, no other place repeats it.
// Each row: the keys, the action; `scope` groups the rows in the window.
export const EDITOR_KEYS = [
  { scope: 'general', keys: 'Ctrl+S', ru: 'Сохранить', en: 'Save' },
  { scope: 'general', keys: 'Ctrl+Enter', ru: 'Запустить (в поле кода)', en: 'Run (in the code field)' },
  { scope: 'general', keys: 'Ctrl+Z', ru: 'Отменить', en: 'Undo' },
  { scope: 'general', keys: 'Ctrl+Shift+Z, Ctrl+Y', ru: 'Повторить', en: 'Redo' },
  { scope: 'general', keys: 'Ctrl+F', ru: 'Поиск по проекту', en: 'Search the project' },
  { scope: 'general', keys: '? , F1', ru: 'Список горячих клавиш', en: 'List of hotkeys' },
  { scope: 'general', keys: 'Esc', ru: 'Закрыть окно или панель, отменить соединение', en: 'Close a window or panel, cancel connecting' },
  { scope: 'canvas', keys: 'Tab, Shift+Tab', ru: 'Следующий и предыдущий блок или кнопка', en: 'Next and previous block or button' },
  { scope: 'canvas', keys: 'Enter, Space', ru: 'Выбрать блок; при соединении выбрать конец связи', en: 'Select a block; when connecting, pick the link end' },
  { scope: 'canvas', keys: 'Arrows, Shift+Arrows', ru: 'Сдвинуть блок на малый и большой шаг', en: 'Move a block by a small and a big step' },
  { scope: 'canvas', keys: 'F2', ru: 'Переименовать блок или связь', en: 'Rename a block or a link' },
  { scope: 'canvas', keys: 'Delete, Backspace', ru: 'Удалить блок или связь', en: 'Remove a block or a link' },
  { scope: 'canvas', keys: 'Ctrl+C, Ctrl+V', ru: 'Копировать и вставить блок', en: 'Copy and paste a block' },
  { scope: 'canvas', keys: '+, -, Ctrl+0', ru: 'Увеличить, уменьшить, вписать в экран', en: 'Zoom in, zoom out, fit to the screen' },
  { scope: 'canvas', keys: 'Space + drag', ru: 'Двигать холст', en: 'Pan the canvas' },
];

const TEXTS = {
  title: { ru: 'Горячие клавиши', en: 'Hotkeys' },
  general: { ru: 'Общие', en: 'General' },
  canvas: { ru: 'Холст', en: 'Canvas' },
  close: { ru: 'Закрыть', en: 'Close' },
};

export const keysText = (lang) =>
  [pick(TEXTS.title, lang)]
    .concat(
      ['general', 'canvas'].flatMap((scope) => [
        `${pick(TEXTS[scope], lang)}:`,
        ...EDITOR_KEYS.filter((row) => row.scope === scope).map((row) => `${row.keys} – ${row[lang]}`),
      ]),
    )
    .join('\n');

const typing = (target) => Boolean(target?.closest?.('textarea, input, select, [contenteditable="true"]'));

// The window with the list of keys: the menu entry, the "?" key and F1 open it.
/** @param {{ root?: Document }} [options] */
export const initEditorKeys = ({ root = document } = {}) => {
  const page = root.querySelector('.app-page--editor');
  const buttons = [...root.querySelectorAll('[data-keys-list]')];
  if (!page || buttons.length === 0) return null;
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
    const help = event.key === 'F1' || (event.key === '?' && !event.ctrlKey && !event.metaKey && !event.altKey && !typing(event.target));
    if (!help) return;
    event.preventDefault();
    show();
  });
  return { show };
};
