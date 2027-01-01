import { contrast, luminance } from './contrast.js';
import { isColor, normalizeColor } from './color.js';
import { sizeOf } from './exporters.js';
import { pick } from './lang.js';

// Themes of a diagram (FT3): the colours of the drawing change, the shapes do not.
// The notations draw with a few fixed colours; a theme replaces them, and the text always gets the colour that reads best on what lies under it.
export const THEME_IDS = ['light', 'dark', 'gost', 'print'];
export const DEFAULT_THEME = 'light';
export const MIN_TEXT_CONTRAST = 4.5;
export const MIN_LINE_CONTRAST = 3;

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const NAMES = {
  light: { ru: 'Светлая', en: 'Light' },
  dark: { ru: 'Тёмная', en: 'Dark' },
  gost: { ru: 'ГОСТ (чёрное на белом)', en: 'GOST (black on white)' },
  print: { ru: 'Печать ч/б', en: 'Print, black and white' },
};

// "page" is the background, "surface" the fill of a block (the notations use white), "ink" the lines and the text, "muted" the secondary lines.
const PALETTES = {
  light: { page: '#ffffff', surface: '#ffffff', ink: '#1e293b', muted: '#475569', soft: '#f1f5f9', faint: '#94a3b8' },
  dark: { page: '#111827', surface: '#1f2937', ink: '#e5e7eb', muted: '#cbd5e1', soft: '#374151', faint: '#94a3b8' },
  gost: { page: '#ffffff', surface: '#ffffff', ink: '#000000', muted: '#000000', soft: '#ffffff', faint: '#404040' },
  print: { page: '#ffffff', surface: '#ffffff', ink: '#000000', muted: '#262626', soft: '#f2f2f2', faint: '#595959' },
};

// The colours that the engines of the notations write themselves; any other colour is a choice of the author of the diagram.
const KNOWN = { '#ffffff': 'surface', '#1e293b': 'ink', '#0f172a': 'ink', '#475569': 'muted', '#f1f5f9': 'soft', '#94a3b8': 'faint' };
const GRAY_FILL_THEMES = new Set(['print']);
const NO_COLOR_THEMES = new Set(['gost']);

export const themeName = (id, lang) => pick(NAMES[id] ?? NAMES[DEFAULT_THEME], lang);
export const paletteOf = (id) => PALETTES[id] ?? PALETTES[DEFAULT_THEME];
export const isTheme = (id) => THEME_IDS.includes(id);

const gray = (value) => {
  const part = Math.round(value * 255)
    .toString(16)
    .padStart(2, '0');
  return `#${part}${part}${part}`;
};

// The new colour for one colour of the drawing, or null when it stays.
export const mapColor = (theme, color, role) => {
  if (!isColor(color)) return null;
  const palette = paletteOf(theme);
  const hex = normalizeColor(color);
  const known = KNOWN[hex];
  if (known) return palette[known];
  if (NO_COLOR_THEMES.has(theme)) return role === 'stroke' ? palette.ink : palette.surface;
  if (GRAY_FILL_THEMES.has(theme)) return role === 'stroke' ? palette.ink : gray(0.85 + 0.15 * luminance(hex));
  return null;
};

const fillOf = (node) => {
  const value = node.getAttribute('fill');
  return isColor(value) ? normalizeColor(value) : null;
};

const num = (node, name) => Number.parseFloat(node.getAttribute(name) ?? '0') || 0;

// Whether a rectangle, a circle or an ellipse covers the point; a shape without simple bounds (a polygon, a path) is a weaker match and answers null.
const covers = (shape, x, y) => {
  const tag = shape.tagName.toLowerCase();
  if (tag === 'rect')
    return x >= num(shape, 'x') && x <= num(shape, 'x') + num(shape, 'width') && y >= num(shape, 'y') && y <= num(shape, 'y') + num(shape, 'height');
  if (tag === 'circle' || tag === 'ellipse') {
    const rx = num(shape, tag === 'circle' ? 'r' : 'rx');
    const ry = num(shape, tag === 'circle' ? 'r' : 'ry');
    return rx > 0 && ry > 0 && ((x - num(shape, 'cx')) / rx) ** 2 + ((y - num(shape, 'cy')) / ry) ** 2 <= 1;
  }
  return null;
};

// The colour behind a text: the topmost simple shape that covers it, else a filled polygon or path of the nearest group, else the page.
export const backdrop = (textNode, page) => {
  const x = num(textNode, 'x');
  const y = num(textNode, 'y');
  for (let group = textNode.parentElement; group && group.tagName.toLowerCase() !== 'svg'; group = group.parentElement) {
    const filled = [...group.querySelectorAll('rect, circle, ellipse, polygon, path')].filter(
      (shape) => !shape.closest('marker, defs') && fillOf(shape) && shape.getAttribute('fill-opacity') !== '0.01',
    );
    const under = filled.filter((shape) => covers(shape, x, y) === true).pop() ?? filled.find((shape) => covers(shape, x, y) === null);
    if (under) return fillOf(under);
  }
  return page;
};

// The text colour: the ink of the theme when it reads well, otherwise black or white, whichever reads better.
export const readableOn = (background, ink) => {
  if (contrast(ink, background) >= MIN_TEXT_CONTRAST) return ink;
  return contrast('#000000', background) >= contrast('#ffffff', background) ? '#000000' : '#ffffff';
};

// A copy of the drawing in the colours of the theme with a background of the page; the original is not touched.
export const themeSvg = (svg, theme) => {
  const id = isTheme(theme) ? theme : DEFAULT_THEME;
  const copy = svg.cloneNode(true);
  if (id === DEFAULT_THEME) return copy;
  const palette = paletteOf(id);
  copy.querySelectorAll('[fill], [stroke]').forEach((node) => {
    ['fill', 'stroke'].forEach((role) => {
      const mapped = mapColor(id, node.getAttribute(role), role);
      if (mapped) node.setAttribute(role, mapped);
    });
  });
  copy.querySelectorAll('text').forEach((node) => {
    node.setAttribute('fill', readableOn(backdrop(node, palette.page), palette.ink));
  });
  const { width, height } = sizeOf(svg);
  const background = copy.ownerDocument.createElementNS(SVG_NAMESPACE, 'rect');
  background.setAttribute('data-theme-background', id);
  ['x', 'y'].forEach((name) => background.setAttribute(name, '0'));
  background.setAttribute('width', String(width));
  background.setAttribute('height', String(height));
  background.setAttribute('fill', palette.page);
  copy.insertBefore(background, copy.firstChild);
  copy.setAttribute('data-theme', id);
  return copy;
};
