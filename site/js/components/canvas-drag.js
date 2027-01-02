import { moveNodes } from '../utils/node-group.js';
import { readCode, showCode } from './code-lines.js';

const NODE = '.notation__node[data-cx]';
const NODE_ANY = '.notation__node[data-id]';
const MIN_MOVE = 3;
const STEP = 10;
const BIG_STEP = 50;
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

// Converts a point of the screen into the units of the drawing, whatever the zoom of the canvas is.
export const pointInDrawing = (svg, clientX, clientY) => {
  const rect = svg.getBoundingClientRect();
  const [, , width, height] = (svg.getAttribute('viewBox') ?? `0 0 ${rect.width} ${rect.height}`).split(/\s+/).map(Number);
  return { x: ((clientX - rect.left) * width) / (rect.width || 1), y: ((clientY - rect.top) * height) / (rect.height || 1) };
};

// Blocks of the drawing of the own engine can be moved with the mouse, a finger or the arrow keys.
// The new place is written into the code as pos=XxY and the diagram is drawn again, so the code and the picture never differ.
export const initCanvasDrag = ({ root = document } = {}) => {
  const page = root.querySelector('.app-page--editor');
  const remote = /** @type {HTMLElement | null | undefined} */ (page?.querySelector('.canvas__remote'));
  const codeLines = page?.querySelector('.code__lines');
  if (!remote || !codeLines) return null;
  let drag = null;
  let refocus = null;

  // Several blocks are written in one step, so undo takes the whole group back at once.
  const moveMany = (moves) => {
    const next = moveNodes(readCode(codeLines), moves);
    if (next === null) return false;
    const { CustomEvent } = root.defaultView;
    // The editor keeps the group selected after the diagram is drawn again.
    if (moves.length > 1) page.dispatchEvent(new CustomEvent('dslkit:keep-group', { detail: { ids: moves.map((item) => item.id) } }));
    showCode(root, codeLines, next);
    page.dispatchEvent(new CustomEvent('dslkit:run', { bubbles: true }));
    return true;
  };
  const move = (id, x, y) => moveMany([{ id, x, y }]);
  // The blocks that move together with a pressed one: the chosen group when the block belongs to it.
  const groupOf = (node) => {
    const chosen = [...remote.querySelectorAll(`${NODE}.notation__node--picked`)];
    return chosen.length > 1 && chosen.includes(node) ? chosen : [node];
  };
  const centre = (node) => ({ x: Number(node.dataset.cx), y: Number(node.dataset.cy) });

  // Every block can be reached with the keyboard after each drawing.
  const prepare = () => {
    const nodes = /** @type {any[]} */ ([...remote.querySelectorAll(NODE_ANY)]);
    // All boxes are measured before anything is inserted: a measurement after an insertion makes the browser lay the drawing out again.
    const boxes = nodes.map((node) => node.getBBox?.());
    nodes.forEach((node, index) => {
      node.setAttribute('tabindex', '0');
      node.setAttribute('role', 'button');
      const box = boxes[index];
      if (box && box.width > 0 && !node.querySelector(':scope > .notation__hit')) {
        const hit = root.createElementNS('http://www.w3.org/2000/svg', 'rect');
        hit.setAttribute('class', 'notation__hit');
        hit.setAttribute('x', String(box.x));
        hit.setAttribute('y', String(box.y));
        hit.setAttribute('width', String(box.width));
        hit.setAttribute('height', String(box.height));
        hit.setAttribute('fill', 'transparent');
        hit.setAttribute('pointer-events', 'all');
        node.prepend(hit);
      }
      // No aria-label on purpose: the name comes from the title and the text of the block, so the visible text is part of it (WCAG 2.5.3).
      if (node.dataset.id === refocus) node.focus();
    });
  };
  new root.defaultView.MutationObserver(() => {
    prepare();
    refocus = null;
  }).observe(remote, { childList: true });
  prepare();

  remote.addEventListener('pointerdown', (/** @type {any} */ event) => {
    // A second finger means a pinch (canvas-view.js): the block under the first finger stays where it was.
    if (drag && event.pointerType === 'touch') {
      finish(false);
      return;
    }
    const node = event.target.closest?.(NODE);
    const svg = node?.closest('svg');
    // With Space held the hand of the canvas takes the drag (canvas-view.js), the block stays where it is.
    if (!node || !svg || event.button > 0 || remote.dataset.pan) return;
    drag = { node, svg, start: pointInDrawing(svg, event.clientX, event.clientY), dx: 0, dy: 0, group: groupOf(node) };
    drag.group.forEach((item) => item.classList.add('notation__node--dragging'));
    node.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  });
  remote.addEventListener('pointermove', (/** @type {any} */ event) => {
    if (!drag) return;
    const point = pointInDrawing(drag.svg, event.clientX, event.clientY);
    drag.dx = point.x - drag.start.x;
    drag.dy = point.y - drag.start.y;
    drag.group.forEach((item) => item.setAttribute('transform', `translate(${drag.dx} ${drag.dy})`));
  });
  const finish = (commit) => {
    if (!drag) return;
    const { group, dx, dy } = drag;
    drag = null;
    const moves = group.map((item) => ({ id: item.dataset.id, x: centre(item).x + dx, y: centre(item).y + dy }));
    group.forEach((item) => {
      item.classList.remove('notation__node--dragging');
      item.removeAttribute('transform');
    });
    if (commit && Math.hypot(dx, dy) >= MIN_MOVE) moveMany(moves);
  };
  remote.addEventListener('pointerup', () => finish(true));
  remote.addEventListener('pointercancel', () => finish(false));

  remote.addEventListener('keydown', (/** @type {any} */ event) => {
    const node = event.target.closest?.(NODE);
    const direction = ARROWS[event.key];
    // Shift+arrow widens the selection (editor-palette.js), Alt+arrow is the big step.
    if (!node || !direction || event.shiftKey) return;
    const step = event.altKey ? BIG_STEP : STEP;
    event.preventDefault();
    refocus = node.dataset.id;
    moveMany(groupOf(node).map((item) => ({ id: item.dataset.id, x: centre(item).x + direction[0] * step, y: centre(item).y + direction[1] * step })));
  });
  return { move, moveMany, isDragging: () => drag !== null };
};
