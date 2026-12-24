// The scene of a board (version 1): pure data and pure functions, no page. The scene is kept as JSON text in the `source` of a project.
import { ZOOM_MAX, ZOOM_MIN } from '../components/canvas-view.js';

export const SCENE_VERSION = 1;
// The same limit as boardSourceMax of server/limits.json.
export const SOURCE_MAX = 2_000_000;
export const ITEMS_MAX = 5000;
export const TEXT_MAX = 2000;
const COORD_MAX = 1_000_000;
export const SIZES = {
  sticky: { w: 180, h: 180 },
  text: { w: 220, h: 60 },
  rect: { w: 200, h: 120 },
  ellipse: { w: 180, h: 120 },
  diamond: { w: 180, h: 140 },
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
export const createItem = (scene, type, cx, cy) => {
  const size = SIZES[type];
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

// The smallest rectangle around the known items, or null for an empty board.
export const boundsOf = (items) => {
  const known = items.filter((item) => SIZES[item.type]);
  if (known.length === 0) return null;
  const x = Math.min(...known.map((item) => item.x));
  const y = Math.min(...known.map((item) => item.y));
  return { x, y, w: Math.max(...known.map((item) => item.x + item.w)) - x, h: Math.max(...known.map((item) => item.y + item.h)) - y };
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
