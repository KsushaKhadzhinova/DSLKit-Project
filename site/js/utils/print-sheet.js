// A page for printing: the drawing on a sheet of a chosen size and orientation, with no frame, a simple frame, or a frame with a title block.
// The page is plain HTML with an @page rule, so the browser dialog opens with the right paper already set.
import { escapeXml } from './drawio-shapes.js';
import { normalizeLanguage } from './lang.js';

// Sheet sizes in millimetres, the short side first.
export const SHEETS = { A5: [148, 210], A4: [210, 297], A3: [297, 420], A2: [420, 594], Letter: [216, 279] };
export const FRAMES = ['none', 'simple', 'stamp'];
export const ORIENTATIONS = ['auto', 'portrait', 'landscape'];

const TEXT = {
  ru: { title: 'Наименование', notation: 'Нотация', date: 'Дата', sheet: 'Лист', untitled: 'Без названия' },
  en: { title: 'Title', notation: 'Notation', date: 'Date', sheet: 'Sheet', untitled: 'Untitled' },
};

// The orientation that fits the drawing when the choice is "auto": a wide drawing lies, a tall one stands.
export const orientationFor = (orientation, width, height) => (orientation === 'auto' ? (width >= height ? 'landscape' : 'portrait') : orientation);

const DEFAULTS = { sheet: 'A4', orientation: 'auto', frame: 'simple', notation: '', date: '' };
const stampOf = (words, cells) =>
  `<table class="stamp"><tr>${cells.map(([key, value]) => `<th>${words[key]}</th><td>${escapeXml(value)}</td>`).join('')}</tr></table>`;

export const printPage = (options) => {
  const { title, svgText, width, height, sheet, orientation, frame, notation, date } = { ...DEFAULTS, ...options };
  const lang = normalizeLanguage(options.lang);
  const [short, long] = SHEETS[sheet] ?? SHEETS.A4;
  const kind = orientationFor(ORIENTATIONS.includes(orientation) ? orientation : 'auto', width, height);
  const [w, h] = kind === 'landscape' ? [long, short] : [short, long];
  const words = TEXT[lang];
  const name = escapeXml(title || words.untitled);
  const framed = frame === 'simple' || frame === 'stamp';
  const stamp =
    frame === 'stamp'
      ? stampOf(words, [
          ['title', title || words.untitled],
          ['notation', notation],
          ['date', date],
          ['sheet', sheet],
        ])
      : '';
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<title>${name}</title>
<style>
@page{size:${w}mm ${h}mm;margin:0}
html,body{margin:0;padding:0;background:#fff;color:#000;font:3.5mm/1.3 sans-serif}
.sheet{box-sizing:border-box;width:${w}mm;height:${h}mm;padding:${framed ? '5mm' : '10mm'};display:flex;flex-direction:column}
.frame{flex:1;min-height:0;display:flex;flex-direction:column;${framed ? 'border:0.5mm solid #000' : ''}}
.drawing{flex:1;min-height:0;padding:3mm;display:flex}
.drawing svg{width:100%;height:100%}
.stamp{border-collapse:collapse;width:100%;border-top:0.5mm solid #000}
.stamp th,.stamp td{border:0.25mm solid #000;padding:1mm 2mm;text-align:left;font-weight:normal}
.stamp th{font-size:2.5mm;color:#444;white-space:nowrap}
</style>
</head>
<body>
<div class="sheet"><div class="frame"><div class="drawing">${svgText.replace(/^<\?xml[^>]*\?>\s*/, '')}</div>${stamp}</div></div>
</body>
</html>
`;
};
