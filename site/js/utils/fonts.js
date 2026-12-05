// Fonts of the diagrams and of the interface: the built-in choices, the check of an uploaded file and the font inside an exported drawing.
export const FONT_LIMITS = { maxBytes: 2 * 1024 * 1024, maxFonts: 10, maxName: 60 };
export const DEFAULT_FONT = 'default';
const USER_PREFIX = 'user:';
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

// Built-in choices: only local files of the site or the fonts of the system, never a foreign server.
const BUILT_IN = {
  'kubik-sans': { stack: "'Kubik Sans', system-ui, sans-serif", family: 'Kubik Sans', files: { 400: 'KubikSans-Regular.woff2', 700: 'KubikSans-Bold.woff2' } },
  'kubik-mono': {
    stack: "'Kubik Mono', ui-monospace, monospace",
    family: 'Kubik Mono',
    files: { 400: 'KubikMono-Regular.woff2', 700: 'KubikMono-Bold.woff2' },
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
    .replace(/\p{Cc}/gu, '')
    .trim()
    .slice(0, FONT_LIMITS.maxName) || 'font';

// Why a file is refused, or the format when it can be kept. The content is checked, not only the extension.
export const checkFontFile = ({ name, bytes }) => {
  const format = String(name).toLowerCase().replace(/^.*\./, '');
  if (!Object.hasOwn(SIGNATURES, format)) return { ok: false, reason: 'type' };
  if (bytes.byteLength === 0) return { ok: false, reason: 'empty' };
  if (bytes.byteLength > FONT_LIMITS.maxBytes) return { ok: false, reason: 'size' };
  const head = [...new Uint8Array(bytes.slice(0, 4))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return SIGNATURES[format].includes(head) ? { ok: true, format } : { ok: false, reason: 'content' };
};

// Every text of the drawing gets the family as an inline style, which wins over the attributes and the style sheets of the engines.
export const applyDiagramFont = (svg, choice) => {
  const stack = fontStack(choice);
  if (!stack) return false;
  svg.setAttribute('data-font', choice);
  [svg, ...svg.querySelectorAll('text, tspan, foreignObject *')].forEach((node) => /** @type {SVGElement} */ (node).style.setProperty('font-family', stack));
  return true;
};

export const toBase64 = (bytes) => {
  const view = new Uint8Array(bytes);
  let binary = '';
  for (let start = 0; start < view.length; start += 8192) binary += String.fromCharCode(...view.subarray(start, start + 8192));
  return btoa(binary);
};

const faceRule = ({ family, weight, format, bytes }) =>
  `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/${format};base64,${toBase64(bytes)});}`;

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
    Object.entries(font.files).map(async ([weight, file]) => ({ family: font.family, weight, format: 'woff2', bytes: await fetchFile(file) })),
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
