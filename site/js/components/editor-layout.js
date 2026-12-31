// The layout of the editor that the user can change: the width of the file explorer, the height of the bottom panel and whether it is folded,
// and the share of the code pane (that splitter lives in orientation.js and uses the same store).
// Everything is kept in one object of the storage layer; a missing, old or damaged object is read as "nothing chosen", and unknown fields stay.
import { pageLanguage, pick } from '../utils/lang.js';

export const LAYOUT_KEY = 'editor_layout';
export const KEY_STEP = 16;
export const KEY_STEP_BIG = 64;

const isPlainObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

export const createLayoutStore = (storage) => {
  const read = () => {
    const saved = storage.get(LAYOUT_KEY, {});
    return isPlainObject(saved) ? saved : {};
  };
  return {
    number(name) {
      const value = read()[name];
      return typeof value === 'number' && Number.isFinite(value) ? value : null;
    },
    flag(name) {
      return read()[name] === true;
    },
    // null or false forget the value, so the default of the stylesheet comes back.
    set(name, value) {
      const next = { ...read() };
      if (value === null || value === false) delete next[name];
      else next[name] = value;
      return storage.set(LAYOUT_KEY, next);
    },
  };
};

// Makes a separator that moves one size: by a pointer (mouse, pen, finger), by the arrow keys, Home or a double click resets.
// limits() gives [min, max] in pixels, apply(px) writes the size, restore() removes it and reads what the stylesheet gives, pointer(event) is the size the pointer asks for.
// measure() is the size on the screen right now: the stylesheet may change it behind our back (a folded panel, a reset that is laid out later),
// so a key step starts from it and never from a number that went stale.
export const bindSplitter = ({ element, keys, limits, apply, restore, pointer, save, measure }) => {
  let value = 0;
  let dragging = false;
  const current = () => (measure ? measure() : value);
  const show = () => {
    const [min, max] = limits();
    element.setAttribute('aria-valuemin', String(Math.round(min)));
    element.setAttribute('aria-valuemax', String(Math.round(max)));
    element.setAttribute('aria-valuenow', String(Math.round(value)));
    return value;
  };
  const set = (next) => {
    const [min, max] = limits();
    value = Math.min(max, Math.max(min, next));
    apply(value);
    return show();
  };
  // The size the stylesheet gives, read back from the screen.
  const sync = () => {
    value = restore();
    return show();
  };
  const reset = () => {
    save(null);
    return sync();
  };
  const commit = () => save(Math.round(value));

  element.addEventListener('pointerdown', (event) => {
    if (event.button > 0) return;
    dragging = true;
    element.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  });
  element.addEventListener('pointermove', (event) => {
    if (dragging) set(pointer(event));
  });
  const stop = () => {
    if (!dragging) return;
    dragging = false;
    commit();
  };
  element.addEventListener('pointerup', stop);
  element.addEventListener('pointercancel', stop);
  element.addEventListener('dblclick', reset);
  element.addEventListener('focus', () => {
    value = current();
    show();
  });
  element.addEventListener('keydown', (event) => {
    const [min, max] = limits();
    value = current();
    const step = event.shiftKey ? KEY_STEP_BIG : KEY_STEP;
    if (Object.hasOwn(keys, event.key)) {
      set(value + keys[event.key] * step);
      commit();
    } else if (event.key === 'Home') reset();
    else if (event.key === 'End') {
      set(max);
      commit();
    } else if (event.key === 'PageUp' || event.key === 'PageDown') {
      set(event.key === 'PageUp' ? max : min);
      commit();
    } else return;
    event.preventDefault();
  });
  return { set, reset, sync, show, value: () => value, dragging: () => dragging };
};

const LABELS = {
  sidebar: { ru: 'Ширина проводника файлов', en: 'Width of the file explorer' },
  problems: { ru: 'Высота нижней панели', en: 'Height of the bottom panel' },
};
const SIDEBAR_MIN = 160;
const SIDEBAR_MAX = 480;
const PROBLEMS_MIN = 96;
const FALLBACK_ROOM = 1200;

const makeSeparator = (root, name, orientation) => {
  const element = root.createElement('div');
  element.className = `editor-splitter editor-splitter--${name}`;
  element.setAttribute('role', 'separator');
  element.setAttribute('aria-orientation', orientation);
  element.setAttribute('aria-label', pick(LABELS[name], pageLanguage(root)));
  element.tabIndex = 0;
  return element;
};

// The splitters between the explorer and the work area, and between the work area and the bottom panel.
/** @param {{ root?: Document, storage?: any }} [options] */
export const initEditorLayout = ({ root = document, storage } = {}) => {
  const page = /** @type {HTMLElement | null} */ (root.querySelector('.app-page--editor'));
  const sidebar = page?.querySelector('.editor-sidebar');
  const problems = page?.querySelector('.problems');
  if (!page || !sidebar || !problems || !storage) return null;
  const win = root.defaultView;
  const store = createLayoutStore(storage);

  const bySidebar = makeSeparator(root, 'sidebar', 'vertical');
  const byProblems = makeSeparator(root, 'problems', 'horizontal');
  sidebar.after(bySidebar);
  problems.after(byProblems);
  bySidebar.setAttribute('aria-controls', sidebar.id);
  byProblems.setAttribute('aria-controls', problems.id);

  const room = (size) => size || FALLBACK_ROOM;
  const sidebarSplitter = bindSplitter({
    element: bySidebar,
    keys: { ArrowRight: 1, ArrowLeft: -1 },
    limits: () => [SIDEBAR_MIN, Math.max(SIDEBAR_MIN, Math.min(SIDEBAR_MAX, Math.floor(room(page.clientWidth) * 0.4)))],
    apply: (px) => page.style.setProperty('--sidebar-width', `${px}px`),
    restore: () => {
      page.style.removeProperty('--sidebar-width');
      return sidebar.getBoundingClientRect().width;
    },
    measure: () => sidebar.getBoundingClientRect().width,
    pointer: (event) => event.clientX - sidebar.getBoundingClientRect().left,
    save: (px) => store.set('sidebar', px),
  });
  const problemsSplitter = bindSplitter({
    element: byProblems,
    keys: { ArrowUp: 1, ArrowDown: -1 },
    limits: () => [PROBLEMS_MIN, Math.max(PROBLEMS_MIN, Math.floor(room(page.clientHeight) * 0.6))],
    apply: (px) => page.style.setProperty('--problems-height', `${px}px`),
    restore: () => {
      page.style.removeProperty('--problems-height');
      return problems.getBoundingClientRect().height;
    },
    measure: () => problems.getBoundingClientRect().height,
    pointer: (event) => problems.getBoundingClientRect().bottom - event.clientY,
    save: (px) => store.set('problems', px),
  });

  const sidebarWidth = store.number('sidebar');
  if (sidebarWidth === null) sidebarSplitter.sync();
  else sidebarSplitter.set(sidebarWidth);
  const problemsHeight = store.number('problems');
  if (problemsHeight === null) problemsSplitter.sync();
  else problemsSplitter.set(problemsHeight);

  // A smaller window must not leave a chosen size that no longer fits; a size nobody chose follows the stylesheet.
  const follow = (name, splitter) => (store.number(name) === null ? splitter.sync() : splitter.set(splitter.value()));
  win.addEventListener('resize', () => {
    follow('sidebar', sidebarSplitter);
    follow('problems', problemsSplitter);
  });
  return { sidebar: sidebarSplitter, problems: problemsSplitter, separators: [bySidebar, byProblems] };
};
