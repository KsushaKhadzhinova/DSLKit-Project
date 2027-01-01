// Fonts of the diagrams and of the interface: the built-in choices, the check of an uploaded file and the font inside an exported drawing.
export const FONT_LIMITS = { maxBytes: 2 * 1024 * 1024, maxFonts: 10, maxName: 60 };
export const DEFAULT_FONT = 'default';
const USER_PREFIX = 'user:';
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

// Built-in choices: only local files of the site or the fonts of the system, never a foreign server.
const LATIN =
  'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const CYRILLIC = 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116';
const subsets = (name, weights) =>
  weights.flatMap((weight) =>
    [
      ['latin', LATIN],
      ['cyrillic', CYRILLIC],
    ].map(([subset, range]) => ({ weight, file: `${name}-${subset}-${weight}.woff2`, range })),
  );
const BUILT_IN = {
  inter: { stack: "'Inter', 'Inter Fallback', system-ui, sans-serif", family: 'Inter', files: subsets('inter', [400, 700]) },
  'jetbrains-mono': {
    stack: "'JetBrains Mono', 'JetBrains Mono Fallback', ui-monospace, monospace",
    family: 'JetBrains Mono',
    files: subsets('jetbrains-mono', [400, 700]),
  },
  serif: { stack: "Georgia, 'Times New Roman', serif" },
  'system-sans': { stack: 'system-ui, sans-serif' },
};

// The first bytes that every file of a format starts with.
const SIGNATURES = {
  woff2: ['774f4632'],
  woff: ['774f4646'],
  ttf: ['00010000', '74727565'],
  otf: ['4f54544f'],
};

export const userChoice = (id) => `${USER_PREFIX}${id}`;
export const userId = (choice) => (typeof choice === 'string' && /^user:[\w-]+$/.test(choice) ? choice.slice(USER_PREFIX.length) : null);
export const userFamily = (id) => `DSLKit User ${id}`;
export const builtInFont = (choice) => (Object.hasOwn(BUILT_IN, choice) ? BUILT_IN[choice] : null);

// The CSS list of families for a choice, or '' when the drawing or the page keeps its own font.
export const fontStack = (choice) => {
  const id = userId(choice);
  if (id) return `'${userFamily(id)}', system-ui, sans-serif`;
  return builtInFont(choice)?.stack ?? '';
};

// The name that the list shows: the file name without the extension and without control characters.
export const fontName = (fileName) =>
  String(fileName)
    .replace(/\.[^.]*$/, '')
    .replace(/[\p{Cc}\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu, '')
    .trim()
    .slice(0, FONT_LIMITS.maxName) || 'font';

// The header after the signature is read as numbers only, nothing in the file is run: a WOFF carries its own total length at byte 8,
// a TrueType or OpenType file lists its tables (a count, then 16 bytes for each) right after the signature.
const hasFontHeader = (format, bytes) => {
  if (bytes.byteLength < 12) return false;
  const view = new DataView(bytes);
  if (format === 'woff' || format === 'woff2') return view.getUint32(8) === bytes.byteLength;
  const tables = view.getUint16(4);
  return tables > 0 && tables <= 256 && bytes.byteLength >= 12 + tables * 16;
};

// Why a file is refused, or the format when it can be kept. The content is checked, not only the extension.
export const checkFontFile = ({ name, bytes }) => {
  const format = String(name).toLowerCase().replace(/^.*\./, '');
  if (!Object.hasOwn(SIGNATURES, format)) return { ok: false, reason: 'type' };
  if (bytes.byteLength === 0) return { ok: false, reason: 'empty' };
  if (bytes.byteLength > FONT_LIMITS.maxBytes) return { ok: false, reason: 'size' };
  const head = [...new Uint8Array(bytes.slice(0, 4))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  if (!SIGNATURES[format].includes(head)) return { ok: false, reason: 'content' };
  return hasFontHeader(format, bytes) ? { ok: true, format } : { ok: false, reason: 'content' };
};

// The text style of a diagram: the font, the size in percent and the colour. The colours are dark enough on the white page of every export (WCAG AA, 4.5:1).
export const DIAGRAM_FONT = 'inter';
export const TEXT_SIZES = [80, 90, 100, 115, 130];
export const TEXT_COLORS = { default: '', ink: '#0f172a', blue: '#1d4ed8', green: '#166534', red: '#9f1239', purple: '#6b21a8' };
export const DEFAULT_TEXT_STYLE = { font: DIAGRAM_FONT, size: 100, color: 'default' };
const STYLE_PATTERN = /^([\w:-]{1,70})\|(\d{2,3})\|([a-z]{1,10})$/;

// 'inter|115|blue' -> { font, size, color }; anything that is not a style of this list gives the default, field by field.
export const cleanTextStyle = ({ font, size, color }) => ({
  font:
    typeof font === 'string' && STYLE_PATTERN.test(`${font}|100|x`) && (userId(font) || builtInFont(font) || font === DEFAULT_FONT)
      ? font
      : DEFAULT_TEXT_STYLE.font,
  size: TEXT_SIZES.includes(Number(size)) ? Number(size) : DEFAULT_TEXT_STYLE.size,
  color: typeof color === 'string' && Object.hasOwn(TEXT_COLORS, color) ? color : DEFAULT_TEXT_STYLE.color,
});
export const parseTextStyle = (value) => {
  const [, font, size, color] = STYLE_PATTERN.exec(typeof value === 'string' ? value : '') ?? [];
  return cleanTextStyle({ font, size, color });
};
// The style that a new diagram starts with: the three choices of the settings page.
export const settingsTextStyle = (settings) =>
  cleanTextStyle({ font: settings?.['diagram-font'], size: settings?.['diagram-font-size'], color: settings?.['diagram-text-color'] });
export const formatTextStyle = ({ font, size, color }) => `${font}|${size}|${color}`;

// Every text of the drawing gets the family as an inline style, which wins over the attributes and the style sheets of the engines.
// The size and the colour are attributes of the text, so that the exports (draw.io among them) read them like the ones of the engine.
// Called once for a fresh drawing: the size is counted from the size of the engine.
export const applyDiagramFont = (svg, choice, { size = 100, color = 'default' } = {}) => {
  const fill = TEXT_COLORS[color];
  svg.querySelectorAll('text').forEach((node) => {
    if (size !== 100) node.setAttribute('font-size', String(Math.round((Number.parseFloat(node.getAttribute('font-size') ?? '') || 12) * size) / 100));
    if (fill) node.setAttribute('fill', fill);
  });
  const stack = fontStack(choice);
  if (!stack) return false;
  // Inter is the default and is not put into the file (it would add hundreds of kilobytes to every export); any other choice is embedded.
  if (choice !== DIAGRAM_FONT) svg.setAttribute('data-font', choice);
  [svg, ...svg.querySelectorAll('text, tspan, foreignObject *')].forEach((node) => /** @type {SVGElement} */ (node).style.setProperty('font-family', stack));
  return true;
};

export const toBase64 = (bytes) => {
  const view = new Uint8Array(bytes);
  let binary = '';
  for (let start = 0; start < view.length; start += 8192) binary += String.fromCharCode(...view.subarray(start, start + 8192));
  return btoa(binary);
};

const faceRule = ({ family, weight, format, bytes, range }) =>
  `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/${format};base64,${toBase64(bytes)});${range ? `unicode-range:${range};` : ''}}`;

// The faces of a choice with the bytes of the files; an empty list for the fonts of the system.
export const loadFaces = async (choice, { store, fetchFile }) => {
  const id = userId(choice);
  if (id) {
    const record = await store.get(id);
    if (!record) throw new Error('The font is not in the storage.');
    return [{ family: userFamily(id), weight: 'normal', format: record.format, bytes: record.data }];
  }
  const font = builtInFont(choice);
  if (!font?.files) return [];
  return Promise.all(
    font.files.map(async ({ weight, file, range }) => ({ family: font.family, weight, format: 'woff2', bytes: await fetchFile(file), range })),
  );
};

// A copy of the drawing that carries its font, so that the file looks the same on another computer.
export const embedFont = async (svg, sources) => {
  const choice = svg.getAttribute('data-font');
  if (!choice) return svg;
  const faces = await loadFaces(choice, sources);
  if (faces.length === 0) return svg;
  const copy = svg.cloneNode(true);
  const style = svg.ownerDocument.createElementNS(SVG_NAMESPACE, 'style');
  style.textContent = faces.map(faceRule).join('');
  copy.insertBefore(style, copy.firstChild);
  return copy;
};
