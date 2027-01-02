// The view of the drawing on the canvas: fitting it to the window, the zoom buttons, Ctrl + wheel, a pinch of two fingers and the hand (dragging the empty space, or any place while Space is held).
// The scale is relative to the natural size of the drawing. A fitted drawing is marked with data-fit, a scale chosen by the user with data-zoom.
export const ZOOM_MIN = 0.1;
export const ZOOM_MAX = 32;
export const ZOOM_STEP = 1.25;
// A small diagram is enlarged when it is fitted, but a single block must not fill the whole screen.
export const FIT_MAX = 3;
// On a phone or in a low window a diagram is not shrunk below this scale, so its smallest labels (11 px at the natural size) stay about 10 px: the canvas scrolls and zooms instead.
export const FIT_MIN_SMALL = 0.95;
const SMALL_WIDTH = 576;
const SMALL_HEIGHT = 500;
const WHEEL_SPEED = 0.002;
const LINE_HEIGHT = 16;
const HAND_SLOP = 3;
// A finger held still this long (ms) on the canvas does what the right button does: a contextmenu event is sent to the place under it.
export const LONG_PRESS = 500;
const LONG_PRESS_SLOP = 10;

// Fitting never shrinks a drawing below this scale: its smallest labels (11 px at the natural size) stay about 5 px. A larger drawing is shown at this scale, marked with
// data-fit-limited, and the user is told to zoom in on a part of it. The zoom buttons and the wheel still go lower.
export const FIT_READABLE = 0.5;
const clamp = (value, min = ZOOM_MIN) => Math.min(ZOOM_MAX, Math.max(min, value));

// The factor of a zoom key (+, -, Ctrl+0 gives 0 for "fit"); null for any other key.
const ZOOM_IN_KEYS = new Set(['+', '=', 'NumpadAdd']);
const ZOOM_OUT_KEYS = new Set(['-', '_', 'NumpadSubtract']);
const ZOOM_FIT_KEYS = new Set(['0', 'Digit0', 'Numpad0']);
const ZOOM_ACTUAL_KEYS = new Set(['1', 'Digit1', 'Numpad1']);
const zoomKeyStep = ({ key, code, ctrlKey, metaKey }) => {
  if ((ctrlKey || metaKey) && (ZOOM_ACTUAL_KEYS.has(key) || ZOOM_ACTUAL_KEYS.has(code))) return 'actual';
  if (ZOOM_IN_KEYS.has(key) || ZOOM_IN_KEYS.has(code)) return ZOOM_STEP;
  if (ZOOM_OUT_KEYS.has(key) || ZOOM_OUT_KEYS.has(code)) return 1 / ZOOM_STEP;
  return (ctrlKey || metaKey) && (ZOOM_FIT_KEYS.has(key) || ZOOM_FIT_KEYS.has(code)) ? 0 : null;
};

export const createCanvasView = ({ root, page }) => {
  const view = root.defaultView;
  const remote = page.querySelector('.canvas__remote');
  const readout = page.querySelector('[data-zoom-value]');
  const handButton = page.querySelector('[data-action="hand"]');
  let fitted = true;
  // The Fit button shows the whole drawing even on a small screen; the automatic fit keeps the text readable instead.
  let whole = false;
  let scale = 1;
  // The smallest scale of the zoom: lower than usual after a large drawing was fitted below the limit.
  let floor = ZOOM_MIN;
  // The free height above a fitted drawing. It is kept while the code is edited, so a block that was just dropped stays under the pointer.
  let top = null;

  const naturalSize = () => {
    const svg = remote?.querySelector('svg');
    if (!svg) return null;
    const box = (svg.getAttribute('viewBox') ?? '')
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    const width = box[2] || Number.parseFloat(svg.getAttribute('width'));
    const height = box[3] || Number.parseFloat(svg.getAttribute('height'));
    return width > 0 && height > 0 ? { svg, width, height } : null;
  };

  const fitScale = ({ width, height }) => {
    const style = view.getComputedStyle(remote);
    const space = (size, ...sides) => size - sides.reduce((sum, side) => sum + (Number.parseFloat(style[side]) || 0), 0);
    const free = { width: space(remote.clientWidth, 'paddingLeft', 'paddingRight'), height: space(remote.clientHeight, 'paddingTop', 'paddingBottom') };
    // A hidden canvas has no size yet; it is fitted when it is shown.
    if (free.width <= 0 || free.height <= 0) return null;
    const fits = Math.min(FIT_MAX, free.width / width, free.height / height);
    const small = view.innerWidth < SMALL_WIDTH || view.innerHeight < SMALL_HEIGHT;
    const next = clamp(Math.max(small && !whole ? Math.max(fits, FIT_MIN_SMALL) : fits, FIT_READABLE));
    return { scale: next, limited: fits < FIT_READABLE, spare: Math.max(0, free.height - height * next) };
  };

  // The percentage on the button between the zoom buttons (a click on it goes back to 100 %).
  const report = () => {
    if (readout) readout.textContent = `${Math.round(scale * 100)}%`;
  };

  const apply = () => {
    if (!remote) return;
    const size = naturalSize();
    delete remote.dataset.fit;
    delete remote.dataset.fitLimited;
    delete remote.dataset.zoom;
    if (fitted) {
      const next = size && fitScale(size);
      if (!next) {
        scale = 1;
        report();
        return;
      }
      scale = next.scale;
      floor = Math.min(ZOOM_MIN, scale);
      if (top === null || top > next.spare) top = next.spare / 2;
      remote.style.setProperty('--canvas-top', `${top}px`);
      remote.dataset.fit = String(scale);
      if (next.limited) remote.dataset.fitLimited = 'true';
    } else remote.dataset.zoom = String(scale);
    remote.style.setProperty('--canvas-zoom', String(scale));
    if (size) remote.style.setProperty('--canvas-width', `${size.width}px`);
    report();
  };

  // The next fit centres the drawing anew.
  const reset = () => {
    fitted = true;
    top = null;
  };
  const fit = () => {
    reset();
    apply();
    return scale;
  };
  const fitWhole = () => {
    whole = true;
    return fit();
  };
  // Another diagram starts with the readable fit again.
  const open = () => {
    whole = false;
    reset();
  };
  const setZoom = (value) => {
    fitted = false;
    scale = clamp(value, floor);
    apply();
    return scale;
  };

  // Zooms to a new scale and keeps the point of the drawing under (clientX, clientY) in place.
  const zoomAt = (next, clientX, clientY) => {
    const svg = remote.querySelector('svg');
    if (!svg) return scale;
    const before = svg.getBoundingClientRect();
    const x = (clientX - before.left) / (before.width || 1);
    const y = (clientY - before.top) / (before.height || 1);
    setZoom(next);
    const after = svg.getBoundingClientRect();
    remote.scrollLeft += after.left + x * after.width - clientX;
    remote.scrollTop += after.top + y * after.height - clientY;
    return scale;
  };

  // Ctrl + wheel (and a pinch on a touchpad, which the browser reports the same way) keeps the point under the pointer in place.
  // A large drawing takes longer to lay out than the time between two wheel events, so the steps of one frame are applied together.
  let pending = null;
  const zoomStep = () => {
    const { factor, x, y } = pending;
    pending = null;
    zoomAt(scale * factor, x, y);
  };
  const wheel = (event) => {
    if (!(event.ctrlKey || event.metaKey) || !remote.querySelector('svg')) return;
    event.preventDefault();
    const delta = event.deltaMode === 1 ? event.deltaY * LINE_HEIGHT : event.deltaY;
    const waiting = pending !== null;
    pending = { factor: (pending?.factor ?? 1) * Math.exp(-delta * WHEEL_SPEED), x: event.clientX, y: event.clientY };
    if (!view.requestAnimationFrame) zoomStep();
    else if (!waiting) view.requestAnimationFrame(zoomStep);
  };

  // The hand: a mouse or a pen drags the empty space (a block still drags the block); with Space held a block does not take the drag.
  // A finger scrolls the drawing by itself (touch-action: pan-x pan-y), so only the pinch of two fingers is handled here.
  let hand = null;
  let spaceHeld = false;
  // The hand tool switched on by its button or the H key: the drag moves the drawing even over a block.
  let handMode = false;
  let over = false;
  const touches = new Map();
  let pinch = null;
  const showPan = () => {
    if (spaceHeld || handMode) remote.dataset.pan = 'ready';
    else delete remote.dataset.pan;
    handButton?.setAttribute('aria-pressed', String(handMode));
  };
  const setSpace = (held) => {
    spaceHeld = held;
    showPan();
  };
  const toggleHand = () => {
    handMode = !handMode;
    showPan();
    return handMode;
  };
  const typing = (target) => Boolean(target?.closest?.('input, textarea, select, [contenteditable]'));
  let press = null;
  const endPress = () => {
    if (press) view.clearTimeout(press.timer);
    press = null;
  };
  const startPress = (event) => {
    const { clientX, clientY, target } = event;
    const timer = view.setTimeout(() => {
      press = null;
      // The lift of the finger that follows must not select or clear anything.
      remote.addEventListener('click', (click) => click.stopPropagation(), { capture: true, once: true });
      target.dispatchEvent(new view.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX, clientY, button: 2 }));
    }, LONG_PRESS);
    press = { timer, x: clientX, y: clientY };
  };
  const midpoint = () => {
    const [first, second] = [...touches.values()];
    return { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2, gap: Math.hypot(first.x - second.x, first.y - second.y) || 1 };
  };

  const pointerDown = (event) => {
    if (event.pointerType === 'touch') {
      touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      endPress();
      if (touches.size === 1) startPress(event);
      if (touches.size === 2) pinch = { scale, gap: midpoint().gap };
      return;
    }
    if (event.button !== 0 || !remote.querySelector('svg')) return;
    if (event.target.closest?.('.notation__node, .notation__edge-hit') && !spaceHeld && !handMode) return;
    // Shift and a drag over an empty place draw the frame that chooses blocks (editor-palette.js), not the hand.
    if (event.shiftKey && !spaceHeld && !handMode) return;
    hand = { x: event.clientX, y: event.clientY, left: remote.scrollLeft, top: remote.scrollTop, moved: false };
    remote.dataset.panning = '';
    remote.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  };
  const pointerMove = (event) => {
    if (touches.has(event.pointerId)) {
      touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > LONG_PRESS_SLOP) endPress();
      if (pinch && touches.size === 2) {
        const point = midpoint();
        zoomAt(pinch.scale * (point.gap / pinch.gap), point.x, point.y);
      }
      return;
    }
    if (!hand) return;
    const dx = event.clientX - hand.x;
    const dy = event.clientY - hand.y;
    if (Math.hypot(dx, dy) >= HAND_SLOP) hand.moved = true;
    remote.scrollLeft = hand.left - dx;
    remote.scrollTop = hand.top - dy;
  };
  const pointerUp = (event) => {
    if (touches.delete(event.pointerId)) endPress();
    if (touches.size < 2) pinch = null;
    if (!hand) return;
    // The click that ends a drag must not select or clear anything.
    if (hand.moved) remote.addEventListener('click', (click) => click.stopPropagation(), { capture: true, once: true });
    hand = null;
    delete remote.dataset.panning;
  };

  const isSpace = (event) => event.key === ' ' || event.code === 'Space';
  const spaceDown = (event) => {
    if (!isSpace(event) || spaceHeld || typing(event.target)) return;
    if (!over && !remote.contains(event.target)) return;
    setSpace(true);
    event.preventDefault();
  };
  // The key up is cancelled too, or a focused button would be pressed when the hand is let go.
  const spaceUp = (event) => {
    if (!isSpace(event) || !spaceHeld) return;
    setSpace(false);
    event.preventDefault();
  };

  // Keys: Ctrl+= or Ctrl++ and + zoom in, Ctrl+- and - zoom out, Ctrl+0 fits the drawing. They work while the pointer is over the canvas or the focus is in it,
  // never while typing, and they replace the zoom of the browser page there. The point kept in place is the centre of what is seen.
  const centre = () => {
    const box = remote.getBoundingClientRect();
    return [box.left + box.width / 2, box.top + box.height / 2];
  };
  const zoomKey = (event) => {
    if (event.defaultPrevented || event.altKey || typing(event.target) || !remote.querySelector('svg')) return;
    if (!over && !remote.contains(event.target)) return;
    if ((event.key === 'h' || event.key === 'H' || event.code === 'KeyH') && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      toggleHand();
      return;
    }
    const step = zoomKeyStep(event);
    if (step === null) return;
    event.preventDefault();
    if (step === 'actual') {
      zoomAt(1, ...centre());
      return;
    }
    if (step === 0) {
      fit();
      return;
    }
    zoomAt(scale * step, ...centre());
  };

  if (remote) {
    root.addEventListener('keydown', zoomKey);
    remote.addEventListener('wheel', wheel, { passive: false });
    remote.addEventListener('pointerdown', pointerDown);
    remote.addEventListener('pointermove', pointerMove);
    remote.addEventListener('pointerup', pointerUp);
    remote.addEventListener('pointercancel', pointerUp);
    remote.addEventListener('pointerenter', () => (over = true));
    remote.addEventListener('pointerleave', () => (over = false));
    root.addEventListener('keydown', spaceDown);
    root.addEventListener('keyup', spaceUp);
    view.addEventListener('blur', () => setSpace(false));
    // A new drawing keeps the scale the user chose; a fitted view is fitted again. Opening another diagram goes back to the fitted view.
    new view.MutationObserver(() => apply()).observe(remote, { childList: true, attributes: true, attributeFilter: ['hidden'] });
    // The event comes before the new drawing, which is then fitted by the observer.
    page.addEventListener('dslkit:open', open);
    if (view.ResizeObserver) new view.ResizeObserver(() => fitted && fit()).observe(remote);
    apply();
  }

  return {
    fit,
    fitWhole,
    toggleHand,
    zoomActual: () => setZoom(1),
    zoomIn: () => setZoom(scale * ZOOM_STEP),
    zoomOut: () => setZoom(scale / ZOOM_STEP),
    zoom: () => scale,
  };
};
