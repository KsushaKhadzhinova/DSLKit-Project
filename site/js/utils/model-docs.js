// Documentation made from the model of a diagram: Markdown, a Word file (.docx) and a PDF sheet, laid out by GOST:
// a frame (20 mm on the left, 5 mm on the other sides, GOST 2.104), a title block, the caption "Рисунок N – ..." under the figure
// and "Таблица N – ..." above a table (GOST 7.32). The pieces are written by hand, so no library is needed.
import { NOTATIONS, parseDiagram } from '../notations/index.js';
import { escapeXml } from './drawio-shapes.js';
import { normalizeLanguage } from './lang.js';
import { zipFiles } from './zip-writer.js';

const TEXT = {
  ru: {
    untitled: 'Без названия',
    figure: (n, title) => `Рисунок ${n} – ${title}`,
    table: (n, title) => `Таблица ${n} – ${title}`,
    intro: (notation, nodes, edges) => `Диаграмма построена в нотации «${notation}»: блоков – ${nodes}, связей – ${edges}.`,
    blocks: 'Блоки диаграммы',
    links: 'Связи диаграммы',
    cols: { id: 'Идентификатор', kind: 'Тип', label: 'Текст', from: 'Откуда', to: 'Куда', link: 'Подпись' },
    code: 'Код диаграммы',
    stamp: { title: 'Наименование', notation: 'Нотация', date: 'Дата', sheet: 'Лист' },
    empty: 'нет',
  },
  en: {
    untitled: 'Untitled',
    figure: (n, title) => `Figure ${n} – ${title}`,
    table: (n, title) => `Table ${n} – ${title}`,
    intro: (notation, nodes, edges) => `The diagram is drawn in the notation "${notation}": ${nodes} blocks, ${edges} links.`,
    blocks: 'Blocks of the diagram',
    links: 'Links of the diagram',
    cols: { id: 'Identifier', kind: 'Type', label: 'Text', from: 'From', to: 'To', link: 'Label' },
    code: 'Diagram code',
    stamp: { title: 'Title', notation: 'Notation', date: 'Date', sheet: 'Sheet' },
    empty: 'none',
  },
};

// The facts of the documentation: the title, the notation, and a table of blocks and a table of links.
export const docModel = (source, lang, date = '') => {
  const code = normalizeLanguage(lang);
  const words = TEXT[code];
  const diagram = parseDiagram(source);
  const nodes = diagram.nodes ?? [];
  const edges = diagram.edges ?? [];
  const label = (id) => nodes.find((node) => node.id === id)?.label || id;
  return {
    lang: code,
    words,
    source,
    date,
    title: diagram.title || words.untitled,
    notation: NOTATIONS[diagram.notation].name[code],
    blocks: nodes.map((node) => [node.id, node.kind, node.label || words.empty]),
    links: edges.map((edge) => [label(edge.from), label(edge.to), edge.label || words.empty]),
  };
};

const cellText = (value) => String(value).replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const mdTable = (head, rows) =>
  [`| ${head.join(' | ')} |`, `|${head.map(() => ' --- ').join('|')}|`, ...rows.map((row) => `| ${row.map(cellText).join(' | ')} |`)].join('\n');

// Markdown: the title, the figure, the tables with captions above and the code. figure is the file name of the picture, or '' for none.
export const markdownDoc = (model, figure = '') => {
  const { words, title } = model;
  const parts = [`# ${title}`, words.intro(model.notation, model.blocks.length, model.links.length)];
  if (figure) parts.push(`![${words.figure(1, title)}](${figure})`, `*${words.figure(1, title)}*`);
  parts.push(`**${words.table(1, words.blocks)}**`, mdTable([words.cols.id, words.cols.kind, words.cols.label], model.blocks));
  parts.push(`**${words.table(2, words.links)}**`, mdTable([words.cols.from, words.cols.to, words.cols.link], model.links));
  parts.push(`## ${words.code}`, `\`\`\`\n${model.source.replace(/\r?\n$/, '')}\n\`\`\``);
  return `${parts.join('\n\n')}\n`;
};

const MM = 96 / 25.4;
// The sheet for the PDF as one SVG: the frame, the drawing, the caption and the title block of GOST 2.104 (185 x 15 mm, bottom right).
// drawing is the markup of the SVG of the diagram (without the XML line), width and height are its size.
// Cuts a value into at most two lines of `size` characters (a long word is broken, the tail gets an ellipsis).
const wrapText = (value, size) => {
  const text = String(value);
  if (text.length <= size) return [text];
  const cut = text.lastIndexOf(' ', size) > 0 ? text.lastIndexOf(' ', size) : size;
  const first = text.slice(0, cut).trim();
  const rest = text.slice(cut).trim();
  return [first, rest.length > size ? `${rest.slice(0, size - 1)}…` : rest];
};

export const sheetSvg = (model, drawing, width, height) => {
  const { words } = model;
  const landscape = width >= height;
  const [w, h] = (landscape ? [297, 210] : [210, 297]).map((mm) => mm * MM);
  const left = 20 * MM;
  const edge = 5 * MM;
  const frame = { x: left, y: edge, w: w - left - edge, h: h - 2 * edge };
  const stampW = Math.min(185 * MM, frame.w);
  const stampH = 15 * MM;
  const stampX = frame.x + frame.w - stampW;
  const stampY = frame.y + frame.h - stampH;
  const captionH = 12 * MM;
  const area = { x: frame.x + 5 * MM, y: frame.y + 5 * MM, w: frame.w - 10 * MM, h: stampY - frame.y - 10 * MM - captionH };
  const scale = Math.min(area.w / width, area.h / height);
  const [dw, dh] = [width * scale, height * scale];
  const dx = area.x + (area.w - dw) / 2;
  const dy = area.y;
  const placed = (_, attrs) => {
    const bare = attrs.replace(/\s(?:x|y|width|height|preserveAspectRatio)="[^"]*"/g, '');
    const box = /\sviewBox="/.test(bare) ? '' : ` viewBox="0 0 ${width} ${height}"`;
    return `<svg x="${dx}" y="${dy}" width="${dw}" height="${dh}" preserveAspectRatio="xMidYMid meet"${box}${bare}>`;
  };
  const inner = drawing.replace(/^<\?xml[^>]*\?>\s*/, '').replace(/^<svg\b([^>]*)>/, placed);
  const cells = [
    [words.stamp.title, model.title, 0.46],
    [words.stamp.notation, model.notation, 0.28],
    [words.stamp.date, model.date, 0.16],
    [words.stamp.sheet, 'A4', 0.1],
  ];
  let at = stampX;
  const boxes = cells
    .map(([key, value, share]) => {
      const cw = stampW * share;
      const x = at;
      at += cw;
      const lines = wrapText(value, Math.floor((cw - 8) / 6.5));
      const rows = lines.map((line, i) => `<tspan x="${x + 4}" dy="${i ? 13 : 0}">${escapeXml(line)}</tspan>`).join('');
      return `<rect x="${x}" y="${stampY}" width="${cw}" height="${stampH}" fill="none" stroke="#000" stroke-width="1"/><text x="${x + 4}" y="${stampY + 12}" font-size="9" fill="#444">${escapeXml(key)}</text><text x="${x + 4}" y="${stampY + 26}" font-size="12" fill="#000">${rows}</text>`;
    })
    .join('');
  const caption = escapeXml(words.figure(1, model.title));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="Times New Roman, serif"><rect width="${w}" height="${h}" fill="#fff"/><rect x="${frame.x}" y="${frame.y}" width="${frame.w}" height="${frame.h}" fill="none" stroke="#000" stroke-width="2"/>${inner}<text x="${frame.x + frame.w / 2}" y="${dy + dh + 8 * MM}" text-anchor="middle" font-size="14" fill="#000">${caption}</text>${boxes}</svg>`;
};

const NS_W =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const TEXT_TWIPS = 9355; // 21 cm minus 20 mm and 15 mm of margins
const LOCALE = { ru: 'ru-RU', en: 'en-US' };
const EMU = 9525; // one pixel at 96 dpi

const run = (text, props = '') => `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
const para = (inner, props = '') => `<w:p><w:pPr>${props}</w:pPr>${inner}</w:p>`;
const row = (cells, widths, header) =>
  `<w:tr>${cells
    .map(
      (text, i) =>
        `<w:tc><w:tcPr><w:tcW w:w="${widths[i]}" w:type="dxa"/></w:tcPr>${para(run(text, header ? '<w:b/>' : ''), '<w:spacing w:before="0" w:after="0"/><w:ind w:firstLine="0"/>')}</w:tc>`,
    )
    .join('')}</w:tr>`;
const table = (head, rows) => {
  const widths = head.map((_, i) => Math.floor(TEXT_TWIPS / head.length) + (i === 0 ? TEXT_TWIPS % head.length : 0));
  const borders = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
    .map((side) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="000000"/>`)
    .join('');
  return `<w:tbl><w:tblPr><w:tblW w:w="${TEXT_TWIPS}" w:type="dxa"/><w:tblBorders>${borders}</w:tblBorders></w:tblPr><w:tblGrid>${widths.map((x) => `<w:gridCol w:w="${x}"/>`).join('')}</w:tblGrid>${row(head, widths, true)}${rows.map((r) => row(r, widths, false)).join('')}</w:tbl>`;
};
const picture = (width, height) => {
  const scale = Math.min(1, (TEXT_TWIPS * 635) / (width * EMU), (14 * 360000) / (height * EMU));
  const [cx, cy] = [Math.round(width * EMU * scale), Math.round(height * EMU * scale)];
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="1" name="figure"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="figure.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdImg"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
};

// The title block of GOST 2.104 as a table in the footer; the border of the page surrounds it, so the frame holds the block.
const stampTable = (model) => {
  const { stamp } = model.words;
  const cells = [
    [stamp.title, model.title, 4300],
    [stamp.notation, model.notation, 2600],
    [stamp.date, model.date, 1500],
  ];
  const borders = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
    .map((side) => `<w:${side} w:val="single" w:sz="6" w:space="0" w:color="000000"/>`)
    .join('');
  const tight = '<w:spacing w:before="0" w:after="0"/><w:ind w:firstLine="0"/>';
  const labels = cells.map(
    ([key, , width]) => `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/></w:tcPr>${para(run(key, '<w:sz w:val="16"/>'), tight)}</w:tc>`,
  );
  const values = cells.map(
    ([, value, width]) => `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/></w:tcPr>${para(run(value, '<w:sz w:val="24"/>'), tight)}</w:tc>`,
  );
  const page = `<w:tc><w:tcPr><w:tcW w:w="955" w:type="dxa"/><w:vMerge w:val="restart"/></w:tcPr>${para(run(stamp.sheet, '<w:sz w:val="16"/>'), tight)}${para('<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText>PAGE</w:instrText></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>', tight)}</w:tc>`;
  const merged = '<w:tc><w:tcPr><w:tcW w:w="955" w:type="dxa"/><w:vMerge/></w:tcPr><w:p/></w:tc>';
  return `<w:tbl><w:tblPr><w:tblW w:w="9355" w:type="dxa"/><w:tblBorders>${borders}</w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="4300"/><w:gridCol w:w="2600"/><w:gridCol w:w="1500"/><w:gridCol w:w="955"/></w:tblGrid><w:tr>${labels.join('')}${page}</w:tr><w:tr>${values.join('')}${merged}</w:tr></w:tbl>`;
};

// A Word file: the title, the figure with its caption under it, the two tables with captions above them, the code, the frame and the title block.
// png is the picture of the diagram (bytes) with its pixel size.
export const docxFile = (model, png, width, height) => {
  const { words, title } = model;
  const body = 'Times New Roman';
  const caption = (text, keep) =>
    para(run(text), `${keep ? '<w:keepNext/>' : ''}<w:spacing w:before="120" w:after="120"/><w:ind w:firstLine="0"/><w:jc w:val="center"/>`);
  const lead = '<w:spacing w:after="0" w:line="360" w:lineRule="auto"/><w:ind w:firstLine="709"/><w:jc w:val="both"/>';
  const code = model.source
    .replace(/\r?\n$/, '')
    .split(/\r?\n/)
    .map((line) =>
      para(
        run(line, '<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:cs="Courier New"/><w:sz w:val="20"/>'),
        '<w:spacing w:before="0" w:after="0"/><w:ind w:firstLine="0"/>',
      ),
    )
    .join('');
  const content = [
    para(run(title, '<w:b/>'), '<w:keepNext/><w:spacing w:before="0" w:after="240"/><w:ind w:firstLine="0"/><w:jc w:val="center"/>'),
    para(run(words.intro(model.notation, model.blocks.length, model.links.length)), lead),
    para(picture(width, height), '<w:keepNext/><w:spacing w:before="120" w:after="0"/><w:ind w:firstLine="0"/><w:jc w:val="center"/>'),
    caption(words.figure(1, title), false),
    caption(words.table(1, words.blocks), true),
    table([words.cols.id, words.cols.kind, words.cols.label], model.blocks),
    caption(words.table(2, words.links), true),
    table([words.cols.from, words.cols.to, words.cols.link], model.links),
    para(run(words.code, '<w:b/>'), '<w:keepNext/><w:spacing w:before="240" w:after="120"/><w:ind w:firstLine="0"/>'),
    code,
  ].join('');
  // 20 mm on the left, 15 mm on the right (the text of the report is laid out like this), 5 mm of the frame from the edge of the sheet on the other sides.
  const section = `<w:sectPr><w:footerReference w:type="default" r:id="rIdFoot"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="567" w:right="567" w:bottom="567" w:left="1134" w:header="0" w:footer="0" w:gutter="0"/><w:pgBorders w:offsetFrom="text"><w:top w:val="single" w:sz="12" w:space="0" w:color="000000"/><w:left w:val="single" w:sz="12" w:space="0" w:color="000000"/><w:bottom w:val="single" w:sz="12" w:space="0" w:color="000000"/><w:right w:val="single" w:sz="12" w:space="0" w:color="000000"/></w:pgBorders></w:sectPr>`;
  const styles = `<w:styles ${NS_W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${body}" w:hAnsi="${body}" w:cs="${body}" w:eastAsia="${body}"/><w:sz w:val="28"/><w:lang w:val="${LOCALE[model.lang]}"/></w:rPr></w:rPrDefault></w:docDefaults></w:styles>`;
  const rels = (items) =>
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.map(([id, type, target]) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`).join('')}</Relationships>`;
  const xml = (inner) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${inner}`;
  return zipFiles([
    {
      name: '[Content_Types].xml',
      data: xml(
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>',
      ),
    },
    { name: '_rels/.rels', data: rels([['rId1', 'officeDocument', 'word/document.xml']]) },
    { name: 'word/document.xml', data: xml(`<w:document ${NS_W}><w:body>${content}${section}</w:body></w:document>`) },
    { name: 'word/styles.xml', data: xml(styles) },
    { name: 'word/footer1.xml', data: xml(`<w:ftr ${NS_W}>${stampTable(model)}</w:ftr>`) },
    {
      name: 'word/_rels/document.xml.rels',
      data: rels([
        ['rIdStyles', 'styles', 'styles.xml'],
        ['rIdFoot', 'footer', 'footer1.xml'],
        ['rIdImg', 'image', 'media/figure.png'],
      ]),
    },
    { name: 'word/media/figure.png', data: png },
  ]);
};
