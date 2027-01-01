// A diagrams.net file with real shapes: every block of the drawing becomes a shape and every line a connector, so the file can be edited in draw.io.
// The blocks and lines are read from the SVG that DSLKit drew (g.notation__node and path.notation__edge). A drawing of another kind has none,
// and the caller then falls back to the picture.
import { DRAWIO_SIGNATURE_ATTRIBUTE, DRAWIO_SOURCE_ATTRIBUTE, encodeSource, signature } from './embedded-source.js';
import { stripXmlControl } from './xml-chars.js';

const OFFSET = 40;
const NUMBER = /-?\d+(?:\.\d+)?/g;
// DSLKit marker -> [draw.io arrow, filled]
const MARKERS = {
  arrow: ['classic', 1],
  open: ['open', 0],
  triangle: ['block', 0],
  diamond: ['diamond', 0],
  'diamond-filled': ['diamond', 1],
  one: ['ERone', 1],
  many: ['ERmany', 1],
  'one-many': ['ERoneToMany', 1],
};

// The points of a path with absolute commands (M L H V Q C Z): every pair of coordinates, with H and V completed from the current point.
export const pathPoints = (d) => {
  const points = [];
  let at = { x: 0, y: 0 };
  for (const [, command, rest] of String(d).matchAll(/([MLHVQCZ])([^MLHVQCZ]*)/g)) {
    const values = rest.match(NUMBER)?.map(Number) ?? [];
    if (command === 'H') at = { x: values.at(-1), y: at.y };
    else if (command === 'V') at = { x: at.x, y: values.at(-1) };
    else if (command !== 'Z') {
      for (let index = 0; index + 1 < values.length; index += 2) points.push({ x: values[index], y: values[index + 1] });
      at = points.at(-1);
    }
    if (command === 'H' || command === 'V') points.push(at);
  }
  return points;
};

export const escapeXml = (text) =>
  stripXmlControl(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\r?\n/g, '&#10;');
export const num = (element, name) => Number.parseFloat(element.getAttribute(name)) || 0;
export const colorOf = (value) => (/^#[0-9a-f]{3,6}$/i.test(String(value)) ? value : null);

// The corners of one shape element as a box, or null for an element that draws no area.
export const boxOf = (element) => {
  const tag = element.localName;
  if (tag === 'rect') return { x: num(element, 'x'), y: num(element, 'y'), w: num(element, 'width'), h: num(element, 'height') };
  if (tag === 'ellipse')
    return { x: num(element, 'cx') - num(element, 'rx'), y: num(element, 'cy') - num(element, 'ry'), w: 2 * num(element, 'rx'), h: 2 * num(element, 'ry') };
  if (tag === 'circle')
    return { x: num(element, 'cx') - num(element, 'r'), y: num(element, 'cy') - num(element, 'r'), w: 2 * num(element, 'r'), h: 2 * num(element, 'r') };
  const values = (element.getAttribute('points') ?? '').match(NUMBER)?.map(Number) ?? [];
  const points =
    tag === 'polygon'
      ? values.map((value, index) => ({ x: value, y: values[index + 1] })).filter((_, index) => index % 2 === 0)
      : pathPoints(element.getAttribute('d'));
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  if (points.length === 0) return null;
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
};

export const union = (boxes) => {
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return { x, y, w: Math.max(...boxes.map((box) => box.x + box.w)) - x, h: Math.max(...boxes.map((box) => box.y + box.h)) - y };
};

// The font of the label: the family that the style of the drawing chose and the size of the text.
const fontStyle = (label) => {
  const family = label?.style.fontFamily.split(',')[0].replace(/['"]/g, '').trim();
  const size = Number.parseFloat(label?.getAttribute('font-size') ?? '');
  return [family ? `fontFamily=${family}` : null, size > 0 ? `fontSize=${Math.round(size)}` : null];
};

const shapeStyle = (group, first) => {
  const kind =
    first.localName === 'ellipse' || first.localName === 'circle'
      ? 'ellipse'
      : first.localName === 'polygon' && first.getAttribute('points').match(NUMBER).length === 8
        ? 'rhombus'
        : null;
  const fill = colorOf(first.getAttribute('fill'));
  const stroke = colorOf(first.getAttribute('stroke'));
  const text = [...group.querySelectorAll('text')].map((node) => colorOf(node.getAttribute('fill'))).find(Boolean);
  const rounded = num(first, 'rx') > 0 && first.localName === 'rect';
  return [
    kind ?? `rounded=${rounded ? 1 : 0}`,
    'whiteSpace=wrap',
    'html=0',
    fill ? `fillColor=${fill}` : 'fillColor=#ffffff',
    stroke ? `strokeColor=${stroke}` : null,
    text ? `fontColor=${text}` : null,
    ...fontStyle(group.querySelector('text')),
  ]
    .filter(Boolean)
    .join(';');
};

export const markerName = (value) => /#m-([\w-]+)/.exec(value)?.[1] ?? null;

// An SVG drawn by DSLKit -> the text of a .drawio file, or null when the drawing has no blocks to turn into shapes.
export const drawioShapesFile = ({ title, svg, width, height, source }) => {
  const groups = [...svg.querySelectorAll('g.notation__node')];
  if (groups.length === 0) return null;
  const nodes = groups.map((group, index) => {
    const shapes = [...group.querySelectorAll('rect, ellipse, circle, polygon, path')]
      .map((element) => ({ element, box: boxOf(element) }))
      .filter((item) => item.box && item.box.w > 0 && item.box.h > 0);
    const boxes = shapes.map((item) => item.box);
    const box = boxes.length > 0 ? union(boxes) : { x: num(group, 'data-cx') - 40, y: num(group, 'data-cy') - 20, w: 80, h: 40 };
    const label = [...group.querySelectorAll('text')].map((node) => node.textContent).join('\n');
    // A caption under the shape (the name of an event) stays under the shape in draw.io too.
    const below = [...group.querySelectorAll('text')].some((node) => num(node, 'y') > box.y + box.h);
    const style = shapes.length > 0 ? shapeStyle(group, shapes[0].element) : 'rounded=0;whiteSpace=wrap;html=0';
    return { id: `n${index + 2}`, box, label, style: below ? `${style};verticalLabelPosition=bottom;verticalAlign=top` : style };
  });
  const inside = (point) =>
    nodes.find(({ box }) => point.x >= box.x - 3 && point.x <= box.x + box.w + 3 && point.y >= box.y - 3 && point.y <= box.y + box.h + 3)?.id;
  const cells = nodes.map(
    ({ id, box, label, style }) =>
      `<mxCell id="${id}" value="${escapeXml(label)}" style="${escapeXml(style)}" vertex="1" parent="1"><mxGeometry x="${Math.round(box.x + OFFSET)}" y="${Math.round(box.y + OFFSET)}" width="${Math.round(box.w)}" height="${Math.round(box.h)}" as="geometry"/></mxCell>`,
  );
  let edgeCount = 0;
  [...svg.querySelectorAll('path.notation__edge')].forEach((path, index) => {
    const points = pathPoints(path.getAttribute('d'));
    if (points.length < 2) return;
    edgeCount += 1;
    const from = points[0];
    const to = points.at(-1);
    const caption = path.nextElementSibling?.localName === 'text' ? path.nextElementSibling.textContent : '';
    const arrow = (side) => {
      const value = path.getAttribute(`marker-${side}`);
      if (!value) return `${side}Arrow=none`;
      const [name, filled] = MARKERS[markerName(value)] ?? MARKERS.arrow;
      return `${side}Arrow=${name};${side}Fill=${filled}`;
    };
    const style = ['edgeStyle=none', path.getAttribute('stroke-dasharray') ? 'dashed=1' : null, arrow('end'), arrow('start')].filter(Boolean).join(';');
    const source = inside(from);
    const target = inside(to);
    const point = (name, at) => `<mxPoint x="${Math.round(at.x + OFFSET)}" y="${Math.round(at.y + OFFSET)}" as="${name}"/>`;
    const bend =
      points.length >= 3 ? `<Array as="points"><mxPoint x="${Math.round(points[1].x + OFFSET)}" y="${Math.round(points[1].y + OFFSET)}"/></Array>` : '';
    cells.push(
      `<mxCell id="e${index + 1}" value="${escapeXml(caption)}" style="${escapeXml(style)}" edge="1" parent="1"${source ? ` source="${source}"` : ''}${target ? ` target="${target}"` : ''}><mxGeometry relative="1" as="geometry">${point('sourcePoint', from)}${point('targetPoint', to)}${bend}</mxGeometry></mxCell>`,
    );
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<mxfile host="DSLKit"${
      source
        ? ` ${DRAWIO_SOURCE_ATTRIBUTE}="${encodeSource(source)}" ${DRAWIO_SIGNATURE_ATTRIBUTE}="${signature(
            nodes.map((node) => node.label),
            edgeCount,
          )}"`
        : ''
    }>`,
    `<diagram id="dslkit-1" name="${escapeXml(title || 'Diagram')}">`,
    `<mxGraphModel dx="${Math.round(width + 80)}" dy="${Math.round(height + 80)}" grid="1" gridSize="10" guides="1" page="1" pageWidth="${Math.round(width + 80)}" pageHeight="${Math.round(height + 80)}">`,
    '<root><mxCell id="0"/><mxCell id="1" parent="0"/>',
    ...cells,
    '</root></mxGraphModel></diagram></mxfile>',
  ].join('\n');
};
