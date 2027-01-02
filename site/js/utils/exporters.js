import { SVG_SOURCE_ATTRIBUTE, SVG_TEXT_ATTRIBUTE, DRAWIO_SOURCE_ATTRIBUTE, encodeSource, signature } from './embedded-source.js';
import { normalizeLanguage, pick } from './lang.js';
import { stripXmlControl } from './xml-chars.js';

const CODE_TITLE = { ru: 'Код диаграммы', en: 'Diagram code' };
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const DEFAULT_SIZE = { width: 800, height: 600 };

const escapeXml = (text) => stripXmlControl(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// A readable file name from the title of the diagram: letters, marks and digits of any language, parts joined by a hyphen.
// Combining marks stay (Devanagari and Arabic words are not split), the cut never lands inside a surrogate pair,
// and a name that Windows reserves for a device (con, nul, com1) gets a prefix.
const RESERVED_NAME = /^(con|prn|aux|nul|com\d|lpt\d)$/;
// Hyphens at both ends are cut with a loop, so no expression can backtrack.
const trimHyphens = (parts) => {
  let start = 0;
  let end = parts.length;
  while (start < end && parts[start] === '-') start += 1;
  while (end > start && parts[end - 1] === '-') end -= 1;
  return parts.slice(start, end);
};

export const fileName = (title, extension) => {
  const parts = Array.from(
    String(title ?? '')
      .normalize('NFC')
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-'),
  );
  const base = trimHyphens(trimHyphens(parts).slice(0, 60)).join('') || 'diagram';
  return `${RESERVED_NAME.test(base) ? `diagram-${base}` : base}.${extension}`;
};

const positive = (value) => {
  // A share of the parent ("100%") is not a size of the drawing.
  if (
    String(value ?? '')
      .trim()
      .endsWith('%')
  )
    return null;
  const number = Number.parseFloat(value);
  return Number.isFinite(number) && number > 0 ? number : null;
};

// The size of the drawing: the view box first, then the width and height attributes, then a default.
export const sizeOf = (svg) => {
  const box = (svg.getAttribute('viewBox') ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (box.length === 4 && box.every(Number.isFinite) && box[2] > 0 && box[3] > 0) return { width: box[2], height: box[3] };
  return { width: positive(svg.getAttribute('width')) ?? DEFAULT_SIZE.width, height: positive(svg.getAttribute('height')) ?? DEFAULT_SIZE.height };
};

// The text of a stand-alone SVG file: the namespace and a size are always present, so any viewer can open it.
export const serializeSvg = (svg, window, source) => {
  const copy = svg.cloneNode(true);
  // The wide invisible lines that take the pointer in the editor are not part of the picture.
  copy.querySelectorAll('.notation__edge-hit').forEach((node) => node.remove());
  const { width, height } = sizeOf(svg);
  copy.setAttribute('xmlns', SVG_NAMESPACE);
  copy.setAttribute('width', String(width));
  copy.setAttribute('height', String(height));
  if (!copy.getAttribute('viewBox')) copy.setAttribute('viewBox', `0 0 ${width} ${height}`);
  if (source) {
    copy.setAttribute(SVG_SOURCE_ATTRIBUTE, encodeSource(source));
    // A fingerprint of the visible text: when the labels are edited in another program the importer can tell that the stored code is older.
    copy.setAttribute(
      SVG_TEXT_ATTRIBUTE,
      signature(
        [...copy.querySelectorAll('text')].map((node) => node.textContent.replace(/\s+/g, '')),
        0,
      ),
    );
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n${stripXmlControl(new window.XMLSerializer().serializeToString(copy))}`;
};

// A browser gives no image for a canvas that is too long or too large, so a big drawing is saved at a smaller scale.
export const MAX_CANVAS_SIDE = 16384;
export const MAX_CANVAS_AREA = 64_000_000;
export const fittingScale = (width, height, wanted) =>
  Math.min(wanted, MAX_CANVAS_SIDE / width, MAX_CANVAS_SIDE / height, Math.sqrt(MAX_CANVAS_AREA / (width * height)));

// PNG or JPEG: the SVG is loaded as an image and drawn on a canvas with a white background (JPEG has no transparency).
export const rasterize = async ({ svg, window, type = 'image/png', scale = 2, background = '#ffffff' }) => {
  const { width, height } = sizeOf(svg);
  const image = new window.Image();
  const loaded = new Promise((resolve, reject) => {
    image.onload = resolve;
    image.onerror = () => reject(new Error('The drawing could not be converted to an image.'));
  });
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(serializeSvg(svg, window))}`;
  await loaded;
  const canvas = window.document.createElement('canvas');
  const used = fittingScale(width, height, scale);
  // A very small drawing must still give a canvas of at least one pixel, or the browser returns no image.
  canvas.width = Math.max(1, Math.floor(width * used));
  canvas.height = Math.max(1, Math.floor(height * used));
  const context = canvas.getContext('2d');
  context.fillStyle = background;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The canvas gave no image.'))), type, 0.92));
};

const toBase64 = (text) => {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let start = 0; start < bytes.length; start += 8192) binary += String.fromCharCode(...bytes.subarray(start, start + 8192));
  return btoa(binary);
};

// A diagrams.net (draw.io) file: the drawing is placed on the page as one SVG image that can be moved, scaled and annotated.
export const drawioFile = ({ title, svgText, width, height, source }) => {
  const style = `shape=image;imageAspect=0;aspect=fixed;verticalLabelPosition=bottom;verticalAlign=top;image=data:image/svg+xml,${toBase64(svgText)};`;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<mxfile host="DSLKit"${source ? ` ${DRAWIO_SOURCE_ATTRIBUTE}="${encodeSource(source)}"` : ''}>`,
    `<diagram id="dslkit-1" name="${escapeXml(title || 'Diagram')}">`,
    `<mxGraphModel dx="${Math.round(width + 80)}" dy="${Math.round(height + 80)}" grid="1" gridSize="10" guides="1" page="1" pageWidth="${Math.round(width + 80)}" pageHeight="${Math.round(height + 80)}">`,
    '<root><mxCell id="0"/><mxCell id="1" parent="0"/>',
    `<mxCell id="2" value="" style="${escapeXml(style)}" vertex="1" parent="1"><mxGeometry x="40" y="40" width="${Math.round(width)}" height="${Math.round(height)}" as="geometry"/></mxCell>`,
    '</root></mxGraphModel></diagram></mxfile>',
  ].join('\n');
};

// One HTML file with everything inside: the drawing, the code and a little style. It opens without a network and without scripts.
export const htmlFile = ({ title, svgText, source, lang = 'ru', background = '#fff' }) => {
  const heading = escapeXml(title || 'DSLKit');
  const inline = svgText.replace(/^<\?xml[^>]*\?>\s*/, '');
  const codeTitle = pick(CODE_TITLE, lang);
  return `<!doctype html>
<html lang="${normalizeLanguage(lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${heading}</title>
<style>
body{margin:0;padding:24px 16px;font:16px/1.5 system-ui,sans-serif;color:#1c1f2e;background:#f8f9fc}
main{max-width:1000px;margin:0 auto}
h1{font-size:1.4rem;margin:0 0 16px}
figure{margin:0;padding:16px;background:${background};border:1px solid #dde1e9;border-radius:12px;overflow:auto}
figure svg{max-width:100%;height:auto}
h2{font-size:1.1rem;margin:24px 0 8px}
pre{margin:0;padding:16px;background:#fff;border:1px solid #dde1e9;border-radius:12px;overflow:auto;font:14px/1.6 ui-monospace,Consolas,monospace}
</style>
</head>
<body>
<main>
<h1>${heading}</h1>
<figure>${inline}</figure>
<h2>${codeTitle}</h2>
<pre>${escapeXml(source)}</pre>
</main>
</body>
</html>
`;
};
