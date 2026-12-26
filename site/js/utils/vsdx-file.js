// A Microsoft Visio drawing (.vsdx): an Open Packaging Conventions archive with plain XML, written without any library.
// Every block of the DSLKit drawing becomes a shape with text and every line a connector; a straight line is glued to its blocks.
// The blocks and lines are read from the SVG that DSLKit drew, like in the draw.io export; a drawing without blocks gives null.
import { boxOf, colorOf, escapeXml, markerName, num, pathPoints, union } from './drawio-shapes.js';
import { zipFiles } from './zip-writer.js';

const MARGIN = 40;
const DPI = 96;
const STRAIGHT = 8;
const NUMBER = /-?\d+(?:\.\d+)?/g;
// DSLKit marker -> the number of the line end in Visio
const ARROWS = { arrow: 4, open: 1, triangle: 3, diamond: 10, 'diamond-filled': 11, one: 22, many: 29, 'one-many': 29 };
const NS = 'http://schemas.microsoft.com/office/visio/2012/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';

const inches = (pixels) => Math.round((pixels / DPI) * 10000) / 10000;
const cell = (name, value) => `<Cell N="${name}" V="${escapeXml(value)}"/>`;
const rows = (type, points) =>
  points.map(([x, y], index) => `<Row T="${index === 0 ? 'MoveTo' : type}" IX="${index + 1}">${cell('X', x)}${cell('Y', y)}</Row>`).join('');
const geometry = (inner) => `<Section N="Geometry" IX="0">${cell('NoFill', 0)}${cell('NoLine', 0)}${inner}</Section>`;

// The outline of a block in the units of the shape: a rectangle, an ellipse or a rhombus.
const outline = (kind, w, h) => {
  if (kind === 'ellipse')
    return geometry(`<Row T="Ellipse" IX="1">${cell('X', w / 2)}${cell('Y', h / 2)}${cell('A', w)}${cell('B', h / 2)}${cell('C', w / 2)}${cell('D', h)}</Row>`);
  const points =
    kind === 'rhombus'
      ? [
          [0, h / 2],
          [w / 2, h],
          [w, h / 2],
          [w / 2, 0],
          [0, h / 2],
        ]
      : [
          [0, 0],
          [w, 0],
          [w, h],
          [0, h],
          [0, 0],
        ];
  return geometry(rows('LineTo', points));
};

const kindOf = (first) => {
  if (!first) return 'rect';
  if (first.localName === 'ellipse' || first.localName === 'circle') return 'ellipse';
  return first.localName === 'polygon' && first.getAttribute('points').match(NUMBER).length === 8 ? 'rhombus' : 'rect';
};

const blockOf = (group, id, page) => {
  const shapes = [...group.querySelectorAll('rect, ellipse, circle, polygon, path')]
    .map((element) => ({ element, box: boxOf(element) }))
    .filter((item) => item.box && item.box.w > 0 && item.box.h > 0);
  const box = shapes.length > 0 ? union(shapes.map((item) => item.box)) : { x: num(group, 'data-cx') - 40, y: num(group, 'data-cy') - 20, w: 80, h: 40 };
  const first = shapes[0]?.element;
  const fill = colorOf(first?.getAttribute('fill')) ?? '#ffffff';
  const stroke = colorOf(first?.getAttribute('stroke')) ?? '#000000';
  const ink = [...group.querySelectorAll('text')].map((node) => colorOf(node.getAttribute('fill'))).find(Boolean) ?? '#000000';
  const label = [...group.querySelectorAll('text')].map((node) => node.textContent).join('\n');
  const w = inches(box.w);
  const h = inches(box.h);
  return {
    id,
    box,
    xml: `<Shape ID="${id}" Type="Shape" NameU="Block.${id}">${[
      cell('PinX', inches(box.x + box.w / 2 + MARGIN)),
      cell('PinY', inches(page.height - (box.y + box.h / 2 + MARGIN))),
      cell('Width', w),
      cell('Height', h),
      cell('LocPinX', w / 2),
      cell('LocPinY', h / 2),
      cell('FillForegnd', fill),
      cell('LineColor', stroke),
      cell('LineWeight', 0.0104),
      cell('Char', 0),
    ].join(
      '',
    )}<Section N="Character"><Row IX="0">${cell('Color', ink)}${cell('Size', 0.1111)}</Row></Section>${outline(kindOf(first), w, h)}<Text>${escapeXml(label)}</Text></Shape>`,
  };
};

const ends = (path) =>
  ['begin', 'end'].map((side) => {
    const value = path.getAttribute(`marker-${side === 'begin' ? 'start' : 'end'}`);
    return value ? (ARROWS[markerName(value)] ?? ARROWS.arrow) : 0;
  });

const lineOf = (path, id, page, blocks) => {
  const points = pathPoints(path.getAttribute('d'));
  if (points.length < 2) return null;
  const flip = (point) => ({ x: inches(point.x + MARGIN), y: inches(page.height - (point.y + MARGIN)) });
  const [begin, end] = [flip(points[0]), flip(points.at(-1))];
  const [beginArrow, endArrow] = ends(path);
  const caption = path.nextElementSibling?.localName === 'text' ? path.nextElementSibling.textContent : '';
  const style = [
    cell('LineColor', colorOf(path.getAttribute('stroke')) ?? '#000000'),
    cell('LineWeight', 0.0104),
    cell('LinePattern', path.getAttribute('stroke-dasharray') ? 2 : 1),
    cell('BeginArrow', beginArrow),
    cell('EndArrow', endArrow),
  ].join('');
  const text = caption ? `<Text>${escapeXml(caption)}</Text>` : '';
  const inside = (point) =>
    blocks.find(({ box }) => point.x >= box.x - 3 && point.x <= box.x + box.w + 3 && point.y >= box.y - 3 && point.y <= box.y + box.h + 3)?.id;
  // A line whose bends stay within a few pixels of the straight line between its ends is drawn straight, so that it can be glued.
  const [a, b] = [points[0], points.at(-1)];
  const chord = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const bent = points.some((point) => Math.abs((b.x - a.x) * (a.y - point.y) - (a.x - point.x) * (b.y - a.y)) / chord > STRAIGHT);
  if (!bent) {
    const length = Math.hypot(end.x - begin.x, end.y - begin.y);
    const angle = Math.atan2(end.y - begin.y, end.x - begin.x);
    const xml = `<Shape ID="${id}" Type="Shape" NameU="Connector.${id}">${[
      cell('PinX', (begin.x + end.x) / 2),
      cell('PinY', (begin.y + end.y) / 2),
      cell('Width', length),
      cell('Height', 0),
      cell('LocPinX', length / 2),
      cell('LocPinY', 0),
      cell('Angle', angle),
      cell('BeginX', begin.x),
      cell('BeginY', begin.y),
      cell('EndX', end.x),
      cell('EndY', end.y),
      style,
    ].join('')}${geometry(
      rows('LineTo', [
        [0, 0],
        [length, 0],
      ]),
    ).replace(cell('NoFill', 0), cell('NoFill', 1))}${text}</Shape>`;
    return { xml, glue: [inside(points[0]), inside(points.at(-1))] };
  }
  // A line with bends is a free polyline in the box of its points; Visio cannot glue it, so it only lies under the blocks.
  const flipped = points.map(flip);
  const left = Math.min(...flipped.map((point) => point.x));
  const bottom = Math.min(...flipped.map((point) => point.y));
  const w = Math.max(...flipped.map((point) => point.x)) - left;
  const h = Math.max(...flipped.map((point) => point.y)) - bottom;
  const xml = `<Shape ID="${id}" Type="Shape" NameU="Connector.${id}">${[cell('PinX', left + w / 2), cell('PinY', bottom + h / 2), cell('Width', w), cell('Height', h), cell('LocPinX', w / 2), cell('LocPinY', h / 2), style].join('')}${geometry(
    rows(
      'LineTo',
      flipped.map((point) => [point.x - left, point.y - bottom]),
    ),
  ).replace(cell('NoFill', 0), cell('NoFill', 1))}${text}</Shape>`;
  return { xml, glue: [] };
};

const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const relations = (items) =>
  `${head}<Relationships xmlns="${PACKAGE_REL}">${items.map(([id, type, target]) => `<Relationship Id="${id}" Type="${type}" Target="${target}"/>`).join('')}</Relationships>`;

// An SVG drawn by DSLKit -> the bytes of a .vsdx file, or null when the drawing has no blocks to turn into shapes.
export const vsdxFile = ({ title, svg, width, height }) => {
  const groups = [...svg.querySelectorAll('g.notation__node')];
  if (groups.length === 0) return null;
  const page = { width: inches(width + 2 * MARGIN), height: inches(height + 2 * MARGIN) };
  const blocks = groups.map((group, index) => blockOf(group, index + 1, page));
  const lines = [];
  [...svg.querySelectorAll('path.notation__edge')].forEach((path) => {
    const line = lineOf(path, blocks.length + lines.length + 1, page, blocks);
    if (line) lines.push({ ...line, id: blocks.length + lines.length + 1 });
  });
  // The glue ties the begin and the end of a straight line to the blocks, so a moved block drags its lines in Visio.
  const connects = lines.flatMap(({ id, glue }) => [
    glue[0] ? `<Connect FromSheet="${id}" FromCell="BeginX" ToSheet="${glue[0]}" ToCell="PinX"/>` : '',
    glue[1] ? `<Connect FromSheet="${id}" FromCell="EndX" ToSheet="${glue[1]}" ToCell="PinX"/>` : '',
  ]);
  const name = escapeXml(title || 'Diagram');
  const pageXml = `${head}<PageContents xmlns="${NS}" xmlns:r="${REL}" xml:space="preserve"><Shapes>${[...blocks, ...lines].map((item) => item.xml).join('')}</Shapes>${
    connects.some(Boolean) ? `<Connects>${connects.join('')}</Connects>` : ''
  }</PageContents>`;
  return zipFiles([
    {
      name: '[Content_Types].xml',
      data: `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/visio/document.xml" ContentType="application/vnd.ms-visio.drawing.main+xml"/><Override PartName="/visio/pages/pages.xml" ContentType="application/vnd.ms-visio.pages+xml"/><Override PartName="/visio/pages/page1.xml" ContentType="application/vnd.ms-visio.page+xml"/></Types>`,
    },
    { name: '_rels/.rels', data: relations([['rId1', `${REL}/document`, 'visio/document.xml']]) },
    { name: 'visio/document.xml', data: `${head}<VisioDocument xmlns="${NS}" xmlns:r="${REL}" xml:space="preserve"><DocumentSettings/></VisioDocument>` },
    { name: 'visio/_rels/document.xml.rels', data: relations([['rId1', 'http://schemas.microsoft.com/visio/2010/relationships/pages', 'pages/pages.xml']]) },
    {
      name: 'visio/pages/pages.xml',
      data: `${head}<Pages xmlns="${NS}" xmlns:r="${REL}" xml:space="preserve"><Page ID="0" NameU="${name}" Name="${name}"><PageSheet LineStyle="0" FillStyle="0" TextStyle="0">${cell('PageWidth', page.width)}${cell('PageHeight', page.height)}${cell('PageScale', 1)}${cell('DrawingScale', 1)}</PageSheet><Rel r:id="rId1"/></Page></Pages>`,
    },
    { name: 'visio/pages/_rels/pages.xml.rels', data: relations([['rId1', 'http://schemas.microsoft.com/visio/2010/relationships/page', 'page1.xml']]) },
    { name: 'visio/pages/page1.xml', data: pageXml },
  ]);
};
