// Checks the style sheets of the site against the design rules (docs/project/DESIGN-TOKENS.md):
// raw colours and font families stay in variables.css, sizes, spacing and radii sit on the scales,
// and the colour tokens reach WCAG AA in both themes. Every deviation is listed with its file and line.
// A deviation that is accepted on purpose goes to EXCEPTIONS with the reason; the same list is in the document.
import { contrast } from './contrast.js';

export const TYPE_SCALE = [13, 14, 16, 20, 26, 33, 42];
export const SPACING_SCALE = [0, 4, 8, 12, 20, 32, 52];
export const RADIUS_SCALE = [0, 5, 8, 13];
export const WEIGHTS = [400, 600, 700];
export const FONT_FAMILIES = ['Inter', 'JetBrains Mono'];

// file and property of a declaration that is accepted on purpose, with the reason; hairlines (1 to 3 px) and icons are exempt by rule.
export const EXCEPTIONS = [
  { file: 'phone.css', property: 'font-size', reason: 'the text inside a diagram is scaled by the canvas zoom, not by the type scale' },
  { file: 'header.css', property: 'top', reason: 'the bars of the burger icon are an icon' },
];

const SPACING_PROPERTIES = /^(padding|margin|gap|row-gap|column-gap|inset|top|right|bottom|left)(-[a-z]+)*$/;
const RADIUS_PROPERTIES = /^border(-[a-z]+)*-radius$/;
const COLOR_PATTERN = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/i;
const LENGTH_PATTERN = /(-?\d*\.?\d+)(px|rem)\b/g;

export const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, ' '));

// A rule that sets a declaration: the file, the line, the selector context is not needed for the rules below.
export const declarations = (css) =>
  stripComments(css)
    .split('\n')
    .flatMap((text, index) => {
      const match = /^\s*([a-z-]+):\s*(.+?);?\s*$/i.exec(text);
      return match && !match[1].startsWith('--') ? [{ line: index + 1, property: match[1], value: match[2] }] : [];
    });

// The design pixels of a literal length: rem is 16 px, anything that is not a plain length gives null.
export const toPixels = (value) => {
  const match = /^(-?\d*\.?\d+)(px|rem)$/.exec(value.trim());
  if (!match) return null;
  return Math.round(Number(match[1]) * (match[2] === 'rem' ? 16 : 1) * 100) / 100;
};

const lengths = (value) => [...value.matchAll(LENGTH_PATTERN)].map((match) => toPixels(match[0]));
const plainLengths = (value) =>
  value
    .replace(/(?:var|calc|clamp|min|max|env|minmax)\([^)]*\)/g, '')
    .split(/\s+/)
    .filter(Boolean);

// A hairline is 1 px; it is the border and the outline, not a size of the scales.
const isHairline = (pixels) => pixels === 1 || pixels === 2 || pixels === 3;

const isException = (exceptions, file, property) => exceptions.some((entry) => entry.file === file && entry.property === property);

export const checkSheet = (file, css, exceptions = EXCEPTIONS) => {
  const found = [];
  const add = (line, rule, text) => found.push({ file, line, rule, text });
  const inTokenFile = file === 'variables.css';
  const inFontFile = file === 'fonts.css';
  if (!inTokenFile) {
    stripComments(css)
      .split('\n')
      .forEach((text, index) => {
        if (text.match(COLOR_PATTERN)) add(index + 1, 'colour', text.trim());
      });
  }
  for (const { line, property, value } of declarations(css)) {
    if (isException(exceptions, file, property)) continue;
    if (!inTokenFile && !inFontFile && property === 'font-family' && !/var\(--font-/.test(value) && value !== 'inherit') add(line, 'font-family', value);
    if (property === 'font-size' && !inTokenFile) {
      for (const pixels of lengths(value)) if (!TYPE_SCALE.includes(pixels)) add(line, 'font-size', `${value} is ${pixels} px, not on the scale`);
    }
    if (property === 'font-weight' && /^\d+$/.test(value) && !WEIGHTS.includes(Number(value))) add(line, 'font-weight', value);
    if (property === 'line-height' && /^[\d.]+$/.test(value) && !['1.618', '1.272', '1'].includes(value))
      add(line, 'line-height', `${value} is not 1.618 or 1.272`);
    if (!inTokenFile && SPACING_PROPERTIES.test(property)) {
      for (const part of plainLengths(value)) {
        const pixels = toPixels(part);
        if (pixels !== null && !SPACING_SCALE.includes(Math.abs(pixels)) && !isHairline(Math.abs(pixels)))
          add(line, 'spacing', `${property}: ${value} has ${pixels} px, not on the scale`);
      }
    }
    if (!inTokenFile && RADIUS_PROPERTIES.test(property)) {
      for (const part of plainLengths(value)) {
        const pixels = toPixels(part);
        if (pixels !== null && !RADIUS_SCALE.includes(pixels)) add(line, 'radius', `${property}: ${value} has ${pixels} px, not on the scale`);
      }
    }
  }
  return found;
};

// The size of the tokens themselves: the scales of variables.css against the rules.
const firstRoot = (css) => /:root\s*\{([\s\S]*?)\n\}/.exec(stripComments(css))?.[1] ?? '';
const tokenBlock = (css) => Object.fromEntries([...stripComments(css).matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)].map((match) => [match[1], match[2].trim()]));

export const checkTokens = (css) => {
  const tokens = tokenBlock(firstRoot(css));
  const found = [];
  const add = (rule, text) => found.push({ file: 'variables.css', line: 0, rule, text });
  const expect = (rule, names, wanted) =>
    names.forEach((name, index) => {
      const pixels = toPixels(tokens[name] ?? '');
      if (pixels !== wanted[index]) add(rule, `${name} is ${tokens[name]}, expected ${wanted[index]} px`);
    });
  expect('type', ['--step--1', '--step-0', '--step-1', '--step-2', '--step-3', '--step-4'], [13, 16, 20, 26, 33, 42]);
  expect('spacing', ['--space-1', '--space-2', '--space-3', '--space-4', '--space-5', '--space-6'], [4, 8, 12, 20, 32, 52]);
  expect('radius', ['--radius-small', '--radius-medium', '--radius-large'], [5, 8, 13]);
  expect('control', ['--control-height-mouse', '--control-height-touch', '--control-height-large'], [34, 44, 55]);
  if (tokens['--line-body'] !== '1.618') add('line-height', '--line-body must be 1.618');
  if (tokens['--line-heading'] !== '1.272') add('line-height', '--line-heading must be 1.272');
  if (tokens['--columns-golden'] !== '1fr 1.618fr') add('columns', '--columns-golden must be 1fr 1.618fr');
  if (toPixels(tokens['--text-small'] ?? '') < 14) add('type', '--text-small must not be below 14 px');
  return found;
};

// Text pairs need 4.5 : 1, large text and the controls 3 : 1; both themes.
export const PAIRS = [
  ['--color-text', '--color-background'],
  ['--color-text', '--color-surface'],
  ['--color-text', '--color-secondary'],
  ['--color-text-light', '--color-background'],
  ['--color-text-light', '--color-surface'],
  ['--color-text-light', '--color-secondary'],
  ['--color-muted', '--color-background'],
  ['--color-muted', '--color-surface'],
  ['--color-muted', '--color-secondary'],
  ['--color-link', '--color-background'],
  ['--color-link', '--color-surface'],
  ['--color-link', '--color-secondary'],
  ['--color-error', '--color-background'],
  ['--color-error', '--color-surface'],
  ['--color-warning', '--color-background'],
  ['--color-warning', '--color-surface'],
  ['--color-accent-text', '--color-background'],
  ['--color-accent-text', '--color-surface'],
  ['--color-on-primary', '--color-primary'],
  ['--color-code-text', '--color-code-background'],
  ['--color-primary', '--color-background', 3],
  ['--color-primary', '--color-surface', 3],
  ['--color-border-strong', '--color-background', 3],
  ['--color-border-strong', '--color-surface', 3],
  ['--color-error', '--color-code-background', 3],
  ['--color-accent-text', '--color-secondary'],
  ['--color-accent-text', '--color-code-background'],
  ['--color-diff-add', '--color-background'],
  ['--color-diff-add', '--color-secondary'],
  ['--color-diff-add', '--color-code-background'],
  ['--color-warning', '--color-secondary'],
  ['--color-warning', '--color-code-background'],
  ['--color-primary-text', '--color-background'],
  ['--color-primary-text', '--color-surface'],
  ['--color-border-strong', '--color-secondary', 3],
];

export const themeTokens = (css) => {
  const clean = stripComments(css);
  const light = tokenBlock(clean.slice(0, clean.indexOf(':root:has(')));
  const darkBlock = /:root:has\([^{]*\{([\s\S]*?)\n\}/.exec(clean);
  return { light, dark: { ...light, ...tokenBlock(darkBlock ? darkBlock[1] : '') } };
};

export const checkContrast = (css) => {
  const found = [];
  for (const [theme, tokens] of Object.entries(themeTokens(css))) {
    for (const [foreground, background, required = 4.5] of PAIRS) {
      const ratio = contrast(tokens[foreground], tokens[background]);
      if (ratio < required)
        found.push({
          file: 'variables.css',
          line: 0,
          rule: 'contrast',
          text: `${theme}: ${foreground} on ${background} is ${ratio.toFixed(2)}, needs ${required}`,
        });
    }
  }
  return found;
};

// Every family that a sheet names must be one of the three; the faces are in fonts.css.
export const checkFamilies = (css) => {
  const names = [...stripComments(css).matchAll(/font-family:\s*'([^']+)'/g)].map((match) => match[1]).filter((name) => !name.endsWith('Fallback'));
  return [...new Set(names)]
    .filter((name) => !FONT_FAMILIES.includes(name))
    .map((name) => ({ file: 'fonts.css', line: 0, rule: 'font-family', text: `${name} is not one of ${FONT_FAMILIES.join(', ')}` }));
};

// Set from script on an element (canvas-view.js), so no sheet defines them.
export const RUNTIME_TOKENS = ['--canvas-width', '--canvas-zoom'];

// A var(--name) without a fallback needs a definition in some sheet; otherwise the declaration is dropped (a radius of 0, for example).
export const checkUndefined = (sheets) => {
  const defined = new Set([
    ...RUNTIME_TOKENS,
    ...Object.values(sheets).flatMap((css) => [...stripComments(css).matchAll(/(--[a-z0-9-]{1,40}):/gi)].map((match) => match[1])),
  ]);
  return Object.entries(sheets).flatMap(([file, css]) =>
    stripComments(css)
      .split('\n')
      .flatMap((text, index) =>
        [...text.matchAll(/var\((--[a-z0-9-]+)\s*\)/gi)]
          .filter((match) => !defined.has(match[1]))
          .map((match) => ({ file, line: index + 1, rule: 'token', text: `${match[1]} is not defined` })),
      ),
  );
};

export const checkAll = (sheets, exceptions = EXCEPTIONS) => [
  ...checkTokens(sheets['variables.css']),
  ...checkContrast(sheets['variables.css']),
  ...checkFamilies(sheets['fonts.css']),
  ...checkUndefined(sheets),
  ...Object.entries(sheets).flatMap(([file, css]) => checkSheet(file, css, exceptions)),
];

export const formatReport = (found) =>
  found.length === 0
    ? 'Design check: no deviations.'
    : [`Design check: ${found.length} deviation(s).`, ...found.map(({ file, line, rule, text }) => `  ${file}:${line} [${rule}] ${text}`)].join('\n');

export { lengths };
