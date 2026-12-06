// The view of the drawing on the canvas: fitting it to the window, the zoom buttons and Ctrl + wheel.
// The scale is relative to the natural size of the drawing. A fitted drawing is marked with data-fit, a scale chosen by the user with data-zoom.
export const ZOOM_MIN = 0.1;
export const ZOOM_MAX = 8;
export const ZOOM_STEP = 1.25;
// A small diagram is enlarged when it is fitted, but a single block must not fill the whole screen.
export const FIT_MAX = 2;
const WHEEL_SPEED = 0.002;
const LINE_HEIGHT = 16;

const clamp = (value) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, value));

export const createCanvasView = ({ root, page }) => {
  const view = root.defaultView;
  const remote = page.querySelector('.canvas__remote');
  let fitted = true;
  let scale = 1;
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
    const next = clamp(Math.min(FIT_MAX, free.width / width, free.height / height));
    return { scale: next, spare: Math.max(0, free.height - height * next) };
  };

  const apply = () => {
    if (!remote) return;
    const size = naturalSize();
    delete remote.dataset.fit;
    delete remote.dataset.zoom;
    if (fitted) {
      const next = size && fitScale(size);
      if (!next) {
        scale = 1;
        return;
      }
      scale = next.scale;
      if (top === null || top > next.spare) top = next.spare / 2;
      remote.style.setProperty('--canvas-top', `${top}px`);
      remote.dataset.fit = String(scale);
    } else remote.dataset.zoom = String(scale);
    remote.style.setProperty('--canvas-zoom', String(scale));
    if (size) remote.style.setProperty('--canvas-width', `${size.width}px`);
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
  const setZoom = (value) => {
    fitted = false;
    scale = clamp(value);
    apply();
    return scale;
  };

  // Ctrl + wheel (and a pinch on a touchpad, which the browser reports the same way) keeps the point under the pointer in place.
  const wheel = (event) => {
    const svg = remote.querySelector('svg');
    if (!(event.ctrlKey || event.metaKey) || !svg) return;
    event.preventDefault();
    const before = svg.getBoundingClientRect();
    const x = (event.clientX - before.left) / (before.width || 1);
    const y = (event.clientY - before.top) / (before.height || 1);
    const delta = event.deltaMode === 1 ? event.deltaY * LINE_HEIGHT : event.deltaY;
    setZoom(scale * Math.exp(-delta * WHEEL_SPEED));
    const after = svg.getBoundingClientRect();
    remote.scrollLeft += after.left + x * after.width - event.clientX;
    remote.scrollTop += after.top + y * after.height - event.clientY;
  };

  if (remote) {
    remote.addEventListener('wheel', wheel, { passive: false });
    // A new drawing keeps the scale the user chose; a fitted view is fitted again. Opening another diagram goes back to the fitted view.
    new view.MutationObserver(() => apply()).observe(remote, { childList: true, attributes: true, attributeFilter: ['hidden'] });
    // The event comes before the new drawing, which is then fitted by the observer.
    page.addEventListener('dslkit:open', reset);
    if (view.ResizeObserver) new view.ResizeObserver(() => fitted && fit()).observe(remote);
    apply();
  }

  return { fit, zoomIn: () => setZoom(scale * ZOOM_STEP), zoomOut: () => setZoom(scale / ZOOM_STEP), zoom: () => scale };
};
