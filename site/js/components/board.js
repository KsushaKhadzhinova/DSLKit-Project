// The page of a board (site/app/board.html): an endless canvas with sticky notes, texts and shapes. The address ?p=<id> opens a saved board,
// without it a new one is started; it becomes a project with the first change. Every change is written into the browser at once, the server
// (for an account of the server) hears about it a moment later.
import { byZ, FONT_SIZE, shapeOf, transformOf } from '../board/draw.js';
import {
  boundsOf,
  createItem,
  emptyScene,
  ITEMS_MAX,
  moveItem,
  panView,
  parseScene,
  serializeScene,
  SOURCE_MAX,
  TEXT_MAX,
  toBoard,
  TYPES,
  zoomView,
} from '../board/scene.js';
import { can } from '../auth/permissions.js';
import { currentUser } from '../storage/accounts.js';
import { createProjectStore } from '../storage/projects.js';
import { pageLanguage, pick } from '../utils/lang.js';
import { createDialogs } from './dialog.js';
import { ZOOM_STEP } from './canvas-view.js';
import { openServer } from './server-session.js';
import { notify } from './toast.js';

export const SYNC_DELAY_MS = 600;
const SVG = 'http://www.w3.org/2000/svg';
const MOVE_SLOP = 3;
const DOUBLE_TAP_MS = 400;
const STEP = 10;
const WHEEL_SPEED = 0.002;
const KEYS = { v: 'select', h: 'hand', s: 'sticky', t: 'text', r: 'rect', o: 'ellipse', d: 'diamond' };
// The physical keys, so the hotkeys work on a Russian layout as well.
const CODES = { KeyV: 'select', KeyH: 'hand', KeyS: 'sticky', KeyT: 'text', KeyR: 'rect', KeyO: 'ellipse', KeyD: 'diamond' };
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

// What the store answers when it refuses a save, and the message for it.
const REFUSALS = new Map(
  /** @type {[unknown, string][]} */ ([
    ['full', 'full'],
    [null, 'limit'],
    [false, 'storage'],
    [undefined, 'gone'],
  ]),
);

const TEXTS = {
  types: {
    sticky: { ru: 'Стикер', en: 'Sticky note' },
    text: { ru: 'Текст', en: 'Text' },
    rect: { ru: 'Прямоугольник', en: 'Rectangle' },
    ellipse: { ru: 'Эллипс', en: 'Ellipse' },
    diamond: { ru: 'Ромб', en: 'Diamond' },
  },
  editLabel: { ru: 'Текст объекта', en: 'Text of the item' },
  saved: { ru: 'Сохранено', en: 'Saved' },
  unreadable: {
    ru: 'Доску не удалось прочитать (повреждена или из более новой версии). Она открыта только для просмотра и не будет перезаписана.',
    en: 'The board could not be read (damaged or from a newer version). It is open read only and will not be overwritten.',
  },
  notFound: { ru: 'Доска не найдена, открыта новая.', en: 'The board is not found, a new one is open.' },
  limit: {
    ru: 'Лимит беты: 5 новых диаграмм и досок в день. Доска не сохранена.',
    en: 'Beta limit: 5 new diagrams and boards a day. The board is not saved.',
  },
  storage: {
    ru: 'Не сохранено: хранилище браузера переполнено или отключено.',
    en: 'Not saved: the browser storage is full or off.',
  },
  full: {
    ru: 'Не сохранено: в хранилище уже 200 проектов (корзина тоже считается).',
    en: 'Not saved: the store already holds 200 projects (the trash counts too).',
  },
  gone: { ru: 'Эта доска в корзине или удалена. Правка не сохранена.', en: 'This board is in the trash or deleted. The change is not saved.' },
  tooBig: { ru: 'Не сохранено: доска больше 2 000 000 знаков.', en: 'Not saved: the board is over 2,000,000 characters.' },
  tooMany: { ru: 'На доске слишком много объектов.', en: 'The board holds too many items.' },
  conflict: {
    ru: 'Доска изменена в другой вкладке или на другом устройстве. Что оставить?',
    en: 'The board was changed in another tab or on another device. What should stay?',
  },
  serverGone: {
    ru: 'Эта доска удалена на другом устройстве. Ваши правки не отправлены.',
    en: 'This board was deleted on another device. Your changes were not sent.',
  },
  mine: { ru: 'Оставить мою', en: 'Keep mine' },
  theirs: { ru: 'Взять другую', en: 'Take the other one' },
  revive: { ru: 'Восстановить с моими правками', en: 'Restore with my changes' },
  leave: { ru: 'Не отправлять', en: 'Do not send' },
};

// The page of the board and its canvas; both are missing on other pages.
const canvasOf = (root) => {
  const page = /** @type {HTMLElement | null} */ (root.querySelector('.app-page--board'));
  return { page, svg: /** @type {SVGSVGElement | null} */ (page?.querySelector('.board__canvas')) };
};
// The signed in user and the projects of that user.
const storeOf = (storage, now) => {
  const user = currentUser(storage);
  return { user, store: createProjectStore({ storage, now, owner: user?.id ?? null, unlimited: can(user, 'diagram.unlimited') }) };
};

/** @param {{ root?: Document, storage?: any, now?: () => number, setTimer?: any, clearTimer?: any, navigate?: (url: string) => void, dialogs?: any, server?: any }} [options] */
export const initBoard = ({
  root = document,
  storage,
  now = () => Date.now(),
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  navigate,
  dialogs = createDialogs(root),
  server: serverOf = openServer,
} = {}) => {
  const { page, svg } = canvasOf(root);
  if (!svg) return null;
  const view = root.defaultView;
  const lang = pageLanguage(root);
  const { user, store } = storeOf(storage, now);
  const server = serverOf({ root, storage, user, store, now });
  const go = navigate ?? ((url) => view.location.assign(url));
  const params = new view.URLSearchParams(view.location.search);
  const titleInput = /** @type {HTMLInputElement | null} */ (page.querySelector('[data-board-title]'));
  const status = page.querySelector('[data-board-status]');
  const camera = svg.querySelector('[data-board-camera]');
  const grid = svg.querySelector('[data-board-grid]');
  const toolButtons = /** @type {HTMLButtonElement[]} */ ([...page.querySelectorAll('[data-tool]')]);
  const zoomLabel = page.querySelector('[data-zoom-level]');

  let project = null;
  let scene = emptyScene();
  let readOnly = false;
  let tool = 'select';
  let selected = null;
  let editing = null;
  let spaceHeld = false;

  const say = (text) => {
    if (status) status.textContent = text;
  };
  const complain = (key) => {
    say(pick(TEXTS[key], lang));
    notify(root, pick(TEXTS[key], lang), 'error');
  };
  const itemOf = (id) => scene.items.find((item) => item.id === id);
  const groups = () => /** @type {SVGGElement[]} */ ([...camera.children]);
  const nodeOf = (id) => groups().find((node) => node.dataset.id === id);

  const applyView = () => {
    const { x, y, k } = scene.view;
    camera.setAttribute('transform', `translate(${x} ${y}) scale(${k})`);
    if (grid) {
      grid.setAttribute('patternTransform', `translate(${x} ${y}) scale(${k})`);
      grid.setAttribute('width', String(scene.grid.size));
      grid.setAttribute('height', String(scene.grid.size));
    }
    if (zoomLabel) zoomLabel.textContent = `${Math.round(k * 100)}%`;
    if (editing) place(editing);
  };

  const element = (node) => {
    const made = root.createElementNS(SVG, node.tag);
    Object.entries(node.attrs).forEach(([name, value]) => made.setAttribute(name, String(value)));
    if (node.text !== undefined) made.textContent = node.text;
    return made;
  };
  const labelOf = (item) => `${pick(TEXTS.types[item.type], lang)}${item.text ? `: ${item.text}` : ''}`;
  const render = () => {
    const focused = /** @type {HTMLElement | null} */ (root.activeElement)?.dataset?.id;
    camera.replaceChildren(
      ...byZ(scene.items)
        .filter((item) => TYPES.includes(item.type))
        .map((item) => {
          const group = root.createElementNS(SVG, 'g');
          group.setAttribute('class', `board-item${item.id === selected ? ' board-item--selected' : ''}`);
          group.setAttribute('transform', transformOf(item));
          group.setAttribute('tabindex', '0');
          group.setAttribute('role', 'button');
          group.setAttribute('aria-label', labelOf(item));
          group.setAttribute('aria-pressed', String(item.id === selected));
          group.dataset.id = item.id;
          group.append(...shapeOf(item).map(element));
          return group;
        }),
    );
    if (focused) nodeOf(focused)?.focus();
  };
  const select = (id) => {
    selected = id;
    groups().forEach((node) => {
      const on = node.dataset.id === id;
      node.classList.toggle('board-item--selected', on);
      node.setAttribute('aria-pressed', String(on));
    });
  };

  // ---- Saving ----
  let syncTimer = null;
  let asking = false;
  const flush = async () => {
    clearTimer(syncTimer);
    syncTimer = null;
    const result = await server.sync.flush();
    server.announce(result, project?.id);
    const conflict = result.conflicts?.find((item) => item.id === project?.id);
    if (conflict) await resolve(conflict.remote, conflict);
  };
  const send = () => {
    if (!server) return;
    server.sync.changed(project.id);
    clearTimer(syncTimer);
    syncTimer = setTimer(flush, SYNC_DELAY_MS);
  };
  const title = () => titleInput?.value.trim() ?? '';
  const save = ({ force = false } = {}) => {
    if (readOnly || asking) return;
    // An untouched new board does not become a project and does not spend the daily limit.
    if (!project && scene.items.length === 0 && title() === '') return;
    const source = serializeScene(scene);
    if (source.length > SOURCE_MAX) return complain('tooBig');
    /** @type {any} */
    const saved = store.save({
      id: project?.id,
      title: title(),
      notation: 'board',
      kind: 'board',
      source,
      baseRev: project ? (project.rev ?? 0) : undefined,
      force,
    });
    if (saved?.conflict) return resolve(saved.conflict);
    if (REFUSALS.has(saved)) return complain(REFUSALS.get(saved));
    project = saved;
    say(pick(TEXTS.saved, lang));
    params.set('p', project.id);
    view.history.replaceState(null, '', `${view.location.pathname}?${params}`);
    carryQuery();
    send();
  };

  const open = (next) => {
    project = next;
    const parsed = parseScene(project.source);
    readOnly = parsed === null;
    scene = parsed ?? emptyScene();
    selected = null;
    if (titleInput) {
      titleInput.value = project.title;
      titleInput.readOnly = readOnly;
    }
    toolButtons.forEach((button) => (button.disabled = readOnly && button.dataset.tool !== 'hand'));
    if (readOnly) {
      tool = 'hand';
      complain('unreadable');
    }
    applyView();
    render();
    showTool();
  };

  // The other copy (another tab, another device) or this one survives; nothing is overwritten before the answer.
  const resolve = async (theirs, remote = null) => {
    asking = true;
    const gone = remote?.gone;
    const answer = await dialogs.choose(
      pick(gone ? TEXTS.serverGone : TEXTS.conflict, lang),
      gone
        ? [
            { label: pick(TEXTS.revive, lang), value: 'revive' },
            { label: pick(TEXTS.leave, lang), value: 'leave' },
          ]
        : [
            { label: pick(TEXTS.mine, lang), value: 'mine' },
            { label: pick(TEXTS.theirs, lang), value: 'theirs' },
          ],
    );
    asking = false;
    if (answer === 'revive') await server.sync.revive(project.id);
    else if (answer === 'leave') server.sync.release(project.id);
    else if (answer === 'mine') {
      if (remote) server.sync.rebase(project.id, remote.remoteRev);
      save({ force: true });
    } else if (answer === 'theirs') {
      if (remote) server.sync.accept(project.id, theirs, remote.remoteRev);
      open(remote ? store.raw(project.id) : theirs);
    }
  };

  // ---- Tools ----
  const showTool = () => {
    page.dataset.tool = tool;
    toolButtons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.tool === tool)));
  };
  const setTool = (next) => {
    if (readOnly && next !== 'hand') return;
    tool = next;
    showTool();
  };
  const point = (event) => {
    const box = svg.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const centre = () => {
    const box = svg.getBoundingClientRect();
    return { x: box.width / 2, y: box.height / 2 };
  };
  const add = (type, at) => {
    if (scene.items.length >= ITEMS_MAX) return complain('tooMany');
    const where = toBoard(scene.view, at.x, at.y);
    const item = createItem(scene, type, where.x, where.y);
    scene.items.push(item);
    selected = item.id;
    setTool('select');
    render();
    save();
    if (type === 'sticky' || type === 'text') edit(item.id);
    else nodeOf(item.id).focus();
  };

  // ---- Text editing ----
  const place = ({ field, item }) => {
    const { x, y, k } = scene.view;
    Object.assign(field.style, {
      left: `${item.x * k + x}px`,
      top: `${item.y * k + y}px`,
      width: `${item.w * k}px`,
      height: `${item.h * k}px`,
      fontSize: `${FONT_SIZE * k}px`,
    });
  };
  const finishEdit = () => {
    if (!editing) return;
    const { field, item } = editing;
    editing = null;
    const changed = field.value !== item.text;
    item.text = field.value;
    field.remove();
    render();
    if (changed) save();
  };
  const edit = (id) => {
    const item = itemOf(id);
    finishEdit();
    const field = root.createElement('textarea');
    field.className = `board__editor board__editor--${item.type}`;
    field.setAttribute('aria-label', pick(TEXTS.editLabel, lang));
    field.maxLength = TEXT_MAX;
    field.value = item.text;
    editing = { field, item };
    place(editing);
    field.addEventListener('blur', finishEdit);
    field.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' && !(event.key === 'Enter' && (event.ctrlKey || event.metaKey))) return;
      event.preventDefault();
      event.stopPropagation();
      finishEdit();
      nodeOf(id)?.focus();
    });
    svg.parentElement.append(field);
    field.focus();
  };

  // ---- Pointer ----
  let gesture = null;
  let lastTap = null;
  const pointers = new Map();
  const middle = () => {
    const [a, b] = [...pointers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, gap: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
  };
  const down = (event) => {
    if (event.button > 1) return;
    finishEdit();
    const at = point(event);
    pointers.set(event.pointerId, at);
    event.preventDefault();
    svg.setPointerCapture?.(event.pointerId);
    if (pointers.size === 2) {
      gesture = { kind: 'pinch', k: scene.view.k, ...middle() };
      return;
    }
    const id = /** @type {HTMLElement | null} */ (event.target.closest?.('[data-id]'))?.dataset.id;
    const pan = event.button === 1 || spaceHeld || tool === 'hand';
    if (!pan && TYPES.includes(tool)) return add(tool, at);
    if (!pan && id) {
      select(id);
      nodeOf(id).focus();
      const item = itemOf(id);
      gesture = { kind: 'move', item, from: at, x: item.x, y: item.y, moved: false };
    } else {
      if (!pan) select(null);
      gesture = { kind: 'pan', from: at, view: scene.view };
    }
  };
  const move = (event) => {
    if (!pointers.has(event.pointerId)) return;
    const at = point(event);
    pointers.set(event.pointerId, at);
    if (!gesture) return;
    if (gesture.kind === 'pinch') {
      const now = middle();
      const zoomed = zoomView(scene.view, gesture.k * (now.gap / gesture.gap), now.x, now.y);
      scene.view = panView(zoomed, now.x - gesture.x, now.y - gesture.y);
      gesture.x = now.x;
      gesture.y = now.y;
      return applyView();
    }
    const dx = at.x - gesture.from.x;
    const dy = at.y - gesture.from.y;
    if (gesture.kind === 'pan') {
      scene.view = panView(gesture.view, dx, dy);
      return applyView();
    }
    if (readOnly || (!gesture.moved && Math.hypot(dx, dy) < MOVE_SLOP)) return;
    gesture.moved = true;
    moveItem(gesture.item, gesture.x + dx / scene.view.k, gesture.y + dy / scene.view.k);
    nodeOf(gesture.item.id).setAttribute('transform', transformOf(gesture.item));
  };
  const up = (event) => {
    if (!pointers.delete(event.pointerId)) return;
    const ended = gesture;
    gesture = null;
    if (ended?.kind !== 'move') return;
    if (ended.moved) return save();
    // Two taps on one item open its text; a captured pointer gets no dblclick of the item itself.
    if (lastTap?.id === ended.item.id && now() - lastTap.at < DOUBLE_TAP_MS) {
      lastTap = null;
      edit(ended.item.id);
    } else lastTap = { id: ended.item.id, at: now() };
  };
  const wheel = (event) => {
    event.preventDefault();
    if (event.ctrlKey || event.metaKey) {
      const at = point(event);
      scene.view = zoomView(scene.view, scene.view.k * Math.exp(-event.deltaY * WHEEL_SPEED), at.x, at.y);
    } else scene.view = panView(scene.view, -event.deltaX, -event.deltaY);
    applyView();
  };

  const zoom = (factor) => {
    const at = centre();
    scene.view = zoomView(scene.view, scene.view.k * factor, at.x, at.y);
    applyView();
  };
  // Shows all items at once; an empty board goes back to 100%.
  const fit = () => {
    const box = boundsOf(scene.items);
    const size = svg.getBoundingClientRect();
    if (!box || !size.width || !size.height) scene.view = { x: 0, y: 0, k: 1 };
    else {
      const k = Math.min(1, (size.width - 40) / box.w, (size.height - 40) / box.h);
      const zoomed = zoomView({ x: 0, y: 0, k: 1 }, k, 0, 0);
      scene.view = panView(zoomed, size.width / 2 - (box.x + box.w / 2) * zoomed.k, size.height / 2 - (box.y + box.h / 2) * zoomed.k);
    }
    applyView();
  };

  // ---- Keyboard ----
  const typing = (target) => Boolean(target?.closest?.('input, textarea, select, [contenteditable], dialog'));
  const keydown = (event) => {
    if (typing(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code === 'Space') {
      // Space on a button or a link keeps its own meaning.
      if (event.target.closest?.('button, a')) return;
      spaceHeld = true;
      page.dataset.panning = 'ready';
      return event.preventDefault();
    }
    const id = event.target.dataset?.id;
    const next = CODES[event.code] ?? KEYS[event.key?.toLowerCase()];
    if (next) return setTool(next);
    if (event.key === 'Escape') {
      setTool('select');
      return select(null);
    }
    if (event.key === 'Enter') return enter(event, id);
    if (ARROWS[event.key]) arrow(event, id, ARROWS[event.key]);
  };
  const enter = (event, id) => {
    if (id) {
      event.preventDefault();
      select(id);
      edit(id);
    } else if (event.target === svg && TYPES.includes(tool)) add(tool, centre());
  };
  // Arrows move the focused item (by one unit with Shift), or the view when the canvas itself has the focus.
  const arrow = (event, id, [dx, dy]) => {
    if (id && !readOnly) {
      event.preventDefault();
      select(id);
      const item = itemOf(id);
      const step = event.shiftKey ? 1 : STEP;
      moveItem(item, item.x + dx * step, item.y + dy * step);
      nodeOf(id).setAttribute('transform', transformOf(item));
      save();
    } else if (event.target === svg) {
      event.preventDefault();
      scene.view = panView(scene.view, -dx * STEP * 4, -dy * STEP * 4);
      applyView();
    }
  };
  const release = () => {
    spaceHeld = false;
    delete page.dataset.panning;
  };

  // ---- Wiring ----
  const carryQuery = () =>
    page.querySelectorAll('a[hreflang]').forEach((link) => {
      link.setAttribute('href', `${link.getAttribute('href').split('?')[0]}${view.location.search}`);
    });

  svg.addEventListener('pointerdown', down);
  svg.addEventListener('pointermove', move);
  svg.addEventListener('pointerup', up);
  svg.addEventListener('pointercancel', up);
  svg.addEventListener('wheel', wheel, { passive: false });
  // A focused item becomes the selected one, so Tab walks over the items.
  svg.addEventListener('focusin', (event) => {
    const id = /** @type {HTMLElement} */ (event.target).dataset?.id;
    if (id) select(id);
  });
  toolButtons.forEach((button) =>
    button.addEventListener('click', (event) => {
      finishEdit();
      // Pressed with the keyboard, a creation tool puts the item in the middle of the screen at once.
      if (event.detail === 0 && TYPES.includes(button.dataset.tool) && !readOnly) return add(button.dataset.tool, centre());
      setTool(button.dataset.tool);
    }),
  );
  page.querySelector('[data-zoom-in]')?.addEventListener('click', () => zoom(ZOOM_STEP));
  page.querySelector('[data-zoom-out]')?.addEventListener('click', () => zoom(1 / ZOOM_STEP));
  page.querySelector('[data-zoom-fit]')?.addEventListener('click', fit);
  titleInput?.addEventListener('change', () => save());
  root.addEventListener('keydown', keydown);
  root.addEventListener('keyup', (event) => event.code === 'Space' && release());
  view.addEventListener('blur', release);
  view.addEventListener('pagehide', () => {
    finishEdit();
    if (syncTimer !== null) flush();
  });
  if (server) view.addEventListener('online', flush);

  const wanted = params.get('p');
  const load = () => {
    const found = store.get(wanted);
    // A diagram is edited as text.
    if (found && found.kind !== 'board') return go(`editor.html?p=${encodeURIComponent(found.id)}`);
    if (found) open(found);
    return found;
  };
  // Opens the board of the address; one of a server account may arrive with the first pull.
  const start = () => {
    const found = wanted ? load() : null;
    const missing = () => complain('notFound');
    if (!server) {
      if (wanted && !found) missing();
      return undefined;
    }
    return server.ready(project?.id).then(() => {
      if (wanted && !found && !project && !load()) missing();
    });
  };
  applyView();
  showTool();
  carryQuery();
  const ready = start();

  return { scene: () => scene, project: () => project, setTool, tool: () => tool, fit, ready };
};
