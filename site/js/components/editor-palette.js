// @ts-nocheck -- type-check debt: remove this line when the file passes npm run typecheck
import { readCode, revealLine, showCode } from './code-lines.js';
import { notify } from './toast.js';
import { openBoardField } from './board-field.js';
import { initEdgeSelection } from './editor-edges.js';
import { pointInDrawing } from './canvas-drag.js';
import { parseDiagram } from '../notations/index.js';
import { addElement, connectElements, gate, glyphFor, labelOf, linksFor, paletteFor, removeElement, renameElement, renameId } from '../utils/palette.js';
import { setNodePosition } from '../utils/node-position.js';
import { arrangeCode } from '../utils/node-align.js';
import { copyElement } from '../utils/node-copy.js';
import { neighbour, removeNodes } from '../utils/node-group.js';
import { initCanvasBand } from './canvas-band.js';
import { languageIndex, pageLanguage } from '../utils/lang.js';

const TEXTS = {
  heading: { ru: 'Элементы', en: 'Elements' },
  hint: { ru: 'Перетащите элемент на доску или нажмите на него.', en: 'Drag an element onto the board or press it.' },
  connect: { ru: 'Соединить', en: 'Connect' },
  linkKind: { ru: 'Тип связи', en: 'Link type' },
  added: { ru: 'Добавлено: {id}.', en: 'Added: {id}.' },
  refused: { ru: 'Не добавлено: {reason}', en: 'Not added: {reason}' },
  pickFrom: { ru: 'Выберите блок, из которого идёт связь.', en: 'Pick the block the link starts from.' },
  pickTo: { ru: 'Теперь выберите блок, в который идёт связь ({from} →).', en: 'Now pick the block the link goes to ({from} →).' },
  linked: { ru: 'Связь {from} → {to} добавлена.', en: 'The link {from} → {to} is added.' },
  refusedLink: { ru: 'Связь {from} → {to} отклонена: {reason}', en: 'The link {from} → {to} is refused: {reason}' },
  selfLink: { ru: 'Блок нельзя соединить с самим собой: выберите другой блок.', en: 'A block cannot be linked to itself: pick another block.' },
  cancelled: { ru: 'Соединение отменено.', en: 'Connecting is cancelled.' },
  remove: { ru: 'Удалить выбранный', en: 'Delete the selected' },
  picked: {
    ru: 'Выбран блок {id}. Delete или кнопка «Удалить выбранный» уберёт его вместе со связями.',
    en: 'Block {id} is selected. Delete or the button removes it with its links.',
  },
  removed: { ru: 'Удалено: {id}, связей: {links}.', en: 'Removed: {id}, links: {links}.' },
  blockedRoot: {
    ru: 'Корень {id} не удалён: сначала удалите темы ({ids}) или оставьте корень.',
    en: 'The root {id} is kept: delete the topics ({ids}) first or keep the root.',
  },
  blockedParent: {
    ru: 'Сущность {id} не удалена: от неё зависят другие сущности ({ids}). Сначала удалите их.',
    en: 'The entity {id} is kept: other entities depend on it ({ids}). Delete them first.',
  },
  nothingPicked: { ru: 'Сначала нажмите на блок на доске.', en: 'Press a block on the board first.' },
  add: { ru: 'Добавить элемент', en: 'Add an element' },
  addShort: { ru: 'Элемент', en: 'Element' },
  edit: { ru: 'Переименовать выбранный (двойной щелчок по блоку)', en: 'Rename the selected (double-click a block)' },
  badName: {
    ru: 'Имя «{name}» не принято: нужен идентификатор без пробелов, которого ещё нет в коде.',
    en: 'The name "{name}" is refused: it must be an identifier without spaces that the code does not use yet.',
  },
  renamed: { ru: 'Подпись элемента {id} изменена.', en: 'The label of {id} is changed.' },
  label: { ru: 'Новая подпись', en: 'New label' },
  multi: { ru: 'Выбрано блоков: {count}. Выравнивание доступно при двух и более.', en: 'Blocks selected: {count}. Align works with two or more.' },
  arranged: { ru: 'Блоки выровнены: {count}.', en: 'Blocks arranged: {count}.' },
  notArranged: { ru: 'Выберите блоки с Shift (для распределения нужно три).', en: 'Shift-click blocks first (spreading needs three).' },
  'align-x': { ru: 'Выровнять по вертикали', en: 'Align on a vertical line' },
  'align-y': { ru: 'Выровнять по горизонтали', en: 'Align on a horizontal line' },
  'spread-x': { ru: 'Распределить по горизонтали', en: 'Spread horizontally' },
  'spread-y': { ru: 'Распределить по вертикали', en: 'Spread vertically' },
  copied: { ru: 'Скопирован блок {id}. Ctrl+V вставит копию.', en: 'Block {id} is copied. Ctrl+V pastes a copy.' },
  pasted: { ru: 'Вставлена копия блока {from}: {id}.', en: 'A copy of {from} is pasted: {id}.' },
  groupRemoved: { ru: 'Удалено блоков: {count}, связей: {links}.', en: 'Removed blocks: {count}, links: {links}.' },
  groupKept: { ru: ' Оставлены, так как от них зависят другие: {ids}.', en: ' Kept because others depend on them: {ids}.' },
  noNeighbour: { ru: 'В эту сторону блоков нет.', en: 'No block in that direction.' },
  nothingCopied: { ru: 'Сначала скопируйте блок: выберите его и нажмите Ctrl+C.', en: 'Copy a block first: select it and press Ctrl+C.' },
};
// The ways to link blocks have short technical names; the list shows a plain phrase and keeps the name as a tooltip.
const LINK_WORDS = {
  'output → input': { ru: 'Результат → вход (что получает следующий блок)', en: 'Output → input (what the next block receives)' },
  'output → control': { ru: 'Результат → управление (правило для следующего блока)', en: 'Output → control (a rule for the next block)' },
  'output → mechanism': { ru: 'Результат → исполнитель (кто выполняет следующий блок)', en: 'Output → mechanism (who performs the next block)' },
};
const ICONS = {
  add: '<path d="M10 4v12M4 10h12"/>',
  connect: '<circle cx="5" cy="14" r="2.2"/><circle cx="15" cy="6" r="2.2"/><path d="M6.7 12.5l6.6-5"/>',
  edit: '<path d="M4 16l1-4 9-9 3 3-9 9z"/><path d="M12 5l3 3"/>',
  remove: '<path d="M4 6h12M8 6V4h4v2M6 6l1 10h6l1-10M9 9v4M11 9v4"/>',
};
const icon = (paths) =>
  `<svg class="icon" aria-hidden="true" focusable="false" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
const NODE = '.notation__node[data-id]';
const MOVE_TO_DRAG = 4;
const NEW_WIDTH = 100;
const NEW_HEIGHT = 60;
const MAX_NUDGES = 8;
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

// The elements the user can put on the board by hand: drag an item of the palette onto the drawing, or press it.
// The Connect mode joins two blocks. Every change passes the strict gate: the notation must not report a new error.
export const initEditorPalette = ({ root = document } = {}) => {
  const page = root.querySelector('.app-page--editor');
  const toolbar = page?.querySelector('.editor-toolbar__row');
  const codeLines = page?.querySelector('.code__lines');
  const remote = page?.querySelector('.canvas__remote');
  if (!toolbar || !codeLines || !remote) return null;
  const view = root.defaultView;
  const lang = pageLanguage(root);
  const t = (key, params = {}) => TEXTS[key][lang].replace(/\{(\w+)\}/g, (_, name) => params[name]);
  const el = (tag, className, text) => {
    const node = root.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  // The tools sit in the toolbar, as in a drawing tool: add (a menu of shapes to press or drag), connect, rename, delete.
  const tool = (className, label, paths, text) => {
    const node = el('button', `button button--icon board-tools__button ${className}`);
    node.type = 'button';
    node.setAttribute('aria-label', label);
    node.dataset.tip = label;
    node.innerHTML = icon(paths) + (text ? `<span class="board-tools__text">${text}</span>` : '');
    return node;
  };
  const group = el('div', 'editor-toolbar__group board-tools');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', t('heading'));
  const addButton = tool('board-tools__add', t('add'), ICONS.add, t('addShort'));
  addButton.setAttribute('aria-haspopup', 'true');
  addButton.setAttribute('aria-expanded', 'false');
  const pop = el('div', 'board-tools__pop');
  pop.hidden = true;
  const hint = el('p', 'palette__hint', t('hint'));
  const list = el('ul', 'palette');
  pop.append(hint, list);
  const connectRow = el('div', 'palette__connect');
  const mode = tool('palette__mode', t('connect'), ICONS.connect);
  mode.setAttribute('aria-pressed', 'false');
  const linkSelect = el('select', 'settings-row__select palette__link');
  linkSelect.setAttribute('aria-label', t('linkKind'));
  connectRow.append(mode, linkSelect);
  const editButton = tool('palette__edit', t('edit'), ICONS.edit);
  const removeButton = tool('palette__remove', t('remove'), ICONS.remove);
  [editButton, removeButton].forEach((node) => node.setAttribute('aria-disabled', 'true'));
  const message = el('p', 'palette__message');
  message.setAttribute('role', 'status');
  message.setAttribute('aria-live', 'polite');
  const ARRANGE = {
    'align-x': '<path d="M10 3v14M5 6h10M7 12h6"/>',
    'align-y': '<path d="M3 10h14M6 5v10M12 7v6"/>',
    'spread-x': '<path d="M3 4v12M17 4v12M10 7v6"/>',
    'spread-y': '<path d="M4 3h12M4 17h12M7 10h6"/>',
  };
  const arrangeButtons = Object.keys(ARRANGE).map((name) => {
    const button = tool(`palette__arrange palette__arrange--${name}`, t(name), ARRANGE[name]);
    button.dataset.mode = name;
    button.setAttribute('aria-disabled', 'true');
    return button;
  });
  group.append(addButton, pop, connectRow, editButton, removeButton, ...arrangeButtons);
  const host = page.querySelector('[data-board-tools]');
  const saveButton = toolbar.querySelector('[data-action="save"]');
  if (host) host.append(group);
  else saveButton.after(group);
  // On a phone the menu is closed, and in the "Canvas" view the tools "Add an element" and "Connect" are the main work: they
  // stay in the toolbar there, in every other case they sit in the menu.
  const narrow = view.matchMedia?.('(max-width: 575px) and (not ((orientation: landscape) and (max-height: 500px)))');
  const board = page.querySelector('.editor-main');
  const place = () => {
    if (narrow.matches && board.dataset.view === 'canvas') saveButton.after(group);
    else host.append(group);
  };
  if (host && narrow && board) {
    narrow.addEventListener('change', place);
    new view.MutationObserver(place).observe(board, { attributes: true, attributeFilter: ['data-view'] });
    place();
  }
  remote.parentElement.append(message);

  const closePop = () => {
    // A keyboard user who chose a shape (or pressed Escape) in the list keeps the focus: it goes back to the Add button, not to the page.
    const inside = pop.contains(root.activeElement);
    pop.hidden = true;
    if (inside) addButton.focus();
    addButton.setAttribute('aria-expanded', 'false');
  };
  addButton.addEventListener('click', () => {
    pop.hidden = !pop.hidden;
    addButton.setAttribute('aria-expanded', String(!pop.hidden));
  });
  root.addEventListener('pointerdown', (event) => {
    if (!pop.hidden && !group.contains(event.target)) closePop();
  });
  group.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closePop();
  });

  const code = () => readCode(codeLines);
  const write = (text) => {
    showCode(root, codeLines, text);
    page.dispatchEvent(new view.CustomEvent('dslkit:run', { bubbles: true }));
  };
  const say = (text) => {
    message.textContent = text;
    // The hint that repeats the instruction is not an answer to an action, the others are.
    if (text !== t('hint')) notify(root, text);
    return text;
  };

  let notation = null;
  let items = [];
  let links = [];
  const refresh = () => {
    const key = parseDiagram(code()).notation ?? 'idef0';
    if (key === notation) return notation;
    notation = key;
    items = paletteFor(key, lang);
    links = linksFor(key);
    list.replaceChildren(
      ...items.map((item, index) => {
        const li = el('li');
        const button = el('button', 'button button--ghost palette__item');
        button.type = 'button';
        button.innerHTML = icon(glyphFor(item.keyword));
        button.append(el('span', 'palette__name', item.label[languageIndex(lang)]));
        button.dataset.index = String(index);
        button.dataset.keyword = item.keyword;
        li.append(button);
        return li;
      }),
    );
    linkSelect.replaceChildren(
      ...links.map((link, index) => {
        const option = el('option', '', LINK_WORDS[link.id] ? LINK_WORDS[link.id][lang] : link.id);
        option.title = link.id;
        option.value = String(index);
        return option;
      }),
    );
    connectRow.hidden = links.length === 0;
    return notation;
  };

  // A block put on the board by hand must not make the others jump: before it comes, every block keeps the place where it stands now.
  const freeze = (text) =>
    [...remote.querySelectorAll(NODE)].reduce((current, node) => {
      const { id, cx, cy } = node.dataset;
      return (cx !== undefined && setNodePosition(current, id, Number(cx), Number(cy))) || current;
    }, text);

  const add = (index, at) => {
    const item = items[index];
    const before = at ? freeze(code()) : code();
    const result = addElement(before, notation, item, at);
    const verdict = gate(before, result.code, lang);
    if (!verdict.ok) return say(t('refused', { reason: verdict.message }));
    write(result.code);
    return say(t('added', { id: result.id }));
  };

  // Press: the item is added without a place, the layout puts it.
  let justDragged = false;
  list.addEventListener('click', (event) => {
    const button = event.target.closest('.palette__item');
    if (!button) return;
    if (justDragged) {
      justDragged = false;
      return;
    }
    closePop();
    add(Number(button.dataset.index), null);
  });

  // A block dropped onto another block would hide under it, so the new one moves down to the first free place.
  // The size of a new block is taken as about 200 by 120 units of the drawing, whatever the zoom is.
  const freeSpot = (svg, x, y) => {
    const box = svg.getBoundingClientRect();
    const scale = box.width / Number((svg.getAttribute('viewBox') ?? '').split(/\s+/)[2] || box.width);
    const halfWidth = NEW_WIDTH * scale;
    const halfHeight = NEW_HEIGHT * scale;
    const rects = [...remote.querySelectorAll(NODE)].map((node) => node.getBoundingClientRect()).filter((rect) => rect.width > 0);
    const hit = (py) =>
      rects.find((rect) => x >= rect.left - halfWidth && x <= rect.right + halfWidth && py >= rect.top - halfHeight && py <= rect.bottom + halfHeight);
    let at = y;
    for (let tries = 0; tries < MAX_NUDGES && hit(at); tries += 1) {
      const lowest = Math.max(
        ...rects
          .filter((rect) => at >= rect.top - halfHeight && at <= rect.bottom + halfHeight && x >= rect.left - halfWidth && x <= rect.right + halfWidth)
          .map((rect) => rect.bottom),
      );
      at = lowest + halfHeight + 1;
    }
    return { x, y: Math.min(at, box.bottom - halfHeight) };
  };

  // Drag: the item follows the pointer and is dropped on the drawing at the place where the pointer is released.
  let drag = null;
  list.addEventListener('pointerdown', (event) => {
    const button = event.target.closest('.palette__item');
    if (!button || event.button > 0) return;
    drag = { index: Number(button.dataset.index), x: event.clientX, y: event.clientY, ghost: null, label: button.textContent };
  });
  root.addEventListener('pointermove', (event) => {
    if (!drag) return;
    if (!drag.ghost && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) >= MOVE_TO_DRAG) {
      drag.ghost = el('div', 'palette__ghost', drag.label);
      root.body.append(drag.ghost);
      closePop();
    }
    if (drag.ghost) {
      drag.ghost.style.left = `${event.clientX + 8}px`;
      drag.ghost.style.top = `${event.clientY + 8}px`;
    }
  });
  const inside = (svg, x, y) => {
    const rect = svg.getBoundingClientRect();
    return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
  };
  root.addEventListener('pointerup', (event) => {
    if (!drag) return;
    const { index, ghost } = drag;
    drag = null;
    if (!ghost) return;
    ghost.remove();
    justDragged = true;
    const svg = remote.querySelector('svg');
    if (svg && inside(svg, event.clientX, event.clientY)) {
      const spot = freeSpot(svg, event.clientX, event.clientY);
      add(index, pointInDrawing(svg, spot.x, spot.y));
    } else say(t('hint'));
  });
  root.addEventListener('pointercancel', () => {
    drag?.ghost?.remove();
    drag = null;
  });

  // Connect: pick the block the link starts from, then the block it goes to.
  let from = null;
  const clearSelection = () => remote.querySelectorAll('.notation__node--selected').forEach((node) => node.classList.remove('notation__node--selected'));
  const stopConnect = () => {
    from = null;
    clearSelection();
    mode.setAttribute('aria-pressed', 'false');
    remote.classList.remove('canvas__remote--connect');
  };
  mode.addEventListener('click', () => {
    if (mode.getAttribute('aria-pressed') === 'true') {
      stopConnect();
      say(t('cancelled'));
      return;
    }
    mode.setAttribute('aria-pressed', 'true');
    remote.classList.add('canvas__remote--connect');
    say(t('pickFrom'));
  });
  const pick = (node) => {
    const id = node.dataset.id;
    if (from === null) {
      from = id;
      clearSelection();
      node.classList.add('notation__node--selected');
      return say(t('pickTo', { from: id }));
    }
    if (from === id) return say(t('selfLink'));
    const start = from;
    stopConnect();
    mode.setAttribute('aria-pressed', 'true');
    remote.classList.add('canvas__remote--connect');
    const before = code();
    const after = connectElements(before, links[Number(linkSelect.value) || 0], start, id, lang);
    const verdict = gate(before, after, lang);
    if (!verdict.ok) return say(t('refusedLink', { from: start, to: id, reason: verdict.message }));
    write(after);
    return say(t('linked', { from: start, to: id }));
  };
  // The capture listener runs before the dragging of blocks, so in the Connect mode a press picks a block and does not move it.
  const connecting = () => mode.getAttribute('aria-pressed') === 'true';
  remote.addEventListener(
    'pointerdown',
    (event) => {
      const node = event.target.closest?.(NODE);
      if (!connecting() || !node) return;
      event.stopImmediatePropagation();
      event.preventDefault();
      pick(node);
    },
    true,
  );
  remote.addEventListener(
    'keydown',
    (event) => {
      const node = event.target.closest?.(NODE);
      if (connecting() && node && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        pick(node);
      }
    },
    true,
  );
  page.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && connecting()) {
      stopConnect();
      say(t('cancelled'));
    }
  });

  // Delete: a block pressed on the board is selected, Delete or the button removes it with the links that touch it.
  let picked = null;
  const enableTools = (on) => [editButton, removeButton].forEach((node) => node.setAttribute('aria-disabled', String(!on)));
  const markPicked = () => {
    remote.querySelectorAll('.notation__node--picked').forEach((node) => node.classList.remove('notation__node--picked'));
    const found = [...remote.querySelectorAll(NODE)].find((node) => node.dataset.id === picked);
    found?.classList.add('notation__node--picked');
    if (!found) picked = null;
    enableTools(Boolean(found));
    // The properties panel shows the block that is selected here: the selection has one owner, this module.
    page.dispatchEvent(new view.CustomEvent('dslkit:pick', { bubbles: true, detail: { id: picked } }));
  };
  const removeSelected = (id) => {
    if (id === null) return say(t('nothingPicked'));
    const result = removeElement(code(), id);
    if (result === null) {
      picked = null;
      return say(t('nothingPicked'));
    }
    if (result.blocked) return say(t(result.blocked === 'root' ? 'blockedRoot' : 'blockedParent', { id, ids: result.ids.join(', ') }));
    picked = null;
    write(result.code);
    return say(t('removed', { id: result.removed.join(', '), links: result.links }));
  };
  // Shift+click adds blocks to a group; the group is aligned or spread by the buttons of the toolbar.
  const chosen = new Set();
  const markGroup = () => {
    remote.querySelectorAll(NODE).forEach((node) => node.classList.toggle('notation__node--picked', chosen.has(node.dataset.id)));
    arrangeButtons.forEach((button) => button.setAttribute('aria-disabled', String(chosen.size < (button.dataset.mode.startsWith('spread') ? 3 : 2))));
    if (chosen.size > 1) enableTools(true);
  };
  // Delete takes the whole group with the links in one write, so one Undo brings it back.
  const removeGroup = () => {
    const result = removeNodes(code(), [...chosen]);
    if (result === null) return say(t('nothingPicked'));
    write(result.code);
    const kept = result.kept.length > 0 ? t('groupKept', { ids: result.kept.join(', ') }) : '';
    return say(t('groupRemoved', { count: result.removed.length, links: result.links }) + kept);
  };
  const chooseMany = (ids) => {
    ids.forEach((id) => chosen.add(id));
    picked = null;
    markPicked();
    markGroup();
    return say(t('multi', { count: chosen.size }));
  };
  const arrange = (mode) => {
    const nodes = [...remote.querySelectorAll(NODE)]
      .filter((node) => chosen.has(node.dataset.id) && node.dataset.cx !== undefined)
      .map((node) => ({ id: node.dataset.id, cx: Number(node.dataset.cx), cy: Number(node.dataset.cy) }));
    const before = freeze(code());
    const after = arrangeCode(before, nodes, mode);
    if (after === null) return say(t('notArranged'));
    write(after);
    return say(t('arranged', { count: nodes.length }));
  };
  arrangeButtons.forEach((button) => button.addEventListener('click', () => arrange(button.dataset.mode)));
  // A link and a block are never selected at the same time.
  const edges = initEdgeSelection({
    root,
    remote,
    codeLines,
    lang,
    write,
    say,
    connecting,
    onSelect: () => {
      picked = null;
      chosen.clear();
      markPicked();
      markGroup();
      enableTools(true);
    },
  });
  // Shift and a drag over an empty place add the blocks the frame touches to the group (canvas-band.js).
  initCanvasBand({
    root,
    remote,
    connecting,
    onBand: (ids) => {
      edges.clear();
      if (picked !== null) chosen.add(picked);
      chooseMany(ids);
    },
  });
  remote.addEventListener('click', (event) => {
    if (connecting()) return;
    const link = event.target.closest('.notation__edge-hit');
    if (link) return edges.select(link);
    edges.clear();
    const node = event.target.closest(NODE);
    if (node && event.shiftKey) {
      const id = node.dataset.id;
      if (picked !== null) chosen.add(picked);
      if (chosen.has(id)) chosen.delete(id);
      else chosen.add(id);
      return chooseMany([]);
    }
    chosen.clear();
    arrangeButtons.forEach((button) => button.setAttribute('aria-disabled', 'true'));
    picked = node ? node.dataset.id : null;
    markPicked();
    if (node) {
      // The keyboard goes to the pressed block, otherwise Delete would still act on the code field the user was typing in.
      node.focus({ preventScroll: true });
      // The line of the block is marked in the code (the way from the picture to the text).
      revealLine(codeLines, Number(node.dataset.line));
      say(t('picked', { id: picked }));
    }
  });
  // Shift+arrow adds the nearest block in that direction to the group: the keyboard way to the frame.
  const extendByKey = (event, node) => {
    const direction = ARROWS[event.key];
    if (!direction || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    const nodes = [...remote.querySelectorAll(NODE)].filter((item) => item.dataset.cx !== undefined);
    const places = nodes.map((item) => ({ id: item.dataset.id, cx: Number(item.dataset.cx), cy: Number(item.dataset.cy) }));
    const next = neighbour(places, node.dataset.id, ...direction);
    if (next === null) return say(t('noNeighbour'));
    chosen.add(node.dataset.id);
    chooseMany([next]);
    nodes.find((item) => item.dataset.id === next).focus({ preventScroll: true });
  };
  remote.addEventListener('keydown', (event) => {
    const node = event.target.closest?.(NODE);
    if (!connecting() && node && (event.key === 'Delete' || event.key === 'Backspace')) {
      event.preventDefault();
      if (chosen.size > 1 && chosen.has(node.dataset.id)) removeGroup();
      else removeSelected(node.dataset.id);
    }
    if (!connecting() && node && event.shiftKey) extendByKey(event, node);
    // F2 renames the focused block, the same as a double click (a link has its own F2 in editor-edges.js).
    if (!connecting() && node && event.key === 'F2') {
      event.preventDefault();
      picked = node.dataset.id;
      markPicked();
      rename(picked);
    }
  });
  removeButton.addEventListener('click', () => {
    if (edges.selected()) edges.remove();
    else if (chosen.size > 1) removeGroup();
    else removeSelected(picked);
  });

  // Copy and paste: Ctrl+C remembers the selected block, Ctrl+V writes a copy of it (without its links) under a new identifier.
  let copied = null;
  const paste = () => {
    if (copied === null) return say(t('nothingCopied'));
    const before = code();
    const result = copyElement(before, copied);
    if (result === null) return say(t('nothingCopied'));
    const verdict = gate(before, result.code, lang);
    if (!verdict.ok) return say(t('refused', { reason: verdict.message }));
    write(result.code);
    return say(t('pasted', { from: copied, id: result.id }));
  };
  remote.addEventListener('keydown', (event) => {
    const node = event.target.closest?.(NODE);
    if (connecting() || !(event.ctrlKey || event.metaKey)) return;
    if (node && event.key.toLowerCase() === 'c') {
      event.preventDefault();
      copied = node.dataset.id;
      say(t('copied', { id: copied }));
    }
    if (event.key.toLowerCase() === 'v') {
      event.preventDefault();
      paste();
    }
  });

  // Rename: a field opens over the block; Enter keeps the new label, Escape or a press elsewhere is handled as the keys say.
  const rename = (id) => {
    const node = [...remote.querySelectorAll(NODE)].find((item) => item.dataset.id === id);
    if (id === null || !node) return say(t('nothingPicked'));
    // An element without a label (class, actor, participant) is named by its identifier, which is renamed everywhere in the code.
    const label = labelOf(code(), id);
    openBoardField({
      root,
      target: node,
      value: label ?? id,
      label: t('label'),
      done: (name) => {
        const text = label === null ? renameId(code(), id, name) : renameElement(code(), id, name);
        if (text === null) return say(t('badName', { name }));
        write(text);
        return say(t('renamed', { id }));
      },
    });
    return id;
  };
  editButton.addEventListener('click', () => (edges.selected() ? edges.rename() : rename(picked)));
  remote.addEventListener('dblclick', (event) => {
    const node = connecting() ? null : event.target.closest(NODE);
    if (!node) return;
    picked = node.dataset.id;
    markPicked();
    rename(picked);
  });

  // A moved group stays chosen after the diagram is drawn again (canvas-drag.js announces it).
  let keep = null;
  page.addEventListener('dslkit:keep-group', (event) => {
    keep = event.detail.ids;
  });
  new view.MutationObserver(() => markGroup()).observe(remote, { childList: true });
  page.addEventListener('dslkit:run', () => {
    chosen.clear();
    keep?.forEach((id) => chosen.add(id));
    keep = null;
    clearSelection();
    refresh();
    markPicked();
    markGroup();
    if (edges.sync()) enableTools(true);
  });
  refresh();
  return { refresh, add, rename, notation: () => notation, connecting, picked: () => picked };
};
