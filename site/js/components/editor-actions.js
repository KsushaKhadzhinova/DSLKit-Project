// @ts-nocheck -- type-check debt: remove this line when the file passes npm run typecheck
import { scopedKey } from '../storage/scope.js';
import { applyTheme } from './theme.js';
import { createLayoutStore } from './editor-layout.js';
import { createCanvasView } from './canvas-view.js';
import { readCode, showCode } from './code-lines.js';
import { notify } from './toast.js';
import { clearPositions, formatCode } from '../utils/format-code.js';
import { pageLanguage } from '../utils/lang.js';
import { createCodeHistory } from '../utils/code-history.js';

const HISTORY_LIMIT = 100;
const TYPING_PAUSE = 800;

const TEXTS = {
  checked: { ru: 'Проверка выполнена.', en: 'Check done.' },
  clean: { ru: 'Проверка выполнена: проблем нет.', en: 'Check done: no problems.' },
  formatted: { ru: 'Код отформатирован.', en: 'Code formatted.' },
  unchanged: { ru: 'Код уже отформатирован.', en: 'The code is already formatted.' },
  tooLarge: {
    ru: 'Схема слишком велика, чтобы уместиться читаемо: показан масштаб 50%. Приблизьте нужную часть колесом с Ctrl или кнопкой +.',
    en: 'The diagram is too large to fit readably: it is shown at 50%. Zoom in on a part with Ctrl + wheel or the + button.',
  },
  copied: { ru: 'Код скопирован в буфер обмена.', en: 'The code is copied to the clipboard.' },
  linkCopied: { ru: 'Ссылка на диаграмму скопирована: по ней откроется этот код.', en: 'The link to the diagram is copied: it opens this code.' },
  copyFailed: { ru: 'Не удалось скопировать код.', en: 'The code could not be copied.' },
  layout: { ru: 'Ручное расположение блоков сброшено.', en: 'The manual place of the blocks is reset.' },
  noLayout: { ru: 'В коде нет ручного расположения блоков.', en: 'The code has no manual place of the blocks.' },
  undone: { ru: 'Изменение отменено.', en: 'Change undone.' },
  redone: { ru: 'Изменение возвращено.', en: 'Change redone.' },
  nothingUndo: { ru: 'Отменять нечего.', en: 'Nothing to undo.' },
  nothingRedo: { ru: 'Возвращать нечего.', en: 'Nothing to redo.' },
};

// Wires the buttons of the editor that work on the code and the drawing: undo and redo, save, check, format, share, auto layout, theme, zoom, the bottom panel and the side panels.
const SHARE_KEY = 's=';
const SHARE_LIMIT = 6000;

// The code packed for an address after the # (base64url of the UTF-8 text), or null when it is too long for an address.
export const packCode = (text) => {
  const bytes = new TextEncoder().encode(text);
  const packed = btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
  return packed.length <= SHARE_LIMIT ? packed : null;
};

// The code of a link made by the Share button, or null when the address holds none.
export const codeFromHash = (hash) => {
  if (!hash.startsWith(`#${SHARE_KEY}`)) return null;
  try {
    const packed = hash
      .slice(SHARE_KEY.length + 1)
      .replaceAll('-', '+')
      .replaceAll('_', '/');
    const text = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(packed), (char) => char.charCodeAt(0)));
    return text.trim() === '' || text.length > 100000 ? null : text;
  } catch {
    return null;
  }
};

export const initEditorActions = ({ root = document, storage, clipboard = root.defaultView.navigator.clipboard } = {}) => {
  const page = root.querySelector('.app-page--editor');
  const codeLines = page?.querySelector('.code__lines');
  if (!codeLines) return null;
  const lang = pageLanguage(root);
  const note = page.querySelector('.editor-status__saved');
  const sidebar = page.querySelector('.editor-sidebar');
  const say = (key) => {
    const text = TEXTS[key][lang];
    if (note) note.textContent = text;
    notify(root, text);
    return text;
  };
  const run = () => page.dispatchEvent(new root.defaultView.CustomEvent('dslkit:run', { bubbles: true }));
  const write = (text) => {
    showCode(root, codeLines, text);
    run();
  };

  // Every state of the code is remembered in one stack, so undo and redo work for typing, templates, format and the canvas (add, connect, move, delete) alike.
  const history = createCodeHistory(readCode(codeLines), HISTORY_LIMIT);
  let typing = false;
  // Undo and redo are switched off where there is nothing to undo or redo, so a wrong order of presses is not possible.
  const syncHistory = () => {
    page.querySelectorAll('[data-action="undo"]').forEach((button) => button.setAttribute('aria-disabled', String(!history.canUndo())));
    page.querySelectorAll('[data-action="redo"]').forEach((button) => button.setAttribute('aria-disabled', String(!history.canRedo())));
  };
  // A burst of typing in the code field is one step of the history, not one step per letter.
  let lastTyped = 0;
  page.addEventListener('input', (event) => {
    typing = Boolean(event.target.closest?.('.code__input'));
  });
  new root.defaultView.MutationObserver(() => {
    const now = Date.now();
    const merge = typing && now - lastTyped < TYPING_PAUSE;
    if (typing) lastTyped = now;
    typing = false;
    history.push(readCode(codeLines), merge);
    syncHistory();
  }).observe(codeLines, { childList: true, subtree: true, characterData: true });
  syncHistory();
  const go = (step, done, nothing) => {
    const text = history.step(step);
    if (text === null) return say(nothing);
    syncHistory();
    write(text);
    return say(done);
  };

  const check = () => {
    setPanel(true);
    run();
    const first = page.querySelector('.problems__location');
    if (first) {
      first.focus();
      return say('checked');
    }
    return say('clean');
  };
  const format = () => {
    const current = readCode(codeLines);
    const next = formatCode(current);
    if (next === current) return say('unchanged');
    write(next);
    return say('formatted');
  };
  // The code is packed into the address after the # (it never goes to a server): whoever opens the link gets the same code in the editor.
  // A code too long for an address is copied as text instead.
  const shareLink = (text) => {
    const packed = packCode(text);
    const { origin, pathname } = root.defaultView.location;
    return packed === null ? null : `${origin}${pathname}#${SHARE_KEY}${packed}`;
  };
  const share = async () => {
    try {
      const text = readCode(codeLines);
      const link = shareLink(text);
      await clipboard.writeText(link ?? text);
      return say(link === null ? 'copied' : 'linkCopied');
    } catch {
      return say('copyFailed');
    }
  };
  const layout = () => {
    const current = readCode(codeLines);
    const next = clearPositions(current);
    if (next === current) return say('noLayout');
    write(next);
    return say('layout');
  };
  const theme = () => {
    const next = root.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    storage.set(scopedKey(storage, 'theme'), next);
    applyTheme(root.documentElement, next);
    return next;
  };

  const canvasView = createCanvasView({ root, page });

  // The bottom panel folds down to its row of tabs; a tab, Check and the error banner open it again.
  const collapseButton = page.querySelector('[data-action="panel"]');
  const layoutStore = createLayoutStore(storage);
  const project = new root.defaultView.URLSearchParams(root.defaultView.location.search).get('project') ?? 'new';
  const problemsKey = `problems:${project}`;
  const explorerKey = `explorer:${project}`;
  const setPanel = (open) => {
    layoutStore.set(problemsKey, open);
    if (open) delete page.dataset.panel;
    else page.dataset.panel = 'collapsed';
    if (collapseButton) {
      const label = collapseButton.dataset[open ? 'collapse' : 'expand'];
      collapseButton.setAttribute('aria-expanded', String(open));
      collapseButton.setAttribute('aria-label', label);
      collapseButton.dataset.tip = label;
    }
    return open;
  };
  page.querySelectorAll('[data-problems-tab]').forEach((tab) => tab.addEventListener('click', () => setPanel(true)));
  // The panel is folded until the user opens it, and it comes back the way the user left it in this project.
  setPanel(layoutStore.flag(problemsKey));

  const toggleSidebar = () => {
    if (!sidebar) return false;
    const open = sidebar.classList.toggle('editor-sidebar--open');
    page.querySelectorAll('[data-action="sidebar"]').forEach((button) => button.setAttribute('aria-pressed', String(open)));
    page.querySelectorAll('[data-panel="files"]').forEach((button) => button.setAttribute('aria-pressed', String(open)));
    layoutStore.set(explorerKey, open);
    return open;
  };
  if (layoutStore.flag(explorerKey)) toggleSidebar();

  const ACTIONS = {
    undo: () => go(-1, 'undone', 'nothingUndo'),
    redo: () => go(1, 'redone', 'nothingRedo'),
    save: () => page.dispatchEvent(new root.defaultView.CustomEvent('dslkit:save', { bubbles: true })),
    check,
    format,
    share,
    layout,
    theme,
    sidebar: toggleSidebar,
    problems: () => {
      const button = page.querySelector('.editor-banner [data-action="problems"]');
      const expanded = button?.getAttribute('aria-expanded') !== 'true';
      button?.setAttribute('aria-expanded', String(expanded));
      page.querySelector('.problems')?.classList.toggle('problems--open', expanded);
      if (expanded) setPanel(true);
      if (expanded) page.querySelector('.problems__location')?.focus();
      return expanded;
    },
    'zoom-in': canvasView.zoomIn,
    'zoom-out': canvasView.zoomOut,
    'zoom-reset': canvasView.zoomActual,
    hand: canvasView.toggleHand,
    'zoom-fit': () => {
      const scale = canvasView.fitWhole();
      if (page.querySelector('.canvas__remote')?.dataset.fitLimited) say('tooLarge');
      return scale;
    },
    panel: () => setPanel(page.dataset.panel === 'collapsed'),
  };

  page.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (button && Object.hasOwn(ACTIONS, button.dataset.action)) ACTIONS[button.dataset.action]();
  });
  page.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && (event.code === 'KeyS' || event.key.toLowerCase() === 's')) {
      event.preventDefault();
      ACTIONS.save();
    }
    // Ctrl+Z and Ctrl+Shift+Z or Ctrl+Y work from the canvas, the toolbar and the code field: the field has no undo of its own, it shares the one history.
    if (
      (event.ctrlKey || event.metaKey) &&
      !event.altKey &&
      !event.target.closest?.('input:not(.code__input), textarea:not(.code__input), [contenteditable="true"]')
    ) {
      const letter = event.key.toLowerCase();
      if (letter === 'z' || event.code === 'KeyZ') {
        event.preventDefault();
        (event.shiftKey ? ACTIONS.redo : ACTIONS.undo)();
      } else if (letter === 'y' || event.code === 'KeyY') {
        event.preventDefault();
        ACTIONS.redo();
      }
    }
  });

  // The activity bar: Files opens the explorer, search, Git and the assistant are in editor-tools.js.
  page.querySelectorAll('[data-panel="files"]').forEach((button) =>
    button.addEventListener('click', () => {
      const open = toggleSidebar();
      button.setAttribute('aria-pressed', String(open));
    }),
  );

  // The menu entries for the side panels press the matching button of the activity bar, so one code path opens each panel.
  page.querySelectorAll('[data-proxy]').forEach((item) =>
    item.addEventListener('click', () => {
      page.querySelector(`.editor-activity [data-panel="${item.dataset.proxy}"]`)?.click();
      item.closest('details')?.removeAttribute('open');
    }),
  );

  // The Templates tab of the activity bar swaps the explorer for the list of templates in the same side panel.
  const templatesButton = page.querySelector('[data-panel="templates"]');
  const showView = (view) => {
    if (!sidebar) return;
    sidebar.dataset.view = view;
    templatesButton?.setAttribute('aria-pressed', String(view === 'templates'));
    if (view === 'templates') page.querySelectorAll('[data-panel="files"]').forEach((button) => button.setAttribute('aria-pressed', 'false'));
  };
  templatesButton?.addEventListener('click', () => {
    const showing = sidebar?.dataset.view === 'templates' && sidebar.classList.contains('editor-sidebar--open');
    showView('templates');
    if (!showing && !sidebar?.classList.contains('editor-sidebar--open')) toggleSidebar();
    else if (showing) toggleSidebar();
  });
  page.querySelectorAll('[data-panel="files"]').forEach((button) => button.addEventListener('click', () => showView('files')));

  const shared = codeFromHash(root.defaultView.location.hash);
  if (shared !== null) write(shared);

  return { states: history.states, position: history.position, zoom: canvasView.zoom, actions: ACTIONS };
};
