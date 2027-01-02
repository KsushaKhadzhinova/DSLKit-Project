// Static contrast check of the colour tokens in site/css/variables.css (no browser).
import { readFileSync } from 'node:fs';

const CSS = new URL('../../../site/css/variables.css', import.meta.url);

export const parseBlock = (css, selectorStart) => {
  const start = css.indexOf(selectorStart);
  const open = css.indexOf('{', start);
  const close = css.indexOf('}', open);
  const out = {};
  for (const m of css.slice(open + 1, close).matchAll(/(--[\w-]+):\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
};

export const loadThemes = () => {
  const css = readFileSync(CSS, 'utf8');
  const light = parseBlock(css, ':root {');
  const dark = { ...light, ...parseBlock(css, ':root:has(.theme__input:checked)') };
  const hcBlock = css.slice(css.indexOf('@media (prefers-contrast: more)'));
  const hcOverrides = parseBlock(hcBlock, ':root {');
  const resolve = (theme, over) => {
    const t = { ...theme, ...over };
    for (const [k, v] of Object.entries(t)) {
      const m = /^var\((--[\w-]+)\)$/.exec(v);
      if (m) t[k] = t[m[1]];
    }
    return t;
  };
  return { light: resolve(light, {}), dark: resolve(dark, {}), 'light+contrast': resolve(light, hcOverrides), 'dark+contrast': resolve(dark, hcOverrides) };
};

const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const luminance = (hex) => {
  const [r, g, b] = rgb(hex).map((v) => lin(v / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const ratio = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

const TEXT_BG = ['--color-background', '--color-surface', '--color-secondary', '--color-code-background'];
const TEXT = [
  '--color-text',
  '--color-text-light',
  '--color-muted',
  '--color-link',
  '--color-primary-text',
  '--color-accent-text',
  '--color-error',
  '--color-diff-add',
  '--color-warning',
];

/** [fg, bg, min, kind]: text 4.5, large text and UI components 3. */
export const pairs = () => {
  const list = [];
  for (const bg of TEXT_BG) for (const fg of TEXT) list.push([fg, bg, 4.5, 'text']);
  list.push(['--color-code-text', '--color-code-background', 4.5, 'text']);
  list.push(['--color-on-primary', '--color-primary', 4.5, 'text: primary button']);
  list.push(['--color-on-primary', '--color-primary-hover', 4.5, 'text: primary button hover']);
  list.push(['--color-board-sticky-text', '--color-board-sticky', 4.5, 'text']);
  for (const bg of ['--color-background', '--color-surface']) {
    list.push(['--color-border-strong', bg, 3, 'border: control outline']);
    list.push(['--color-primary', bg, 3, 'focus ring / active control']);
    list.push(['--color-primary-hover', bg, 3, 'hover control']);
  }
  return list;
};

// Decorative soft border (--color-border) separates areas only and is exempt (WCAG 1.4.11 needs controls to be identifiable, and they use --color-border-strong).
// Disabled controls are exempt (WCAG 1.4.3): none of the pairs above is a disabled state.
export const evaluate = () => {
  const themes = loadThemes();
  const rows = [];
  for (const [name, t] of Object.entries(themes)) {
    for (const [fg, bg, min, kind] of pairs()) {
      if (!/^#/.test(t[fg] ?? '') || !/^#/.test(t[bg] ?? '')) continue;
      rows.push({ theme: name, fg, bg, fgValue: t[fg], bgValue: t[bg], min, kind, ratio: ratio(t[fg], t[bg]) });
    }
  }
  return rows;
};

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  for (const r of evaluate())
    console.log(`${r.ratio >= r.min ? 'ok  ' : 'FAIL'} ${r.theme} ${r.fg} on ${r.bg} ${r.ratio.toFixed(2)} (min ${r.min}) ${r.fgValue}/${r.bgValue}`);
}
