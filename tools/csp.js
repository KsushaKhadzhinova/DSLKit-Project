import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ANALYTICS = ['https://www.googletagmanager.com', 'https://www.google-analytics.com', 'https://region1.google-analytics.com'];

const DIRECTIVES = {
  'default-src': ["'self'"],
  'script-src': ["'self'", ANALYTICS[0]],
  'style-src': ["'self'", "'unsafe-inline'"],
  'img-src': ["'self'", 'data:', 'blob:', ANALYTICS[0], ANALYTICS[1]],
  'font-src': ["'self'"],
  'connect-src': ["'self'", 'https://api.dslkit.app', 'https://kroki.io', ...ANALYTICS],
  'manifest-src': ["'self'"],
  'worker-src': ["'self'"],
  'object-src': ["'none'"],
  'base-uri': ["'none'"],
  'form-action': ["'self'"],
  'frame-ancestors': ["'none'"],
};

export const buildCsp = ({ meta = false } = {}) =>
  Object.entries(DIRECTIVES)
    .filter(([name]) => !(meta && name === 'frame-ancestors'))
    .map(([name, sources]) => `${name} ${sources.join(' ')}`)
    .join('; ');

const listPages = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? listPages(join(dir, entry.name)) : entry.name.endsWith('.html') ? [join(dir, entry.name)] : [],
  );

export const stampCspMeta = (dir) => {
  const tag = `<meta http-equiv="Content-Security-Policy" content="${buildCsp({ meta: true })}" />`;
  const pages = listPages(dir);
  pages.forEach((page) => {
    const html = readFileSync(page, 'utf8');
    if (html.includes('http-equiv="Content-Security-Policy"')) return;
    writeFileSync(
      page,
      html.replace(/<head[^>]*>/i, (open) => `${open}\n    ${tag}`),
    );
  });
  return pages.length;
};

// The header for the Render panel. upgrade-insecure-requests is ignored (and reported as a warning) in Report-Only, so only the enforcing one carries it.
export const panelHeader = ({ reportOnly = true } = {}) => ({
  name: reportOnly ? 'Content-Security-Policy-Report-Only' : 'Content-Security-Policy',
  value: reportOnly ? buildCsp() : `${buildCsp()}; upgrade-insecure-requests`,
});

// Every host that the policy lets through, whatever the directive: a new outside host must be added to DIRECTIVES on purpose.
export const policyHosts = () =>
  new Set(
    Object.values(DIRECTIVES)
      .flat()
      .filter((source) => source.startsWith('https://'))
      .map((source) => new URL(source).hostname),
  );
