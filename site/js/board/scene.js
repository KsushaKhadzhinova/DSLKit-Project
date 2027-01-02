// The scene of a board (version 1): pure data and pure functions, no page. The scene is kept as JSON text in the `source` of a project.
import { ZOOM_MIN } from '../components/canvas-view.js';
// The board keeps its own upper limit; the zoom of the editor canvas goes higher.
const ZOOM_MAX = 8;

export const SCENE_VERSION = 1;
// The same limit as boardSourceMax of server/limits.json.
export const SOURCE_MAX = 2_000_000;
export const ITEMS_MAX = 5000;
export const TEXT_MAX = 2000;
// The source of a diagram placed on the board.
export const DIAGRAM_SOURCE_MAX = 20_000;
const COORD_MAX = 1_000_000;
export const SIZES = {
  sticky: { w: 180, h: 180 },
  text: { w: 220, h: 60 },
  rect: { w: 200, h: 120 },
  ellipse: { w: 180, h: 120 },
  diamond: { w: 180, h: 140 },
  diagram: { w: 320, h: 220 },
};
export const TYPES = Object.keys(SIZES);

const number = (value, fallback, min = -COORD_MAX, max = COORD_MAX) => (Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback);
const object = (value) => (value !== null && typeof value === 'object' && !Array.isArray(value) ? value : null);

export const emptyScene = () => ({ v: SCENE_VERSION, view: { x: 0, y: 0, k: 1 }, grid: { on: true, size: 24 }, items: [] });

// A stored item with a damaged field gets the default of its type; an item of an unknown type is kept as it is, so a later version loses nothing.
const readItem = (raw) => {
  const item = object(raw);
  if (!item || typeof item.id !== 'string' || typeof item.type !== 'string') return null;
  const size = SIZES[item.type];
  if (!size) return item;
  return {
    ...item,
    x: number(item.x, 0),
    y: number(item.y, 0),
    w: number(item.w, size.w, 1),
    h: number(item.h, size.h, 1),
    rot: number(item.rot, 0),
    z: number(item.z, 0),
    text: typeof item.text === 'string' ? item.text.slice(0, TEXT_MAX) : '',
    style: object(item.style) ?? {},
    ...(item.type === 'diagram'
      ? {
          notation: typeof item.notation === 'string' ? item.notation.slice(0, 40) : '',
          source: typeof item.source === 'string' ? item.source.slice(0, DIAGRAM_SOURCE_MAX) : '',
        }
      : {}),
  };
};

// An empty text is a new board. Returns null for a text that is not a scene of this version: such a board is shown read only, never overwritten.
export const parseScene = (source) => {
  if (source === '') return emptyScene();
  let raw;
  try {
    raw = JSON.parse(source);
  } catch {
    return null;
  }
  if (!object(raw) || raw.v !== SCENE_VERSION || !Array.isArray(raw.items)) return null;
  const base = emptyScene();
  const view = object(raw.view) ?? {};
  const grid = object(raw.grid) ?? {};
  return {
    ...raw,
    v: SCENE_VERSION,
    view: { x: number(view.x, 0), y: number(view.y, 0), k: number(view.k, 1, ZOOM_MIN, ZOOM_MAX) },
    grid: { on: typeof grid.on === 'boolean' ? grid.on : base.grid.on, size: number(grid.size, base.grid.size, 4, 200) },
    items: raw.items.map(readItem).filter(Boolean),
  };
};

export const serializeScene = (scene) => JSON.stringify(scene);

const round = (value) => Math.round(value);

// A new item of the type, centred at the point of the board; it lies above all others.
export const createItem = (scene, type, cx, cy, extra = {}) => {
  const size = { ...SIZES[type], ...extra.size };
  let n = scene.items.length + 1;
  const taken = new Set(scene.items.map((item) => item.id));
  while (taken.has(`i${n}`)) n += 1;
  const z = scene.items.reduce((top, item) => Math.max(top, item.z ?? 0), 0) + 1;
  return {
    id: `i${n}`,
    type,
    x: round(cx - size.w / 2),
    y: round(cy - size.h / 2),
    w: size.w,
    h: size.h,
    rot: 0,
    z,
    text: '',
    style: {},
    ...extra.fields,
  };
};

export const moveItem = (item, x, y) => {
  item.x = round(number(x, item.x));
  item.y = round(number(y, item.y));
};

// Screen coordinates are relative to the top left corner of the canvas; the view is { x, y } of the board origin on screen and the scale k.
export const toBoard = (view, sx, sy) => ({ x: (sx - view.x) / view.k, y: (sy - view.y) / view.k });
export const panView = (view, dx, dy) => ({ x: view.x + dx, y: view.y + dy, k: view.k });
// Zooms keeping the point of the board under (sx, sy) in place.
export const zoomView = (view, k, sx, sy) => {
  const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, k));
  const at = toBoard(view, sx, sy);
  return { x: sx - at.x * next, y: sy - at.y * next, k: next };
};

// The smallest rectangle around the known items (turned ones included), or null for an empty board.
export const boundsOf = (items) => {
  const boxes = items.filter((item) => SIZES[item.type]).map(boxOf);
  if (boxes.length === 0) return null;
  const x = Math.min(...boxes.map((box) => box.left));
  const y = Math.min(...boxes.map((box) => box.top));
  return { x, y, w: Math.max(...boxes.map((box) => box.right)) - x, h: Math.max(...boxes.map((box) => box.bottom)) - y };
};

// Breaks a text into lines of at most `chars` characters, between words where it can. Line breaks of the text are kept.
export const wrapText = (text, chars) => {
  const width = Math.max(1, Math.floor(chars));
  return text.split('\n').flatMap((paragraph) => {
    const lines = [];
    let line = '';
    for (const word of paragraph.split(' ')) {
      let rest = word;
      if (line !== '' && line.length + 1 + rest.length > width) {
        lines.push(line);
        line = '';
      }
      while (rest.length > width) {
        lines.push(rest.slice(0, width));
        rest = rest.slice(width);
      }
      line = line === '' ? rest : `${line} ${rest}`;
    }
    lines.push(line);
    return lines;
  });
};

// A wheel step in pixels: a mouse of Firefox reports lines (1) or pages (2) instead of pixels.
export const wheelPixels = (delta, mode) => (mode === 1 ? delta * 16 : mode === 2 ? delta * 400 : delta);

export const MIN_SIZE = 24;
export const ROTATE_STEP = 15;
const turn = (x, y, degrees) => {
  const rad = (degrees * Math.PI) / 180;
  return { x: x * Math.cos(rad) - y * Math.sin(rad), y: x * Math.sin(rad) + y * Math.cos(rad) };
};
// An angle in degrees, whole, in the range from -179 to 180.
export const normalizeAngle = (degrees) => {
  const whole = Math.round(degrees) % 360;
  if (whole > 180) return whole - 360;
  return whole <= -180 ? whole + 360 : whole;
};

// The new frame of an item whose bottom right corner is dragged by (dx, dy) of the board; the top left corner stays where it is on the screen
// even when the item is turned. `start` is { x, y, w, h, rot } of the item before the drag.
export const resizeFrame = (start, dx, dy) => {
  const half = { x: start.w / 2, y: start.h / 2 };
  const centre = { x: start.x + half.x, y: start.y + half.y };
  const corner = turn(-half.x, -half.y, start.rot);
  const pull = turn(dx, dy, -start.rot);
  // An item already smaller than the minimum is never made bigger by a shrink.
  const w = Math.max(Math.min(MIN_SIZE, start.w), start.w + pull.x);
  const h = Math.max(Math.min(MIN_SIZE, start.h), start.h + pull.y);
  const shift = turn(w / 2, h / 2, start.rot);
  const middle = { x: centre.x + corner.x + shift.x, y: centre.y + corner.y + shift.y };
  return { x: round(middle.x - w / 2), y: round(middle.y - h / 2), w: round(w), h: round(h) };
};

// The angle of an item turned to the point (bx, by) of the board by its handle above the top edge; `snap` rounds to steps of 15 degrees.
export const angleToward = (item, bx, by, snap) => {
  const degrees = (Math.atan2(by - (item.y + item.h / 2), bx - (item.x + item.w / 2)) * 180) / Math.PI + 90;
  return normalizeAngle(snap ? Math.round(degrees / ROTATE_STEP) * ROTATE_STEP : degrees);
};

// The smallest rectangle around an item, with its turn taken into account.
export const boxOf = (item) => {
  const half = { x: item.w / 2, y: item.h / 2 };
  const corners = [turn(-half.x, -half.y, item.rot), turn(half.x, -half.y, item.rot), turn(half.x, half.y, item.rot), turn(-half.x, half.y, item.rot)];
  const xs = corners.map((corner) => item.x + half.x + corner.x);
  const ys = corners.map((corner) => item.y + half.y + corner.y);
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
};

// The ids of the known items that a rectangle { x1, y1, x2, y2 } (any corner first) touches.
export const idsInRect = (items, rect) => {
  const [left, right] = [Math.min(rect.x1, rect.x2), Math.max(rect.x1, rect.x2)];
  const [top, bottom] = [Math.min(rect.y1, rect.y2), Math.max(rect.y1, rect.y2)];
  return items
    .filter((item) => SIZES[item.type])
    .filter((item) => {
      const box = boxOf(item);
      return box.left <= right && box.right >= left && box.top <= bottom && box.bottom >= top;
    })
    .map((item) => item.id);
};

// The view that shows a box of the board in the middle of a canvas of `size`; an empty board or a canvas without size gives 100%.
export const fitView = (box, size) => {
  if (!box || !size.width || !size.height) return { x: 0, y: 0, k: 1 };
  const k = Math.min(1, (size.width - 40) / box.w, (size.height - 40) / box.h);
  const zoomed = zoomView({ x: 0, y: 0, k: 1 }, k, 0, 0);
  return panView(zoomed, size.width / 2 - (box.x + box.w / 2) * zoomed.k, size.height / 2 - (box.y + box.h / 2) * zoomed.k);
};
