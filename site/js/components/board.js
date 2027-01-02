// The page of a board (site/app/board.html): an endless canvas with sticky notes, texts and shapes. The address ?p=<id> opens a saved board,
// without it a new one is started; it becomes a project with the first change. Every change is written into the browser at once, the server
// (for an account of the server) hears about it a moment later.
import { byZ, editorStyle, overlayNodes, shapeOf, transformOf } from '../board/draw.js';
import { createHistory } from '../board/history.js';
import { ARROWS, shortcutOf, toolOf, turnOf } from '../board/keys.js';
import {
  angleToward,
  boundsOf,
  createItem,
  emptyScene,
  fitView,
  idsInRect,
  ITEMS_MAX,
  moveItem,
  normalizeAngle,
  panView,
  parseScene,
  resizeFrame,
  serializeScene,
  SOURCE_MAX,
  TEXT_MAX,
  toBoard,
  TYPES,
  wheelPixels,
  zoomView,
} from '../board/scene.js';
import { createInserter } from '../board/insert.js';
import { question, REFUSALS, TEXTS } from '../board/texts.js';
import { canvasOf, storeOf } from '../board/page.js';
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
  let selected = [];
  let editing = null;
  let spaceHeld = false;

  const say = (text) => status && (status.textContent = text);
  const complain = (key) => {
    say(pick(TEXTS[key], lang));
    notify(root, pick(TEXTS[key], lang), 'error');
  };
  const history = createHistory();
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
          group.setAttribute('class', `board-item${selected.includes(item.id) ? ' board-item--selected' : ''}`);
          group.setAttribute('transform', transformOf(item));
          group.setAttribute('tabindex', '0');
          group.setAttribute('role', 'button');
          group.setAttribute('aria-label', labelOf(item));
          group.setAttribute('aria-pressed', String(selected.includes(item.id)));
          group.dataset.id = item.id;
          group.append(...shapeOf(item).map(element));
          return group;
        }),
    );
    overlay();
    if (focused) nodeOf(focused)?.focus();
  };
  // The frame with the handles round a single selected item: the corner resizes, the knob above turns. Sized in screen pixels.
  const overlay = () => {
    camera.querySelector('[data-board-overlay]')?.remove();
    const item = selected.length === 1 && !readOnly ? itemOf(selected[0]) : null;
    if (!item) return;
    const group = element({ tag: 'g', attrs: { class: 'board-overlay', 'data-board-overlay': '', transform: transformOf(item) } });
    group.append(...overlayNodes(item, scene.view.k).map(element));
    camera.append(group);
  };
  const buttons = () => {
    page.querySelector('[data-undo]')?.toggleAttribute('disabled', history.size().undo === 0 || readOnly);
    page.querySelector('[data-redo]')?.toggleAttribute('disabled', history.size().redo === 0 || readOnly);
    page.querySelector('[data-delete]')?.toggleAttribute('disabled', selected.length === 0 || readOnly);
  };
  const setSelection = (ids) => {
    selected = ids;
    groups().forEach((node) => {
      const on = selected.includes(node.dataset.id);
      node.classList.toggle('board-item--selected', on);
      node.setAttribute('aria-pressed', String(on));
    });
    overlay();
    buttons();
  };
  const select = (id) => setSelection(id === null ? [] : [id]);
  // The state before a change, for undo.
  const snapshot = () => JSON.stringify(scene.items);
  const remember = () => {
    history.record(snapshot());
    buttons();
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
    selected = [];
    history.clear();
    if (titleInput) {
      titleInput.value = project.title;
      titleInput.readOnly = readOnly;
    }
    toolButtons.forEach((button) => (button.disabled = readOnly && button.dataset.tool !== 'hand'));
    page.querySelector('[data-insert-diagram]')?.toggleAttribute('disabled', readOnly);
    if (readOnly) {
      tool = 'hand';
      complain('unreadable');
    }
    applyView();
    render();
    showTool();
    buttons();
  };

  // The other copy (another tab, another device) or this one survives; nothing is overwritten before the answer.
  const resolve = async (theirs, remote = null) => {
    asking = true;
    const gone = remote?.gone;
    const answer = await dialogs.choose(...question(gone, lang));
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
  const add = (type, at, extra) => {
    if (scene.items.length >= ITEMS_MAX) return complain('tooMany');
    const where = toBoard(scene.view, at.x, at.y);
    const item = createItem(scene, type, where.x, where.y, extra);
    remember();
    scene.items.push(item);
    selected = [item.id];
    setTool('select');
    render();
    buttons();
    save();
    if (type === 'sticky' || type === 'text') edit(item.id);
    else nodeOf(item.id).focus();
  };

  // ---- Text editing ----
  const place = ({ field, item }) => {
    Object.assign(field.style, editorStyle(item, scene.view));
  };
  const finishEdit = () => {
    if (!editing) return;
    const { field, item } = editing;
    editing = null;
    const changed = field.value !== item.text;
    if (changed) remember();
    item.text = field.value;
    field.remove();
    render();
    if (changed) save();
  };
  const edit = (id) => {
    const item = itemOf(id);
    finishEdit();
    if (item.type === 'diagram') return;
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
    const handle = /** @type {HTMLElement | null} */ (event.target.closest?.('[data-handle]'))?.dataset.handle;
    if (!pan && handle) {
      const { x, y, w, h, rot } = itemOf(selected[0]);
      gesture = { kind: handle, item: itemOf(selected[0]), from: at, start: { x, y, w, h, rot }, moved: false };
      return;
    }
    if (!pan && TYPES.includes(tool)) return add(tool, at);
    gesture = press(event, at, id, pan);
  };
  // What a press on the canvas starts: a move of the selection, a frame, or a move of the view.
  const press = (event, at, id, pan) => {
    if (!pan && id && event.shiftKey) {
      // Shift adds an item to the selection or takes it away.
      setSelection(selected.includes(id) ? selected.filter((one) => one !== id) : [...selected, id]);
      return null;
    }
    if (!pan && id) {
      if (!selected.includes(id)) select(id);
      nodeOf(id).focus();
      const item = itemOf(id);
      return { kind: 'move', item, from: at, starts: selected.map((one) => ({ item: itemOf(one), x: itemOf(one).x, y: itemOf(one).y })), moved: false };
    }
    if (!pan && event.shiftKey) {
      // Shift and a drag over the empty canvas draws a frame; the items it touches are selected.
      const rect = root.createElementNS(SVG, 'rect');
      rect.setAttribute('class', 'board-marquee');
      svg.append(rect);
      return { kind: 'marquee', from: at, rect, base: selected };
    }
    if (!pan) select(null);
    return { kind: 'pan', from: at, view: scene.view };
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
    if (gesture.kind === 'marquee') return sweep(gesture, at);
    if (readOnly || (!gesture.moved && Math.hypot(dx, dy) < MOVE_SLOP)) return;
    if (!gesture.moved) remember();
    gesture.moved = true;
    const { k } = scene.view;
    if (gesture.kind === 'resize') {
      Object.assign(gesture.item, resizeFrame(gesture.start, dx / k, dy / k));
      return redraw(gesture.item);
    }
    if (gesture.kind === 'rotate') {
      const to = toBoard(scene.view, at.x, at.y);
      gesture.item.rot = angleToward(gesture.item, to.x, to.y, event.shiftKey);
      return redraw(gesture.item);
    }
    gesture.starts.forEach(({ item, x, y }) => {
      moveItem(item, x + dx / k, y + dy / k);
      nodeOf(item.id).setAttribute('transform', transformOf(item));
    });
    overlay();
  };
  // The frame follows the pointer; the selection is the old one with the items under the frame.
  const sweep = (swept, at) => {
    const x = Math.min(at.x, swept.from.x);
    const y = Math.min(at.y, swept.from.y);
    Object.entries({ x, y, width: Math.abs(at.x - swept.from.x), height: Math.abs(at.y - swept.from.y) }).forEach(([name, value]) =>
      swept.rect.setAttribute(name, String(value)),
    );
    const a = toBoard(scene.view, at.x, at.y);
    const b = toBoard(scene.view, swept.from.x, swept.from.y);
    setSelection([...new Set([...swept.base, ...idsInRect(scene.items, { x1: a.x, y1: a.y, x2: b.x, y2: b.y })])]);
  };
  // One item drawn again after a resize or a turn.
  const redraw = (item) => {
    const node = nodeOf(item.id);
    node.setAttribute('transform', transformOf(item));
    node.replaceChildren(...shapeOf(item).map(element));
    overlay();
  };
  const up = (event) => {
    if (!pointers.delete(event.pointerId)) return;
    const ended = gesture;
    gesture = null;
    if (ended?.kind === 'marquee') return ended.rect.remove();
    if (ended?.kind === 'resize' || ended?.kind === 'rotate') return ended.moved ? save() : undefined;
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
    const [dx, dy] = [wheelPixels(event.deltaX, event.deltaMode), wheelPixels(event.deltaY, event.deltaMode)];
    if (event.ctrlKey || event.metaKey) {
      const at = point(event);
      scene.view = zoomView(scene.view, scene.view.k * Math.exp(-dy * WHEEL_SPEED), at.x, at.y);
    } else scene.view = panView(scene.view, -dx, -dy);
    applyView();
  };

  const zoom = (factor) => {
    const at = centre();
    scene.view = zoomView(scene.view, scene.view.k * factor, at.x, at.y);
    applyView();
  };
  // Shows all items at once; an empty board goes back to 100%.
  const fit = () => {
    scene.view = fitView(boundsOf(scene.items), svg.getBoundingClientRect());
    applyView();
  };

  // ---- Keyboard ----
  const typing = (target) => Boolean(target?.closest?.('input, textarea, select, [contenteditable], dialog'));
  const keydown = (event) => {
    if (typing(event.target)) return;
    if (event.ctrlKey || event.metaKey) return shortcut(event);
    if (event.altKey) return ARROWS[event.key] && resize(event, ARROWS[event.key]);
    if (event.code === 'Space') {
      // Space on a button or a link keeps its own meaning.
      if (event.target.closest?.('button, a')) return;
      spaceHeld = true;
      page.dataset.panning = 'ready';
      return event.preventDefault();
    }
    plain(event);
  };
  const plain = (event) => {
    const id = event.target.dataset?.id;
    const next = toolOf(event);
    if (next) return setTool(next);
    if (event.key === 'Escape') {
      setTool('select');
      return select(null);
    }
    if (event.key === 'Enter') return enter(event, id);
    if (event.key === 'Delete' || event.key === 'Backspace') return remove(event);
    const turn = turnOf(event);
    if (turn) return turnBy(event, turn);
    if (ARROWS[event.key]) arrow(event, id, ARROWS[event.key]);
  };
  const shortcut = (event) => {
    const action = shortcutOf(event);
    if (!action) return;
    event.preventDefault();
    if (action === 'all') return setSelection(scene.items.filter((item) => TYPES.includes(item.type)).map((item) => item.id));
    if (action === 'undo' && !event.shiftKey) return undo();
    redo();
  };
  // Undo and redo swap the items for a saved copy; the view stays where the user left it.
  const restore = (items) => {
    scene.items = JSON.parse(items);
    selected = selected.filter((id) => itemOf(id));
    render();
    buttons();
    save();
  };
  const undo = () => {
    const back = readOnly ? null : history.undo(snapshot());
    if (back !== null) restore(back);
  };
  const redo = () => {
    const forward = readOnly ? null : history.redo(snapshot());
    if (forward !== null) restore(forward);
  };
  const remove = (event) => {
    event?.preventDefault();
    if (readOnly || selected.length === 0) return;
    remember();
    scene.items = scene.items.filter((item) => !selected.includes(item.id));
    selected = [];
    render();
    buttons();
    svg.focus();
    save();
  };
  // Alt and arrows change the size of the selected item, with Shift by one unit.
  const resize = (event, [dx, dy]) => {
    const item = selected.length === 1 ? itemOf(selected[0]) : null;
    if (!item || readOnly) return;
    event.preventDefault();
    remember();
    const step = event.shiftKey ? 1 : STEP;
    Object.assign(item, resizeFrame(item, dx * step, dy * step));
    redraw(item);
    save();
  };
  const turnBy = (event, degrees) => {
    if (readOnly || selected.length === 0) return;
    event.preventDefault();
    remember();
    selected.forEach((id) => {
      const item = itemOf(id);
      item.rot = normalizeAngle(item.rot + degrees);
      redraw(item);
    });
    save();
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
      if (!selected.includes(id)) select(id);
      remember();
      const step = event.shiftKey ? 1 : STEP;
      selected.forEach((one) => {
        const item = itemOf(one);
        moveItem(item, item.x + dx * step, item.y + dy * step);
        nodeOf(one).setAttribute('transform', transformOf(item));
      });
      overlay();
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
    if (id && !selected.includes(id)) select(id);
  });
  toolButtons.forEach((button) =>
    button.addEventListener('click', (event) => {
      finishEdit();
      // Pressed with the keyboard, a creation tool puts the item in the middle of the screen at once.
      if (event.detail === 0 && TYPES.includes(button.dataset.tool) && !readOnly) return add(button.dataset.tool, centre());
      setTool(button.dataset.tool);
    }),
  );
  const clicks = /** @type {[string, () => void][]} */ ([
    ['[data-undo]', undo],
    ['[data-redo]', redo],
    ['[data-delete]', () => remove()],
    ['[data-insert-diagram]', createInserter({ store, dialogs, lang, complain, finishEdit, put: (extra) => add('diagram', centre(), extra) })],
  ]);
  clicks.forEach(([selector, run]) => page.querySelector(selector)?.addEventListener('click', run));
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

  buttons();
  return { scene: () => scene, selection: () => selected, project: () => project, setTool, tool: () => tool, fit, ready };
};
