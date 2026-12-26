// How an item of a board looks: a list of SVG nodes { tag, attrs, text } in the coordinates of the item. The page builds elements from it,
// the preview of a card builds a string, so both draw the same.
import { diagramUrl } from './diagram.js';
import { boundsOf, parseScene, SIZES, wrapText } from './scene.js';

export const FONT_SIZE = 16;
const LINE = 20;
const CHAR = 8.4;
const PAD = 12;

const SHAPES = {
  sticky: ({ w, h }) => ({ tag: 'rect', attrs: { width: w, height: h, rx: 4 } }),
  text: ({ w, h }) => ({ tag: 'rect', attrs: { width: w, height: h } }),
  rect: ({ w, h }) => ({ tag: 'rect', attrs: { width: w, height: h, rx: 6 } }),
  ellipse: ({ w, h }) => ({ tag: 'ellipse', attrs: { cx: w / 2, cy: h / 2, rx: w / 2, ry: h / 2 } }),
  diamond: ({ w, h }) => ({ tag: 'polygon', attrs: { points: `${w / 2},0 ${w},${h / 2} ${w / 2},${h} 0,${h / 2}` } }),
};

// A diagram: a frame and its picture, drawn whole inside the frame; a source that cannot be drawn shows its title.
const diagramNodes = (item) => {
  const frame = { tag: 'rect', attrs: { width: item.w, height: item.h, rx: 4, class: 'board-shape board-shape--diagram' } };
  const url = diagramUrl(item.source);
  if (url === null) {
    const caption = { tag: 'text', attrs: { class: 'board-text board-text--diagram', x: item.w / 2, y: item.h / 2, 'text-anchor': 'middle' } };
    return [frame, { ...caption, text: item.text || item.notation }];
  }
  return [
    frame,
    { tag: 'image', attrs: { href: url, x: 4, y: 4, width: Math.max(1, item.w - 8), height: Math.max(1, item.h - 8), preserveAspectRatio: 'xMidYMid meet' } },
  ];
};

export const shapeOf = (item) => {
  if (!SIZES[item.type]) return [];
  if (item.type === 'diagram') return diagramNodes(item);
  const shape = SHAPES[item.type](item);
  shape.attrs.class = `board-shape board-shape--${item.type}`;
  const lines = wrapText(item.text, (item.w - 2 * PAD) / CHAR);
  // A text that does not fit is cut at the bottom edge, the whole of it is still edited and saved.
  const shown = lines.slice(0, Math.max(1, Math.floor((item.h - PAD) / LINE)));
  const centre = item.type !== 'text' && item.type !== 'sticky';
  const top = centre ? (item.h - shown.length * LINE) / 2 : PAD / 2;
  const x = centre ? item.w / 2 : PAD;
  return [
    shape,
    ...shown.map((line, index) => ({
      tag: 'text',
      attrs: {
        class: `board-text board-text--${item.type}`,
        x,
        y: top + index * LINE + FONT_SIZE,
        'text-anchor': centre ? 'middle' : 'start',
      },
      text: line,
    })),
  ];
};

export const transformOf = (item) => `translate(${item.x} ${item.y})${item.rot ? ` rotate(${item.rot} ${item.w / 2} ${item.h / 2})` : ''}`;
export const byZ = (items) => [...items].sort((a, b) => (a.z ?? 0) - (b.z ?? 0));

const escape = (value) => String(value).replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);
const attributes = (attrs) =>
  Object.entries(attrs)
    .map(([name, value]) => ` ${name}="${escape(value)}"`)
    .join('');

// The styles of the picture of a card: an image cannot read the styles of the page.
const PREVIEW_STYLE =
  '.board-shape{fill:#fff;stroke:#334155;stroke-width:2}.board-shape--sticky{fill:#fde68a;stroke:none}.board-shape--text{fill:none;stroke:none}' +
  '.board-text{font:16px sans-serif;fill:#0f172a}';

// A whole board as a standalone SVG, or null when the source is not a scene or the board is empty.
export const boardSvg = (source) => {
  const scene = parseScene(source);
  const box = scene && boundsOf(scene.items);
  if (!box) return null;
  const items = byZ(scene.items)
    .map((item) => {
      const nodes = shapeOf(item).map((node) => `<${node.tag}${attributes(node.attrs)}>${node.text === undefined ? '' : escape(node.text)}</${node.tag}>`);
      return nodes.length > 0 ? `<g transform="${transformOf(item)}">${nodes.join('')}</g>` : '';
    })
    .join('');
  const view = `${box.x - 10} ${box.y - 10} ${box.w + 20} ${box.h + 20}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}" width="${box.w + 20}" height="${box.h + 20}"><style>${PREVIEW_STYLE}</style>${items}</svg>`;
};

// The frame and the two handles round a single selected item, in the coordinates of the item and sized in screen pixels (k is the scale).
export const overlayNodes = (item, k) => [
  { tag: 'rect', attrs: { class: 'board-frame', width: item.w, height: item.h, 'stroke-width': 1.5 / k } },
  { tag: 'line', attrs: { class: 'board-frame', x1: item.w / 2, y1: 0, x2: item.w / 2, y2: -26 / k, 'stroke-width': 1.5 / k } },
  { tag: 'circle', attrs: { class: 'board-handle', 'data-handle': 'rotate', cx: item.w / 2, cy: -26 / k, r: 8 / k, 'stroke-width': 1.5 / k } },
  {
    tag: 'rect',
    attrs: { class: 'board-handle', 'data-handle': 'resize', x: item.w - 7 / k, y: item.h - 7 / k, width: 14 / k, height: 14 / k, 'stroke-width': 1.5 / k },
  },
];

// The place and the size of the text field that edits an item, in pixels of the canvas, for the view { x, y, k }.
export const editorStyle = (item, view) => ({
  left: `${item.x * view.k + view.x}px`,
  top: `${item.y * view.k + view.y}px`,
  width: `${item.w * view.k}px`,
  height: `${item.h * view.k}px`,
  fontSize: `${FONT_SIZE * view.k}px`,
});
