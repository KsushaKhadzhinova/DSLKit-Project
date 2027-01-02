import { intersects } from '../utils/node-group.js';

const NODE = '.notation__node[data-id]';
const MOVE_TO_DRAG = 4;

// The frame of the canvas: Shift and a drag over an empty place draw a rectangle, and onBand gets the ids of the blocks it touches.
// A plain drag pans the canvas (canvas-view.js), a touch pans and pinches, so the frame is for the mouse and the pen.
export const initCanvasBand = ({ root, remote, connecting, onBand }) => {
  const view = root.defaultView;
  /** @type {{ x: number, y: number, box: HTMLElement | null } | null} */
  let band = null;
  let swallow = false;
  remote.addEventListener('pointerdown', (/** @type {any} */ event) => {
    swallow = false;
    const svg = event.target.closest?.('svg');
    if (!event.shiftKey || connecting() || event.button > 0 || event.pointerType === 'touch' || remote.dataset.pan || !svg) return;
    if (event.target.closest(`${NODE}, .notation__edge-hit`)) return;
    band = { x: event.clientX, y: event.clientY, box: null };
  });
  view.addEventListener('pointermove', (/** @type {any} */ event) => {
    if (!band) return;
    if (!band.box && Math.hypot(event.clientX - band.x, event.clientY - band.y) >= MOVE_TO_DRAG) {
      band.box = root.createElement('div');
      band.box.className = 'canvas__band';
      root.body.append(band.box);
    }
    if (!band.box) return;
    const { style } = band.box;
    style.left = `${Math.min(band.x, event.clientX)}px`;
    style.top = `${Math.min(band.y, event.clientY)}px`;
    style.width = `${Math.abs(event.clientX - band.x)}px`;
    style.height = `${Math.abs(event.clientY - band.y)}px`;
  });
  view.addEventListener('pointerup', (/** @type {any} */ event) => {
    if (!band) return;
    const { x, y, box } = band;
    band = null;
    if (!box) return;
    box.remove();
    swallow = true;
    const area = { left: Math.min(x, event.clientX), right: Math.max(x, event.clientX), top: Math.min(y, event.clientY), bottom: Math.max(y, event.clientY) };
    onBand([...remote.querySelectorAll(NODE)].filter((node) => intersects(area, node.getBoundingClientRect())).map((node) => node.dataset.id));
  });
  view.addEventListener('pointercancel', () => {
    band?.box?.remove();
    band = null;
  });
  // The click that ends a frame is not a click on the empty place: it must not drop the new group.
  remote.addEventListener(
    'click',
    (event) => {
      if (!swallow) return;
      swallow = false;
      event.stopImmediatePropagation();
    },
    true,
  );
};
