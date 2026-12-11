import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';
import { stampCspMeta } from './csp.js';
import { splitPages } from './page-bundles.js';
import { stampSeo } from './seo.js';
import { writeTemplatePages } from './templates-pages.js';

// The files the worker keeps for offline work: pages, styles, scripts, fonts, images and manifests of the built site.
// The old mockups and the worker itself are not part of it.
const OFFLINE = new Set(['.html', '.css', '.js', '.woff2', '.svg', '.png', '.webmanifest', '.txt']);
// The modules under js/ are inside the bundle of the built site, so only the files next to script.js are kept.
const SKIPPED = [
  'design/',
  '.well-known/',
  'images/screenshots/',
  'sw.js',
  'robots.txt',
  'llms.txt',
  'llms-full.txt',
  /^[0-9a-f]+\.txt$/,
  /^js\/(?!chunks\/).+\//,
];
const listFiles = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? listFiles(join(dir, entry.name)) : [join(dir, entry.name)]));

// Writes the list of files and the version into dist/sw.js. The list comes from what the build really produced, so no file can be forgotten,
// and the version is a hash of their content: it changes exactly when a file does, and an old cache never mixes with a new one.
export const stampWorker = (to) => {
  const files = listFiles(to)
    .map((file) => relative(to, file).split(sep).join('/'))
    .filter(
      (path) => OFFLINE.has(extname(path)) && !SKIPPED.some((skip) => (skip instanceof RegExp ? skip.test(path) : path === skip || path.startsWith(skip))),
    )
    .sort();
  // A page in a folder is opened by the address of the folder (templates/erd/), and the cache answers only the address it has saved.
  const folders = files.filter((path) => path.endsWith('/index.html')).map((path) => path.slice(0, -'index.html'.length));
  const hash = createHash('sha256');
  files.forEach((path) => hash.update(path).update(readFileSync(join(to, path))));
  const worker = join(to, 'sw.js');
  let text;
  try {
    text = readFileSync(worker, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  const versionPattern = /const VERSION = '[^']*';/;
  const shellPattern = /const SHELL = \[[\s\S]*?\n\];/;
  const logic = text.replace(versionPattern, '').replace(shellPattern, '');
  const version = `dslkit-${hash.update(logic).digest('hex').slice(0, 10)}`;
  const source = text
    .replace(versionPattern, () => `const VERSION = '${version}';`)
    .replace(shellPattern, () => `const SHELL = ${JSON.stringify(['./', ...folders, ...files], null, 2)};`);
  writeFileSync(worker, source);
  return { version, files: files.length };
};

// The production build: the folder of the site is copied, and the two entry files, js/script.js and css/style.css, are replaced by single bundles.
// The pages keep their addresses (the same two links), so nothing else changes; the 70 JS modules and the 10 CSS files of the source become two requests.
export const buildSite = async ({ from = 'site', to = 'dist' } = {}) => {
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true });
  // The mockups of the design are a part of the source, not of the site.
  rmSync(`${to}/design`, { recursive: true, force: true });
  if (existsSync(`${to}/errors/404.html`)) cpSync(`${to}/errors/404.html`, `${to}/404.html`);
  // The folders of the source modules are inside the bundles, so shipping them as well would only double the weight of the site.
  readdirSync(`${from}/js`, { withFileTypes: true }).forEach(
    (entry) => entry.isDirectory() && rmSync(`${to}/js/${entry.name}`, { recursive: true, force: true }),
  );
  const options = {
    // The documentation texts are loaded with import() when the page needs them: they become chunks in js/chunks, not a part of script.js.
    splitting: true,
    chunkNames: 'chunks/[name]-[hash]',
    bundle: true,
    format: 'esm',
    target: 'es2022',
    // Without it every Cyrillic letter is written as a six byte escape.
    charset: 'utf8',
    minify: true,
    legalComments: 'none',
    logLevel: 'silent',
  };
  await build({ ...options, entryPoints: [`${from}/js/script.js`], outdir: `${to}/js` });
  // Only whitespace is removed from the styles: the pairs of a plain colour and a color-mix() with the same property must stay as they are.
  await build({
    entryPoints: [`${from}/css/style.css`],
    outfile: `${to}/css/style.css`,
    bundle: true,
    minifyWhitespace: true,
    external: ['*.svg', '*.png', '*.woff2', '*.woff'],
    logLevel: 'silent',
  });
  if (existsSync(`${to}/privacy.html`) && existsSync(`${to}/en/privacy.html`)) writeTemplatePages(to);
  const script = statSync(`${to}/js/script.js`).size;
  const pages = await splitPages({ from, to, options });
  stampCspMeta(to);
  stampSeo({ to, from });
  stampWorker(to);
  const size = (file) => statSync(`${to}/${file}`).size;
  return { script: pages ? Math.max(...Object.values(pages)) : script, style: size('css/style.css'), pages };
};
