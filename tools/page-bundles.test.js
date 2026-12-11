import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { COMPONENTS, boot } from '../site/js/script.js';
import { buildSite } from './build-site.js';
import { componentsFor, NEEDS, readComponents } from './page-bundles.js';

const components = readComponents(readFileSync('site/js/script.js', 'utf8'));
const pages = ['', 'app/', 'en/', 'en/app/'].flatMap((dir) =>
  readdirSync(`site/${dir}`)
    .filter((name) => name.endsWith('.html'))
    .map((name) => `${dir}${name}`),
);

test('the list read from the entry file is the list the site starts', () => {
  assert.deepEqual(
    components.map(({ name }) => name),
    COMPONENTS.map(({ name }) => name),
  );
  assert.ok(components.every(({ path }) => path.startsWith('./')));
  Object.keys(NEEDS).forEach((name) =>
    assert.ok(
      COMPONENTS.some((init) => init.name === name),
      name,
    ),
  );
});

test('every component that starts on a page is in the script of that page', () => {
  pages.forEach((page) => {
    const html = readFileSync(`site/${page}`, 'utf8');
    const document = new JSDOM(html, { url: `http://localhost/${page}` }).window.document;
    const included = new Set(componentsFor(html, components).map(({ name }) => name));
    const missing = boot(document, { logger: { error: () => {} } }).filter((name) => !included.has(name));
    assert.deepEqual(missing, [], page);
  });
});

test('pages of one kind share a script, other kinds get their own, and the mockups stay out', async () => {
  const root = mkdtempSync(join(tmpdir(), 'pages-'));
  const from = join(root, 'site');
  const to = join(root, 'dist');
  ['js/components', 'css', 'app', 'en', 'design'].forEach((dir) => mkdirSync(join(from, dir), { recursive: true }));
  const files = {
    'js/boot.js': 'export const boot = (root, { components }) => components.forEach((init) => init(root));\n',
    'js/components/pwa.js': 'export const registerServiceWorker = () => {};\n',
    'js/shared.js': "export const shared = () => 'shared text';\n",
    'js/components/a.js': "import { shared } from '../shared.js';\nexport const initAccordion = () => shared() + 'faq part';\n",
    'js/components/b.js': "import { shared } from '../shared.js';\nexport const initTheme = () => shared() + 'theme part';\n",
    'js/script.js':
      "import { initAccordion } from './components/a.js';\nimport { initTheme } from './components/b.js';\nexport const COMPONENTS = [\n  initTheme,\n  initAccordion,\n];\n",
    'css/style.css': 'b { color: red; }\n',
    'design/mock.html': '<p>mock</p>',
    'index.html': '<div id="faq"></div>\n<script type="module" src="js/script.js"></script>',
    'app/index.html': '<script type="module" src="../js/script.js"></script>',
    'en/index.html': '<div id="faq"></div><script type="module" src="../js/script.js"></script>',
    'plain.html': '<p>no script</p>',
  };
  Object.entries(files).forEach(([path, text]) => writeFileSync(join(from, path), text));
  const sizes = await buildSite({ from, to });
  assert.deepEqual(Object.keys(sizes.pages).sort(), ['page-index', 'page-index-2']);
  assert.equal(existsSync(join(to, 'design')), false);
  assert.equal(existsSync(join(to, 'js', 'script.js')), false);
  const read = (path) => readFileSync(join(to, path), 'utf8');
  const entryOf = (path) => /js\/(page-[\w-]+\.js)"><\/script>/.exec(read(path))[1];
  assert.equal(entryOf('index.html'), entryOf('en/index.html'));
  assert.notEqual(entryOf('index.html'), entryOf('app/index.html'));
  assert.match(read('en/index.html'), /rel="modulepreload" href="\.\.\/js\/chunks\//);
  assert.ok(read(`js/${entryOf('index.html')}`).includes('faq part'));
  assert.equal(read(`js/${entryOf('app/index.html')}`).includes('faq part'), false);
});
