import { setNodePosition } from './node-position.js';

const MODES = ['align-x', 'align-y', 'spread-x', 'spread-y'];
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

// New centres for blocks { id, cx, cy }: aligned on one vertical or horizontal line, or spread evenly between the outer two.
// Returns the list of { id, cx, cy }, or null when the mode is unknown or too few blocks are given.
export const arrangeNodes = (nodes, mode) => {
  if (!MODES.includes(mode) || nodes.length < (mode.startsWith('spread') ? 3 : 2)) return null;
  if (mode === 'align-x') {
    const cx = mean(nodes.map((node) => node.cx));
    return nodes.map((node) => ({ ...node, cx }));
  }
  if (mode === 'align-y') {
    const cy = mean(nodes.map((node) => node.cy));
    return nodes.map((node) => ({ ...node, cy }));
  }
  const key = mode === 'spread-x' ? 'cx' : 'cy';
  const sorted = [...nodes].sort((a, b) => a[key] - b[key]);
  const first = sorted[0][key];
  const step = (sorted[sorted.length - 1][key] - first) / (sorted.length - 1);
  return sorted.map((node, index) => ({ ...node, [key]: first + step * index }));
};

// Writes the new places into the code; null when any block cannot be placed.
export const arrangeCode = (code, nodes, mode) => {
  const moved = arrangeNodes(nodes, mode);
  if (moved === null) return null;
  let text = code;
  for (const node of moved) {
    text = setNodePosition(text, node.id, node.cx, node.cy);
    if (text === null) return null;
  }
  return text;
};
