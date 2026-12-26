// A diagram placed on a board: the own renderer of the editor draws its source, the picture goes in through an image element, so a source
// can never run a script in the page. Pure functions, no page.
import { parseDiagram } from '../notations/index.js';
import { renderLocal } from '../engines/local-engine.js';

const LONGEST = 480;
const CACHE_MAX = 200;
const cache = new Map();

// The SVG text of a source, or null for an empty source or one that cannot be drawn.
export const diagramSvg = (source) => {
  try {
    if (typeof source !== 'string' || source.trim() === '') return null;
    const model = parseDiagram(source);
    // A source that cannot be read makes the renderer throw; one without a single element is drawn but not shown.
    const svg = renderLocal(model);
    return model.empty ? null : svg;
  } catch {
    return null;
  }
};

// The picture of a source as a data address, or null; the same source is drawn once.
export const diagramUrl = (source) => {
  if (cache.has(source)) return cache.get(source);
  const svg = diagramSvg(source);
  const url = svg && `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  if (cache.size >= CACHE_MAX) cache.clear();
  cache.set(source, url);
  return url;
};

// The size of the item for a source: the proportions of the picture, the longer side at most 480; null when the picture has no size.
export const diagramSize = (source) => {
  const head = diagramSvg(source)?.slice(0, 400) ?? '';
  const w = Number(/\swidth="([\d.]+)"/.exec(head)?.[1]);
  const h = Number(/\sheight="([\d.]+)"/.exec(head)?.[1]);
  if (!(w > 0) || !(h > 0)) return null;
  const k = Math.min(1, LONGEST / Math.max(w, h));
  return { w: Math.max(24, Math.round(w * k)), h: Math.max(24, Math.round(h * k)) };
};
