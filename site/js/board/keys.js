// The keys of the board. Physical keys come first, so the hotkeys work on a Russian layout as well.
import { ROTATE_STEP } from './scene.js';

const TOOLS = { KeyV: 'select', KeyH: 'hand', KeyS: 'sticky', KeyT: 'text', KeyR: 'rect', KeyO: 'ellipse', KeyD: 'diamond' };
const TOOL_KEYS = { v: 'select', h: 'hand', s: 'sticky', t: 'text', r: 'rect', o: 'ellipse', d: 'diamond' };
const SHORT = { KeyZ: 'undo', KeyY: 'redo', KeyA: 'all' };
const SHORT_KEYS = { z: 'undo', y: 'redo', a: 'all' };
const TURNS = { BracketLeft: -ROTATE_STEP, BracketRight: ROTATE_STEP, '[': -ROTATE_STEP, ']': ROTATE_STEP };
export const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

// The tool of a key, or undefined.
export const toolOf = (event) => TOOLS[event.code] ?? TOOL_KEYS[event.key?.toLowerCase()];
// With Ctrl or Cmd: 'undo', 'redo', 'all' or undefined.
export const shortcutOf = (event) => SHORT[event.code] ?? SHORT_KEYS[event.key?.toLowerCase()];
// The turn of a key in degrees, or undefined.
export const turnOf = (event) => TURNS[event.code] ?? TURNS[event.key];
