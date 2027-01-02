import { setNodePosition } from './node-position.js';
import { removeElement } from './palette.js';

// New places for several blocks written in one pass: [{ id, x, y }]. Null when any of them cannot be placed,
// so a group is moved whole or not at all and the history gets one entry.
export const moveNodes = (code, moves) => {
  let text = code;
  for (const move of moves) {
    text = setNodePosition(text, move.id, move.x, move.y);
    if (text === null) return null;
  }
  return text;
};

// Removes a group of blocks with their links. Blocks that others depend on stay and are listed in `kept`.
// Returns { code, removed, links, kept }, or null when nothing could be removed.
export const removeNodes = (code, ids) => {
  let text = code;
  const done = { removed: [], links: 0, kept: [] };
  for (const id of ids) {
    const result = removeElement(text, id);
    if (result === null || result.blocked) {
      done.kept.push(id);
      continue;
    }
    text = result.code;
    done.removed.push(...result.removed);
    done.links += result.links;
  }
  return done.removed.length === 0 ? null : { code: text, ...done };
};

// The block nearest to `from` in the direction (dx, dy) of an arrow key: a block that lies ahead, close along the direction
// and close to its line. Blocks are { id, cx, cy }; returns the id or null.
export const neighbour = (nodes, from, dx, dy) => {
  const origin = nodes.find((node) => node.id === from);
  if (!origin) return null;
  let best = null;
  let bestScore = Infinity;
  for (const node of nodes) {
    const ahead = (node.cx - origin.cx) * dx + (node.cy - origin.cy) * dy;
    const aside = Math.abs((node.cx - origin.cx) * dy - (node.cy - origin.cy) * dx);
    if (ahead <= 0) continue;
    const score = ahead + aside * 2;
    if (score < bestScore) {
      best = node.id;
      bestScore = score;
    }
  }
  return best;
};

// Two rectangles { left, top, right, bottom } touch or overlap.
export const intersects = (a, b) => a.left <= b.right && a.right >= b.left && a.top <= b.bottom && a.bottom >= b.top;
