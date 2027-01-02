// One script per kind of page instead of one script for the whole site. The list of components and their order are read from js/script.js,
// and a component goes to a page when the markup it looks for is in that page.
import { build } from 'esbuild';
import { globSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, resolve, sep } from 'node:path';

const editor = /app-page--editor/;

// A component that is not listed here is a part of every page. A new component is therefore never lost, it only costs weight until it is listed.
export const NEEDS = {
  initBurger: /burger__input/,
  initBackLink: /app-topbar|header__inner/,
  initBoard: /app-page--board/,
  initAuthGate: /data-requires-auth/,
  initAuthMenu: /data-auth/,
  initAccordion: /id="faq"/,
  initNotationFilter: /id="notations-list"/,
  initWaitlistForm: /id="waitlist-form"/,
  initServerAdmin: /data-server-admin/,
  initAuthForm: /id="auth-form"/,
  initPasswordReset: /id="reset-request"/,
  initNativeValidation: /<form/,
  initDashboard: /id="project-list"/,
  initQuota: /app-nav__quota-text/,
  initWelcome: /template-list/,
  initDocs: /docs__article/,
  initLessons: /data-lessons/,
  initExpert: /expert__work/,
  initDecision: /data-decision-table/,
  initAppSearch: /app-topbar__search-input/,
  initSettings: /class="(?:[^"]* )?settings[ "]/,
  initSecurity: /data-security/,
  initAccountTransfer: /data-account-/,
  initEditor: editor,
  initEditorProjects: editor,
  initCodeInput: editor,
  initEditorActions: editor,
  initEditorTools: editor,
  initAutomation: editor,
  initClarify: editor,
  initReviewPanel: editor,
  initEditorPalette: editor,
  initEditorProperties: editor,
  initExport: editor,
  initImport: editor,
  // The editor and the pages that have a tour of their own.
  initTour: /app-page--editor|<main[^>]*class="(?:[^"]* )?(?:dashboard|welcome|docs|expert|decision|settings|lessons|board)[ "]/,
  initFilePick: /type="file"/,
  initCanvasDrag: editor,
  initOrientation: /editor-main/,
  initEditorLayout: editor,
  initDiagramRunner: editor,
  initPopups: /editor-menu|board-tools|project-card|id="project-list"/,
};

export const readComponents = (script) => {
  const list = /export const COMPONENTS = \[([\s\S]*?)\];/.exec(script);
  if (!list) return null;
  const from = new Map();
  for (const [, names, path] of script.matchAll(/import \{([^}]+)\} from '([^']+)';/g)) names.split(',').forEach((name) => from.set(name.trim(), path));
  return list[1]
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean)
    .map((name) => ({ name, path: from.get(name) }));
};

export const componentsFor = (html, components) => components.filter(({ name }) => !NEEDS[name] || NEEDS[name].test(html));

const entrySource = (components) =>
  [
    "import { boot } from './boot.js';",
    "import { registerServiceWorker } from './components/pwa.js';",
    ...components.map(({ name, path }) => `import { ${name} } from '${path}';`),
    `boot(document, { components: [${components.map(({ name }) => name).join(', ')}] });`,
    'registerServiceWorker({ navigator: window.navigator, root: document });',
  ].join('\n');

const listPages = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? listPages(join(dir, entry.name)) : entry.name.endsWith('.html') ? [join(dir, entry.name)] : [],
  );

const SCRIPT_TAG = /<script type="module" src="((?:\.\.\/|\/)*)js\/script\.js"><\/script>/;

// Writes js/page-<name>.js for the pages of the built site and points every page at its own file. Returns null when the entry has no list.
export const splitPages = async ({ from, to, options }) => {
  const components = readComponents(readFileSync(join(from, 'js', 'script.js'), 'utf8'));
  if (!components) return null;
  const groups = new Map();
  for (const file of listPages(to)) {
    const html = readFileSync(file, 'utf8');
    if (!SCRIPT_TAG.test(html)) continue;
    const needed = componentsFor(html, components);
    const key = needed.map(({ name }) => name).join();
    if (!groups.has(key)) {
      const taken = new Set([...groups.values()].map((group) => group.entry));
      const base = `page-${basename(file, '.html')}`;
      let entry = base;
      for (let next = 2; taken.has(entry); next += 1) entry = `${base}-${next}`;
      groups.set(key, { entry, needed, pages: [] });
    }
    groups.get(key).pages.push(file);
  }
  const sources = new Map([...groups.values()].map(({ entry, needed }) => [entry, entrySource(needed)]));
  const resolveDir = resolve(from, 'js');
  const { metafile } = await build({
    ...options,
    entryPoints: [...sources.keys()].map((entry) => ({ in: `page:${entry}`, out: entry })),
    outdir: join(to, 'js'),
    metafile: true,
    plugins: [
      {
        name: 'page-entries',
        setup(bundler) {
          bundler.onResolve({ filter: /^page:/ }, ({ path }) => ({ path: path.slice(5), namespace: 'page' }));
          bundler.onLoad({ filter: /.*/, namespace: 'page' }, ({ path }) => ({ contents: sources.get(path), resolveDir }));
        },
      },
    ],
  });
  const outputs = new Map(Object.entries(metafile.outputs).map(([path, output]) => [basename(path), output]));
  // The shared chunks are named in the page, so the browser asks for them at once and not one after another.
  const chunksOf = (name, found = new Set()) => {
    outputs
      .get(name)
      .imports.filter(({ kind }) => kind === 'import-statement')
      .map(({ path }) => basename(path))
      .filter((chunk) => !found.has(chunk))
      .forEach((chunk) => chunksOf(chunk, found.add(chunk)));
    return found;
  };
  for (const { entry, pages } of groups.values()) {
    const chunks = [...chunksOf(`${entry}.js`)];
    for (const file of pages) {
      const html = readFileSync(file, 'utf8').replace(SCRIPT_TAG, (_, up) =>
        [
          ...chunks.map((chunk) => `<link rel="modulepreload" href="${up}js/chunks/${chunk}" />`),
          `<script type="module" src="${up}js/${entry}.js"></script>`,
        ].join('\n    '),
      );
      writeFileSync(file, html);
    }
  }
  rmSync(join(to, 'js', 'script.js'));
  // The first build of script.js wrote chunks of its own; those the pages do not use are dropped, or the shared code would be shipped twice.
  globSync(`${to.split(sep).join('/')}/js/chunks/*`)
    .filter((file) => !outputs.has(basename(file)))
    .forEach((file) => rmSync(file));
  return Object.fromEntries([...groups.values()].map(({ entry }) => [entry, outputs.get(`${entry}.js`).bytes]));
};
