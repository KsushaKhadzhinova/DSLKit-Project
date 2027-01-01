import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { initDiagramRunner } from '../../site/js/components/diagram-runner.js';
import { initExport } from '../../site/js/components/export-menu.js';
import { initFonts } from '../../site/js/components/fonts.js';
import { initToasts } from '../../site/js/components/toast.js';
import { drawioFile, htmlFile, serializeSvg } from '../../site/js/utils/exporters.js';
import { createFontStore } from '../../site/js/storage/fonts.js';
import {
  FONT_LIMITS,
  applyDiagramFont,
  builtInFont,
  checkFontFile,
  embedFont,
  fontName,
  fontStack,
  loadFaces,
  toBase64,
  userChoice,
  userId,
} from '../../site/js/utils/fonts.js';
import { createMemoryBackend, createStorage } from '../../site/js/utils/storage.js';

// A file with a signature and a header that agrees with its size: a WOFF states its length, a TrueType or OpenType file lists one table.
const bytes = (hex, length = 32) => {
  const data = new Uint8Array(length);
  data.set(Buffer.from(hex, 'hex').subarray(0, length));
  const view = new DataView(data.buffer);
  if (length >= 12) {
    if (hex.startsWith('774f46')) view.setUint32(8, length);
    else view.setUint16(4, 1);
  }
  return data.buffer;
};
const WOFF2 = '774f4632';
const tick = () => new Promise((done) => setTimeout(done, 5));

// A small stand-in for IndexedDB: every request answers on the next turn, like the real one.
const fakeIndexedDB = ({ failOpen = false, abort = false } = {}) => {
  const records = new Map();
  let created = false;
  const state = { closed: 0, records };
  const answer = (value, error) => {
    const request = {};
    queueMicrotask(() => {
      request.result = value;
      request.error = error;
      if (error) request.onerror();
      else request.onsuccess();
    });
    return request;
  };
  const database = {
    createObjectStore: () => void (created = true),
    close: () => void state.closed++,
    transaction: () => {
      const transaction = {
        objectStore: () => ({
          getAll: () => answer([...records.values()]),
          get: (id) => answer(records.get(id)),
          put: (record) => answer(void records.set(record.id, record)),
          delete: (id) => answer(void records.delete(id)),
        }),
      };
      setTimeout(() => {
        if (abort) {
          transaction.error = new Error('quota');
          transaction.onabort();
        } else transaction.oncomplete();
      }, 0);
      return transaction;
    },
  };
  state.open = () => {
    const request = answer(database, failOpen ? new Error('denied') : undefined);
    request.result = database;
    Object.defineProperty(request, 'onupgradeneeded', {
      set: (handler) => {
        if (!created) handler();
      },
    });
    return request;
  };
  return state;
};

test('an uploaded file is accepted by its extension, size and first bytes', () => {
  assert.deepEqual(checkFontFile({ name: 'a.WOFF2', bytes: bytes(WOFF2) }), { ok: true, format: 'woff2' });
  assert.deepEqual(checkFontFile({ name: 'a.woff', bytes: bytes('774f4646') }), { ok: true, format: 'woff' });
  assert.deepEqual(checkFontFile({ name: 'a.ttf', bytes: bytes('00010000') }), { ok: true, format: 'ttf' });
  assert.deepEqual(checkFontFile({ name: 'a.ttf', bytes: bytes('74727565') }), { ok: true, format: 'ttf' });
  assert.deepEqual(checkFontFile({ name: 'a.otf', bytes: bytes('4f54544f') }), { ok: true, format: 'otf' });
});

test('a wrong type, an empty, too large or foreign file is refused with its reason', () => {
  assert.equal(checkFontFile({ name: 'a.exe', bytes: bytes(WOFF2) }).reason, 'type');
  assert.equal(checkFontFile({ name: '', bytes: bytes(WOFF2) }).reason, 'type');
  assert.equal(checkFontFile({ name: 'a.woff2', bytes: new ArrayBuffer(0) }).reason, 'empty');
  assert.equal(checkFontFile({ name: 'a.woff2', bytes: bytes(WOFF2, FONT_LIMITS.maxBytes) }).ok, true);
  assert.equal(checkFontFile({ name: 'a.woff2', bytes: bytes(WOFF2, FONT_LIMITS.maxBytes + 1) }).reason, 'size');
  assert.equal(checkFontFile({ name: 'a.woff2', bytes: bytes('3c737667') }).reason, 'content');
});

test('the header must agree with the file: a wrong length, a short file or a wrong table count is refused', () => {
  const broken = (hex, change) => {
    const data = bytes(hex);
    change(new DataView(data));
    return data;
  };
  assert.equal(checkFontFile({ name: 'a.woff2', bytes: broken(WOFF2, (view) => view.setUint32(8, 7)) }).reason, 'content');
  assert.equal(checkFontFile({ name: 'a.woff', bytes: broken('774f4646', (view) => view.setUint32(8, 99)) }).reason, 'content');
  assert.equal(checkFontFile({ name: 'a.ttf', bytes: broken('00010000', (view) => view.setUint16(4, 0)) }).reason, 'content');
  assert.equal(checkFontFile({ name: 'a.otf', bytes: broken('4f54544f', (view) => view.setUint16(4, 300)) }).reason, 'content');
  assert.equal(checkFontFile({ name: 'a.ttf', bytes: broken('00010000', (view) => view.setUint16(4, 3)) }).reason, 'content');
  assert.equal(checkFontFile({ name: 'a.ttf', bytes: bytes('00010000', 8) }).reason, 'content');
});

test('a font is not stored until the license is confirmed, and the exported SVG, PNG source, draw.io and HTML carry it', async () => {
  const { root, storage, toasts } = settingsPage('en');
  root.querySelector('[data-font-license]').checked = false;
  const store = memoryStore();
  const fonts = initFonts({ root, storage, store, register: async () => {}, createId: () => 'one' });
  await fonts.ready;
  await fonts.add(file('a.woff2'));
  assert.match(toasts(), /Confirm that the font license/);
  assert.equal(store.records.size, 0);

  const svg = drawing();
  applyDiagramFont(svg, 'user:one');
  const copy = await embedFont(svg, { store: { get: async () => ({ format: 'otf', data: bytes('4f54544f') }) }, fetchFile: async () => bytes(WOFF2) });
  const text = serializeSvg(copy, new JSDOM('').window);
  assert.match(text, /@font-face\{font-family:'DSLKit User one';[^}]*data:font\/otf;base64,/);
  assert.match(drawioFile({ title: 't', svgText: text, width: 10, height: 10 }), /image=data:image\/svg\+xml,/);
  assert.match(htmlFile({ title: 't', svgText: text, source: 's' }), /@font-face/);
});

test('names, choices and families of fonts', () => {
  assert.equal(fontName('My\u0007 Font.woff2'), 'My Font');
  assert.equal(fontName('.ttf'), 'font');
  assert.equal(fontName(`${'x'.repeat(100)}.ttf`).length, FONT_LIMITS.maxName);
  assert.equal(userId(userChoice('ab-1')), 'ab-1');
  assert.equal(userId("user:'}"), null);
  assert.equal(userId(undefined), null);
  assert.match(fontStack('user:ab'), /'DSLKit User ab'/);
  assert.match(fontStack('inter'), /'Inter'/);
  assert.equal(fontStack('default'), '');
  assert.equal(fontStack('toString'), '');
  assert.equal(builtInFont('nothing'), null);
  assert.equal(toBase64(new TextEncoder().encode('abc').buffer), 'YWJj');
});

test('the files of the built-in fonts exist and are woff2', () => {
  for (const choice of ['inter', 'jetbrains-mono']) {
    for (const file of builtInFont(choice).files) {
      assert.equal(readFileSync(`site/fonts/${file.file}`).subarray(0, 4).toString(), 'wOF2');
    }
  }
  assert.match(readFileSync('site/fonts/LICENSE-Inter.txt', 'utf8'), /SIL Open Font License/);
  assert.match(readFileSync('site/fonts/LICENSE-JetBrainsMono.txt', 'utf8'), /SIL Open Font License/);
});

const drawing = () =>
  new JSDOM('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><text><tspan>a</tspan></text></svg>', {
    contentType: 'image/svg+xml',
  }).window.document.documentElement;

test('the chosen font is set on every text of the drawing and the default leaves it alone', () => {
  const svg = drawing();
  assert.equal(applyDiagramFont(svg, 'default'), false);
  assert.equal(svg.getAttribute('data-font'), null);
  assert.equal(applyDiagramFont(svg, 'serif'), true);
  assert.match(svg.querySelector('tspan').getAttribute('style'), /Georgia/);
});

test('faces are read from the storage or from the files of the site', async () => {
  const store = { get: async (id) => (id === 'a' ? { format: 'ttf', data: bytes('00010000') } : undefined) };
  const fetchFile = async () => bytes(WOFF2);
  assert.equal((await loadFaces('user:a', { store, fetchFile }))[0].format, 'ttf');
  await assert.rejects(loadFaces('user:b', { store, fetchFile }), /not in the storage/);
  assert.equal((await loadFaces('jetbrains-mono', { store, fetchFile })).length, 4);
  assert.deepEqual(await loadFaces('serif', { store, fetchFile }), []);
});

test('an exported copy carries the font, the drawing on the canvas is not changed', async () => {
  const sources = { store: {}, fetchFile: async () => bytes(WOFF2) };
  const svg = drawing();
  assert.equal(await embedFont(svg, sources), svg);
  applyDiagramFont(svg, 'serif');
  assert.equal(await embedFont(svg, sources), svg);
  applyDiagramFont(svg, 'inter');
  assert.equal(await embedFont(svg, sources), svg);
  applyDiagramFont(svg, 'jetbrains-mono');
  const copy = await embedFont(svg, sources);
  assert.match(
    copy.querySelector('style').textContent,
    /@font-face\{font-family:'JetBrains Mono';font-weight:400;src:url\(data:font\/woff2;base64,d09GMg[^)]*\);unicode-range:U\+0000-00FF/,
  );
  assert.equal(svg.querySelector('style'), null);
});

test('the storage keeps, reads and deletes fonts and closes the database', async () => {
  const idb = fakeIndexedDB();
  const store = createFontStore({ indexedDB: idb });
  await store.add({ id: 'a', name: 'A' });
  assert.equal((await store.get('a')).name, 'A');
  assert.equal((await store.list()).length, 1);
  await store.remove('a');
  assert.deepEqual(await store.list(), []);
  assert.equal(idb.closed, 5);
});

test('a missing, refused or full storage is an error', async () => {
  await assert.rejects(createFontStore().list(), /not available/);
  await assert.rejects(createFontStore({ indexedDB: fakeIndexedDB({ failOpen: true }) }).list(), /denied/);
  await assert.rejects(createFontStore({ indexedDB: fakeIndexedDB({ abort: true }) }).add({ id: 'a' }), /quota/);
});

const settingsPage = (lang = 'ru') => {
  const dom = new JSDOM(readFileSync(`site/${lang === 'en' ? 'en/' : ''}app/settings.html`, 'utf8'));
  const root = dom.window.document;
  root.querySelector('[data-font-license]').checked = true;
  const storage = createStorage(createMemoryBackend());
  initToasts({ root, setTimer: () => 0 });
  const toasts = () => root.body.textContent;
  return { dom, root, storage, toasts };
};
const memoryStore = (initial = []) => {
  const records = new Map(initial.map((item) => [item.id, item]));
  return {
    records,
    list: async () => [...records.values()],
    get: async (id) => records.get(id),
    add: async (record) => void records.set(record.id, record),
    remove: async (id) => void records.delete(id),
  };
};
const file = (name, data = bytes(WOFF2)) => ({ name, arrayBuffer: async () => data });
const choose = (root, id, value) => {
  const select = root.getElementById(id);
  select.value = value;
  select.dispatchEvent(new root.defaultView.Event('change', { bubbles: true }));
};
const sans = (root) => root.documentElement.style.getPropertyValue('--font-sans');

test('a font is uploaded, offered in both lists, chosen and deleted with the default coming back', async () => {
  const { root, storage, toasts } = settingsPage();
  const store = memoryStore();
  const fonts = initFonts({ root, storage, store, register: async () => {}, createId: () => 'one' });
  await fonts.ready;
  const input = root.querySelector('[data-font-file]');
  Object.defineProperty(input, 'files', { configurable: true, value: [file('<b>Mine.woff2')] });
  input.dispatchEvent(new root.defaultView.Event('change', { bubbles: true }));
  await tick();
  assert.match(toasts(), /Шрифт добавлен/);
  assert.equal(root.querySelector('[data-font-list] span').textContent, '<b>Mine');
  assert.equal(root.querySelector('[data-font-list] b'), null);
  assert.equal(root.querySelectorAll('option[value="user:one"]').length, 2);

  storage.set('settings', { 'ui-font': 'user:one', 'diagram-font': 'user:one' });
  choose(root, 'ui-font', 'user:one');
  await tick();
  assert.match(sans(root), /DSLKit User one/);

  root.querySelector('[data-font-remove]').click();
  await tick();
  assert.equal(store.records.size, 0);
  assert.deepEqual(storage.get('settings'), { 'ui-font': 'default', 'diagram-font': 'inter' });
  assert.equal(sans(root), '');
  assert.equal(root.getElementById('ui-font').value, 'default');
  root.querySelector('[data-fonts]').click();
  Object.defineProperty(input, 'files', { configurable: true, value: [] });
  input.dispatchEvent(new root.defaultView.Event('change', { bubbles: true }));
  root.querySelector('[data-fonts]').dispatchEvent(new root.defaultView.Event('change'));
});

test('bad files, a damaged font, the limit and a broken storage are reported', async () => {
  const { root, storage, toasts } = settingsPage('en');
  const full = memoryStore(Array.from({ length: FONT_LIMITS.maxFonts }, (_, i) => ({ id: `f${i}`, name: `F${i}` })));
  const fonts = initFonts({ root, storage, store: full, register: async () => {} });
  await fonts.ready;
  await fonts.add(file('a.txt'));
  assert.match(toasts(), /A woff2, woff, ttf or otf file is needed/);
  await fonts.add(file('a.woff2'));
  assert.match(toasts(), /No more than 10 fonts/);

  const damaged = initFonts({ root, storage, store: memoryStore(), register: async () => Promise.reject(new Error('bad')), createId: () => 'x' });
  await damaged.ready;
  await damaged.add(file('a.woff2'));
  assert.match(toasts(), /not a font or is damaged/);

  const broken = async () => Promise.reject(new Error('denied'));
  const failing = initFonts({ root, storage, store: { list: broken, get: broken, add: broken, remove: broken } });
  await failing.ready;
  await failing.add(file('a.woff2'));
  await failing.remove('x');
  assert.match(toasts(), /storage is unavailable or full/);
});

test('the chosen fonts are restored on every page; a font that does not load falls back to the default', async () => {
  const page = new JSDOM('<main></main>').window.document;
  initToasts({ root: page, setTimer: () => 0 });
  const storage = createStorage(createMemoryBackend());
  storage.set('settings', { 'ui-font': 'user:ok', 'diagram-font': 'serif' });
  const loaded = [];
  await initFonts({ root: page, storage, store: memoryStore([{ id: 'ok' }]), register: async (record) => loaded.push(record.id) }).ready;
  assert.deepEqual(loaded, ['ok']);
  assert.match(sans(page), /DSLKit User ok/);

  storage.set('settings', { 'ui-font': 'user:gone' });
  await initFonts({ root: page, storage, store: memoryStore() }).ready;
  assert.equal(sans(page), '');
  assert.match(page.body.textContent, /используется шрифт по умолчанию/);

  storage.set('settings', 'broken');
  const store = { get: async () => Promise.reject(new Error('denied')) };
  assert.equal(initFonts({ root: page, storage, store }), null);
  assert.equal(sans(page), '');
});

test('choosing a damaged saved font keeps the default and says so', async () => {
  const { root, storage, toasts } = settingsPage('en');
  const fonts = initFonts({ root, storage, store: memoryStore([{ id: 'bad', name: 'Bad' }]), register: async () => Promise.reject(new Error('bad')) });
  await fonts.ready;
  choose(root, 'ui-font', 'user:bad');
  choose(root, 'diagram-font', 'user:bad');
  await tick();
  assert.equal(sans(root), '');
  assert.match(toasts(), /did not load/);
});

test('the real registration gives the family to the page through FontFace', async () => {
  const dom = new JSDOM('<main></main>');
  const added = [];
  dom.window.FontFace = class {
    constructor(family) {
      this.family = family;
    }
    async load() {}
  };
  dom.window.document.fonts = { add: (face) => added.push(face.family) };
  const storage = createStorage(createMemoryBackend());
  storage.set('settings', { 'ui-font': 'user:a' });
  const store = memoryStore([{ id: 'a', data: bytes(WOFF2) }]);
  await initFonts({ root: dom.window.document, storage, store }).ready;
  assert.deepEqual(added, ['DSLKit User a']);
  const own = initFonts({ root: dom.window.document, storage });
  await own.ready;
  await own.add(file('a.woff2'));
});

const editor = () => {
  const dom = new JSDOM(readFileSync('site/app/editor.html', 'utf8'), { url: 'http://localhost/app/editor.html' });
  const root = dom.window.document;
  const storage = createStorage(createMemoryBackend());
  return { dom, root, storage };
};

test('the editor draws with the chosen font and the exported SVG carries it', async () => {
  const { dom, root, storage } = editor();
  storage.set('settings', { 'diagram-font': 'jetbrains-mono' });
  const runner = initDiagramRunner({ root, storage, autoRun: false });
  await runner.run();
  const svg = root.querySelector('.canvas__remote svg');
  assert.equal(svg.getAttribute('data-font'), 'jetbrains-mono');

  const asked = [];
  dom.window.fetch = async (url) => {
    asked.push(url);
    return { ok: true, arrayBuffer: async () => bytes(WOFF2) };
  };
  const saved = [];
  const menu = initExport({ root, save: (blob) => saved.push(blob) });
  await menu.exportAs('svg');
  const text = await new Promise((done) => {
    const reader = new dom.window.FileReader();
    reader.onload = () => done(reader.result);
    reader.readAsText(saved[0]);
  });
  assert.match(text, /@font-face/);
  assert.equal(new URL(asked[0]).pathname, '/fonts/jetbrains-mono-latin-400.woff2');

  dom.window.fetch = async () => ({ ok: false });
  await menu.exportAs('svg');
  assert.equal(saved.length, 2);
  assert.match(root.querySelector('.canvas__status').textContent, /Шрифт не удалось вложить/);

  root.querySelector('link[rel="stylesheet"]').remove();
  await menu.exportAs('svg');
  assert.equal(saved.length, 3);
});

test('a saved font that is no longer kept shows the default, and a new font gets its own id', async () => {
  const { root, storage } = settingsPage();
  storage.set('settings', { 'diagram-font': 'user:gone' });
  const store = memoryStore();
  const fonts = initFonts({ root, storage, store, register: async () => {} });
  await fonts.ready;
  assert.equal(root.getElementById('diagram-font').value, 'inter');
  await fonts.add(file('a.woff2'));
  assert.match([...store.records.keys()][0], /^[0-9a-f-]{36}$/);
});

test('an own font is embedded without a character range', async () => {
  const svg = drawing();
  svg.setAttribute('data-font', 'user:a');
  const store = { get: async () => ({ format: 'ttf', data: bytes('00010000') }) };
  const copy = await embedFont(svg, { store, fetchFile: async () => bytes(WOFF2) });
  assert.doesNotMatch(copy.querySelector('style').textContent, /unicode-range/);
});
