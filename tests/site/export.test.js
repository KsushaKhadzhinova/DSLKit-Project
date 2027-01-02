import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { showCode } from '../../site/js/components/code-lines.js';
import { NOTATIONS, TEMPLATES, parseDiagram } from '../../site/js/notations/index.js';
import { REVOKE_DELAY_MS, SYNC_DELAY_MS, download, initExport } from '../../site/js/components/export-menu.js';
import { drawioFile, fileName, htmlFile, rasterize, serializeSvg, sizeOf } from '../../site/js/utils/exporters.js';

const editorHtml = readFileSync('site/app/editor.html', 'utf8');
const editorHtmlEn = readFileSync('site/en/app/editor.html', 'utf8');
const svgOf = (window, attributes = 'viewBox="0 0 200 100"') => {
  const holder = window.document.createElement('div');
  holder.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" ${attributes}><rect width="10" height="10"/></svg>`;
  return holder.firstChild;
};
const blank = () => new JSDOM('<!doctype html><html><body></body></html>').window;

// A window whose images load at once and whose canvas remembers what was drawn on it.
const imageWindow = ({ fail = false, noBlob = false, content = 'x' } = {}) => {
  const window = blank();
  const drawn = {};
  window.Image = class {
    set src(value) {
      drawn.src = value;
      queueMicrotask(() => (fail ? this.onerror() : this.onload()));
    }
  };
  const createElement = window.document.createElement.bind(window.document);
  window.document.createElement = (name) => {
    if (name !== 'canvas') return createElement(name);
    const context = {
      fillRect: (...args) => (drawn.fill = args),
      drawImage: (...args) => (drawn.image = args),
    };
    const canvas = {
      getContext: () => context,
      toBlob: (callback, type, quality) => {
        drawn.type = type;
        drawn.quality = quality;
        callback(noBlob ? null : new window.Blob([content], { type }));
      },
    };
    drawn.canvas = canvas;
    drawn.context = context;
    return canvas;
  };
  return { window, drawn };
};

test('file names come from the title in any language', () => {
  assert.equal(fileName('Order process', 'svg'), 'order-process.svg');
  assert.equal(fileName('Процесс заказа №1', 'png'), 'процесс-заказа-1.png');
  assert.equal(fileName('  --  ', 'html'), 'diagram.html');
  assert.equal(fileName(undefined, 'drawio'), 'diagram.drawio');
  assert.equal(fileName('x'.repeat(100), 'svg'), `${'x'.repeat(60)}.svg`);
});

test('file names keep combining marks, never cut a surrogate pair and avoid Windows device names', () => {
  assert.equal(fileName('अनुच्छेद', 'png'), 'अनुच्छेद.png');
  assert.equal(fileName('CON', 'png'), 'diagram-con.png');
  assert.equal(fileName('com1', 'svg'), 'diagram-com1.svg');
  assert.equal(fileName(`${'a'.repeat(59)}\u{20BB7}`, 'png'), `${'a'.repeat(59)}\u{20BB7}.png`);
  assert.equal(fileName(`${'a'.repeat(60)}\u{20BB7}`, 'png'), `${'a'.repeat(60)}.png`);
  assert.equal(fileName(`${'a'.repeat(59)}-b`, 'png'), `${'a'.repeat(59)}.png`);
  assert.equal(fileName('a/b\\c:d*e?"<>|', 'png'), 'a-b-c-d-e.png');
});

test('the size comes from the view box, then from the attributes, then from the default', () => {
  const window = blank();
  assert.deepEqual(sizeOf(svgOf(window, 'viewBox="0 0 300 120"')), { width: 300, height: 120 });
  assert.deepEqual(sizeOf(svgOf(window, 'viewBox="0,0,50,40"')), { width: 50, height: 40 });
  assert.deepEqual(sizeOf(svgOf(window, 'width="640" height="480pt"')), { width: 640, height: 480 });
  assert.deepEqual(sizeOf(svgOf(window, 'viewBox="0 0 0 0" width="10" height="20"')), { width: 10, height: 20 });
  assert.deepEqual(sizeOf(svgOf(window, 'viewBox="a b c d"')), { width: 800, height: 600 });
  assert.deepEqual(sizeOf(svgOf(window, 'width="-5" height="x"')), { width: 800, height: 600 });
  assert.deepEqual(sizeOf(svgOf(window, '')), { width: 800, height: 600 });
});

test('a serialized SVG is a stand-alone file with namespace, size and view box', () => {
  const window = blank();
  const text = serializeSvg(svgOf(window, 'width="300" height="150"'), window);
  assert.match(text, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<svg /);
  assert.match(text, /xmlns="http:\/\/www.w3.org\/2000\/svg"/);
  assert.match(text, /width="300" height="150"/);
  assert.match(text, /viewBox="0 0 300 150"/);
  const own = serializeSvg(svgOf(window, 'viewBox="0 0 200 100"'), window);
  assert.match(own, /viewBox="0 0 200 100"/);
  assert.match(own, /width="200" height="100"/);
});

test('a raster image is drawn on a canvas with a white background at the chosen scale', async () => {
  const { window, drawn } = imageWindow();
  const blob = await rasterize({ svg: svgOf(window, 'viewBox="0 0 200 100"'), window });
  assert.equal(blob.type, 'image/png');
  assert.deepEqual([drawn.canvas.width, drawn.canvas.height], [400, 200]);
  assert.deepEqual(drawn.fill, [0, 0, 400, 200]);
  assert.equal(drawn.context.fillStyle, '#ffffff');
  assert.deepEqual(drawn.image.slice(1), [0, 0, 400, 200]);
  assert.match(drawn.src, /^data:image\/svg\+xml;charset=utf-8,%3C%3Fxml/);
  const jpeg = await rasterize({ svg: svgOf(window), window, type: 'image/jpeg', scale: 1, background: '#eeeeee' });
  assert.equal(jpeg.type, 'image/jpeg');
  assert.equal(drawn.quality, 0.92);
  assert.deepEqual([drawn.canvas.width, drawn.canvas.height], [200, 100]);
  assert.equal(drawn.context.fillStyle, '#eeeeee');
});

test('a drawing that cannot be loaded or a canvas without a result is an error', async () => {
  const bad = imageWindow({ fail: true });
  await assert.rejects(rasterize({ svg: svgOf(bad.window), window: bad.window }), /could not be converted/);
  const empty = imageWindow({ noBlob: true });
  await assert.rejects(rasterize({ svg: svgOf(empty.window), window: empty.window }), /gave no image/);
});

test('a draw.io file holds the drawing as an image and escapes the name', () => {
  const svgText = `<svg>${'я'.repeat(9000)}</svg>`;
  const text = drawioFile({ title: 'A & "B" <C>', svgText, width: 200.4, height: 100.6 });
  assert.match(text, /<mxfile host="DSLKit">/);
  assert.match(text, /name="A &amp; &quot;B&quot; &lt;C&gt;"/);
  assert.match(text, /width="200" height="101" as="geometry"/);
  assert.match(text, /pageWidth="280" pageHeight="181"/);
  const encoded = /image=data:image\/svg\+xml,([A-Za-z0-9+/=]+);/.exec(text)[1];
  assert.equal(Buffer.from(encoded, 'base64').toString('utf8'), svgText);
  assert.match(drawioFile({ title: '', svgText: '<svg/>', width: 1, height: 1 }), /name="Diagram"/);
});

test('an HTML file is self-contained, shows the drawing and the escaped code', () => {
  const page = htmlFile({ title: 'Order <1>', svgText: '<?xml version="1.0"?>\n<svg id="x"></svg>', source: 'a < b & "c"' });
  assert.match(page, /<html lang="ru">/);
  assert.match(page, /<title>Order &lt;1&gt;<\/title>/);
  assert.match(page, /<figure><svg id="x"><\/svg><\/figure>/);
  assert.doesNotMatch(page, /<\?xml/);
  assert.match(page, /<h2>Код диаграммы<\/h2>/);
  assert.match(page, /<pre>a &lt; b &amp; &quot;c&quot;<\/pre>/);
  assert.doesNotMatch(page, /<script|https?:\/\//);
  const english = htmlFile({ title: '', svgText: '<svg/>', source: '', lang: 'en' });
  assert.match(english, /<html lang="en">/);
  assert.match(english, /<title>DSLKit<\/title>/);
  assert.match(english, /<h2>Diagram code<\/h2>/);
});

const editor = (page = editorHtml, extra = {}) => {
  const { window } = extra.imageWindow ?? { window: new JSDOM(page, { url: 'http://localhost/' }).window };
  if (extra.imageWindow) window.document.documentElement.innerHTML = new JSDOM(page).window.document.documentElement.innerHTML;
  const { document } = window;
  const saved = [];
  const printed = [];
  const api = initExport({ root: document, save: (blob, name) => saved.push({ blob, name }), print: (html) => printed.push(html) });
  const remote = document.querySelector('.canvas__remote');
  return { window, document, api, saved, printed, remote, status: document.querySelector('.canvas__status') };
};
const draw = ({ window, remote }) => {
  remote.hidden = false;
  remote.replaceChildren(svgOf(window, 'viewBox="0 0 200 100"'));
};
test('a page without export buttons gets no export', () => {
  const window = new JSDOM('<!doctype html><html><body></body></html>').window;
  assert.equal(initExport({ root: window.document }), null);
  const bare = new JSDOM('<!doctype html><html><body><div class="app-page--editor"></div></body></html>').window;
  assert.equal(initExport({ root: bare.document }), null);
});

test('without a diagram on the canvas the export says what to do', async () => {
  const { api, saved, status, remote } = editor();
  remote.hidden = true;
  assert.equal(await api.exportAs('svg'), false);
  assert.equal(status.textContent, 'Нет диаграммы для экспорта: сначала нажмите «Запустить».');
  remote.hidden = false;
  assert.equal(await api.exportAs('svg'), false, 'an empty canvas has no drawing either');
  assert.equal(saved.length, 0);
  draw({ window: remote.ownerDocument.defaultView, remote });
  assert.equal(await api.exportAs('nope'), false, 'an unknown format');
  assert.equal(saved.length, 0);
});

test('every vector and document format becomes a file with a title based name', async () => {
  const context = editor();
  draw(context);
  const title = 'Order process';
  for (const [format, extension, type] of [
    ['svg', 'svg', 'image/svg+xml'],
    ['drawio', 'drawio', 'application/vnd.jgraph.mxfile'],
    ['html', 'html', 'text/html'],
  ]) {
    assert.equal(await context.api.exportAs(format), true, format);
    const { blob, name } = context.saved.at(-1);
    assert.equal(name, `${fileName(title, extension)}`);
    assert.equal(blob.type, type);
    assert.match(context.status.textContent, new RegExp(`Файл ${name.replace('.', '\\.')} сохранён`));
  }
});

test('PNG and JPEG are made by the canvas and named after the title', async () => {
  const image = imageWindow();
  const context = editor(editorHtml, { imageWindow: image });
  draw(context);
  assert.equal(await context.api.exportAs('png'), true);
  assert.equal(context.saved.at(-1).name, 'order-process.png');
  assert.equal(context.saved.at(-1).blob.type, 'image/png');
  assert.equal(await context.api.exportAs('jpeg'), true);
  assert.equal(context.saved.at(-1).name, 'order-process.jpg');
  assert.equal(context.saved.at(-1).blob.type, 'image/jpeg');
});

test('a failure while the file is prepared is shown, not thrown', async () => {
  const image = imageWindow({ fail: true });
  const context = editor(editorHtml, { imageWindow: image });
  draw(context);
  assert.equal(await context.api.exportAs('png'), false);
  assert.equal(context.status.textContent, 'Не удалось подготовить файл. Попробуйте ещё раз.');
  assert.equal(context.saved.length, 0);
});

test('the buttons of the menu start the export and the English page speaks English', async () => {
  const context = editor(editorHtml);
  draw(context);
  context.document.querySelector('[data-export="svg"]').click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(context.saved.length, 1);
  assert.equal(context.document.querySelectorAll('[data-export]').length, 18);
  const english = editor(editorHtmlEn);
  english.remote.hidden = true;
  await english.api.exportAs('svg');
  assert.equal(english.status.textContent, 'There is no diagram to export: press Run first.');
  draw(english);
  await english.api.exportAs('svg');
  assert.match(english.status.textContent, /^File .*\.svg saved\.$/);
  assert.equal(english.document.querySelectorAll('[data-export]').length, 18);
});

test('the file is handed to the browser as a download link', () => {
  const window = new JSDOM(editorHtml, { url: 'http://localhost/' }).window;
  const calls = [];
  window.URL.createObjectURL = (blob) => {
    calls.push(['create', blob.type]);
    return 'blob:test/1';
  };
  window.URL.revokeObjectURL = (url) => calls.push(['revoke', url]);
  window.HTMLAnchorElement.prototype.click = function click() {
    calls.push(['click', this.download, this.href]);
  };
  const timers = [];
  window.setTimeout = (callback, delay) => timers.push([callback, delay]);
  const api = initExport({ root: window.document });
  const remote = window.document.querySelector('.canvas__remote');
  remote.hidden = false;
  remote.replaceChildren(svgOf(window));
  return api.exportAs('svg').then(() => {
    assert.deepEqual(calls, [
      ['create', 'image/svg+xml'],
      ['click', 'order-process.svg', 'blob:test/1'],
    ]);
    assert.equal(timers.length, 1);
    assert.equal(timers[0][1], REVOKE_DELAY_MS);
    timers[0][0]();
    assert.deepEqual(calls.at(-1), ['revoke', 'blob:test/1']);
    assert.equal(window.document.querySelector('a[download]'), null, 'the link is removed again');
  });
});

test('the export works on a page without a status line', async () => {
  const window = new JSDOM(
    '<!doctype html><html lang="ru"><body><div class="app-page--editor"><button data-export="svg"></button><ol class="code__lines"><li class="code__line"><code>diagram graph "A"</code></li></ol><div class="canvas__remote"></div></div></body></html>',
  ).window;
  const saved = [];
  const api = initExport({ root: window.document, save: (blob, name) => saved.push(name) });
  assert.equal(await api.exportAs('svg'), false);
  window.document.querySelector('.canvas__remote').replaceChildren(svgOf(window));
  assert.equal(await api.exportAs('svg'), true);
  assert.deepEqual(saved, ['a.svg']);
});

const textButtons = (context) => [...context.document.querySelectorAll('[data-export="puml"], [data-export="mmd"]')];
const writeCode = (context, code) => {
  showCode(context.document, context.document.querySelector('.code__lines'), code);
  context.document.querySelector('.app-page--editor').dispatchEvent(new context.window.CustomEvent('dslkit:run', { bubbles: true }));
};

test('the text formats are switched off with a reason for a notation that has no faithful mapping', () => {
  const context = editor();
  writeCode(context, TEMPLATES.idef0);
  for (const button of textButtons(context)) {
    assert.equal(button.getAttribute('aria-disabled'), 'true');
    assert.match(button.title, /^У нотации «.+» нет точного соответствия в (PlantUML|Mermaid)/);
  }
  assert.match(context.document.querySelector('[data-export-note]').textContent, /нет точного соответствия/);
  assert.equal(context.document.querySelector('[data-export="puml"]').getAttribute('aria-describedby'), 'export-text-note');
});

test('the Sequelize and Prisma files are offered for an ER diagram only, with no note for the other diagrams', async () => {
  const context = editor();
  const button = (name) => context.document.querySelector(`[data-export="${name}"]`);
  writeCode(context, TEMPLATES['uml-state']);
  assert.equal(button('prisma').getAttribute('aria-disabled'), 'true');
  assert.equal(button('sequelize').getAttribute('aria-disabled'), 'true');
  assert.match(button('prisma').title, /нет точного соответствия в Prisma/);
  assert.equal(context.document.querySelector('[data-export-note]').textContent, '');
  writeCode(context, TEMPLATES.erd);
  assert.equal(button('prisma').getAttribute('aria-disabled'), 'false');
  assert.equal(await context.api.exportAs('prisma'), true);
  assert.equal(await context.api.exportAs('sequelize'), true);
  assert.match(context.status.textContent, /^Файл .+\.js сохранён\.$/);
  writeCode(context, TEMPLATES['uml-state']);
  assert.equal(await context.api.exportAs('prisma'), false);
});

test('the text formats follow the code: a notation with a mapping switches them on and clears the note', () => {
  const context = editor();
  writeCode(context, TEMPLATES.idef0);
  writeCode(context, TEMPLATES['uml-state']);
  for (const button of textButtons(context)) {
    assert.equal(button.getAttribute('aria-disabled'), 'false');
    assert.equal(button.title, '');
  }
  assert.equal(context.document.querySelector('[data-export-note]').textContent, '');
});

test('PlantUML and Mermaid files are saved as plain text with their own extension, the status is shown', async () => {
  const context = editor();
  writeCode(context, TEMPLATES['uml-sequence']);
  assert.equal(await context.api.exportAs('puml'), true);
  assert.equal(await context.api.exportAs('mmd'), true);
  assert.deepEqual(
    context.saved.map((item) => item.name.split('.').pop()),
    ['puml', 'mmd'],
  );
  assert.equal(context.saved[0].blob.type, 'text/plain;charset=utf-8');
  assert.equal(await context.saved[0].blob.text().then((text) => text.startsWith('@startuml')), true);
  assert.equal(await context.saved[1].blob.text().then((text) => text.startsWith('sequenceDiagram')), true);
  assert.match(context.status.textContent, /^Файл .+.mmd сохранён.$/);
});

test('the text export needs no drawing on the board, only code', async () => {
  const context = editor();
  context.remote.hidden = true;
  writeCode(context, TEMPLATES.dfd);
  assert.equal(await context.api.exportAs('puml'), true);
});

test('a refused text export saves nothing and says why, in both languages', async () => {
  const ru = editor();
  writeCode(ru, TEMPLATES.idef0);
  assert.equal(await ru.api.exportAs('puml'), false);
  assert.match(ru.status.textContent, /нет точного соответствия в PlantUML/);
  writeCode(ru, '');
  assert.equal(await ru.api.exportAs('mmd'), false);
  assert.equal(ru.status.textContent, 'Нет диаграммы для экспорта в текст: введите код диаграммы.');
  writeCode(
    ru,
    `${TEMPLATES['uml-sequence']}
ghost -> nobody : lost`,
  );
  assert.equal(await ru.api.exportAs('mmd'), false);
  assert.match(ru.status.textContent, /есть ошибки/);
  assert.equal(ru.saved.length, 0);
  const en = editor(editorHtmlEn);
  writeCode(en, TEMPLATES.idef0);
  assert.equal(await en.api.exportAs('mmd'), false);
  assert.match(en.status.textContent, /has no exact mapping in Mermaid/);
  writeCode(en, '');
  await en.api.exportAs('mmd');
  assert.equal(en.status.textContent, 'There is no diagram to export as text: enter the diagram code.');
  writeCode(
    en,
    `${TEMPLATES['uml-sequence']}
ghost -> nobody : lost`,
  );
  await en.api.exportAs('puml');
  assert.match(en.status.textContent, /has errors/);
});

test('a colour that a text format cannot carry is dropped without an error and the note says so; a carried colour needs no note', async () => {
  const state = TEMPLATES['uml-state'];
  const context = editor();
  writeCode(context, state.replace(/^state (\w+) "([^"]*)"/m, 'state $1 "$2" color=#ff8800'));
  assert.equal(context.document.querySelector('[data-export="mmd"]').getAttribute('aria-disabled'), 'false');
  assert.match(context.document.querySelector('[data-export-note]').textContent, /цвет блоков не попадёт в PlantUML и Mermaid/);
  assert.equal(await context.api.exportAs('mmd'), true);
  assert.match(context.status.textContent, /^Файл .+ сохранён\. Цвет блоков не попадёт в файл\.$/);
  const en = editor(editorHtmlEn);
  writeCode(en, state.replace(/^state (\w+) "([^"]*)"/m, 'state $1 "$2" color=#ff8800'));
  assert.match(en.document.querySelector('[data-export-note]').textContent, /colours of blocks are not carried to PlantUML and Mermaid/);
  await en.api.exportAs('puml');
  assert.match(en.status.textContent, /colour of blocks is not in the file\.$/);
  const plain = editor();
  writeCode(plain, TEMPLATES.dfd.replace('process 2 "Take payment"', 'process 2 "Take payment" color=#ff8800'));
  assert.match(plain.document.querySelector('[data-export-note]').textContent, /не хранят тип нотации/);
});

test('a notation that Mermaid and PlantUML read as another diagram is warned about, before and after the export', async () => {
  const ru = editor();
  writeCode(ru, TEMPLATES.bpmn);
  assert.match(ru.document.querySelector('[data-export-note]').textContent, /Mermaid и PlantUML не хранят тип нотации/);
  assert.equal(await ru.api.exportAs('mmd'), true);
  assert.match(ru.status.textContent, /Mermaid не хранит тип нотации: другие программы прочтут схему как обычную/);
  const en = editor(editorHtmlEn);
  writeCode(en, TEMPLATES.bpmn);
  assert.match(en.document.querySelector('[data-export-note]').textContent, /do not keep the notation type/);
  await en.api.exportAs('puml');
  assert.match(en.status.textContent, /PlantUML does not keep the type of the notation/);
});

const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0, 0, 0xff, 0xc0, 0x00, 0x0b, 8, 0x00, 0x1e, 0x00, 0x32, 3, 0, 0, 0, 0xff, 0xd9]);

test('PDF export puts the picture on a page of the size of the drawing', async () => {
  const context = editor(editorHtml, { imageWindow: imageWindow({ content: JPEG }) });
  draw(context);
  assert.equal(await context.api.exportAs('pdf'), true);
  assert.equal(context.saved[0].name, 'order-process.pdf');
  assert.equal(context.saved[0].blob.type, 'application/pdf');
  assert.match(await context.saved[0].blob.text(), /^%PDF-1\.4[\s\S]*\/MediaBox \[0 0 200 100\]/);
  const broken = editor(editorHtml, { imageWindow: imageWindow() });
  draw(broken);
  assert.equal(await broken.api.exportAs('pdf'), false);
});

test('documentation export makes Markdown, a Word file and a PDF sheet with the frame', async () => {
  const context = editor(editorHtml, { imageWindow: imageWindow({ content: JPEG }) });
  draw(context);
  assert.equal(await context.api.exportAs('doc-md'), true);
  assert.match(context.saved[0].name, /\.md$/);
  assert.match(await context.saved[0].blob.text(), /\*\*Таблица 1 – Блоки диаграммы\*\*/);
  assert.equal(await context.api.exportAs('doc-docx'), true);
  assert.match(context.saved[1].name, /\.docx$/);
  assert.equal(context.saved[1].blob.type, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  assert.equal(await context.api.exportAs('doc-pdf'), true);
  assert.equal(context.saved[2].blob.type, 'application/pdf');
  assert.match(await context.saved[2].blob.text(), /^%PDF-1\.4[\s\S]*\/MediaBox \[0 0 \d+ \d+\]/);
});

test('ZIP export holds the code, the drawing in every form and the text formats of the notation', async () => {
  const context = editor(editorHtml, { imageWindow: imageWindow({ content: JPEG }) });
  draw(context);
  showCode(context.document, context.document.querySelector('.code__lines'), TEMPLATES.bpmn);
  assert.equal(await context.api.exportAs('zip'), true);
  const { blob, name } = context.saved[0];
  assert.match(name, /\.zip$/);
  assert.equal(blob.type, 'application/zip');
  const names = (await blob.text()).match(/[\w-]+\.(dsl|svg|png|jpg|pdf|drawio|html|mmd|puml)/g);
  for (const extension of ['dsl', 'svg', 'png', 'jpg', 'pdf', 'drawio', 'html', 'mmd', 'puml'])
    assert.ok(
      names.some((item) => item.endsWith(`.${extension}`)),
      extension,
    );
  showCode(context.document, context.document.querySelector('.code__lines'), 'diagram idef0 "Broken"\nx');
  assert.equal(await context.api.exportAs('zip'), true);
  assert.doesNotMatch(await context.saved[1].blob.text(), /\.puml/);
});

test('the picture and the SVG are copied to the clipboard, a refusal is reported', async () => {
  const written = [];
  const window = new JSDOM(editorHtml, { url: 'http://localhost/' }).window;
  window.ClipboardItem = class {
    constructor(items) {
      this.items = items;
    }
  };
  Object.defineProperty(window.navigator, 'clipboard', {
    value: {
      write: async (items) => written.push(['image', Object.keys(items[0].items)[0]]),
      writeText: async (text) => written.push(['text', text.slice(0, 5)]),
    },
    configurable: true,
  });
  const png = imageWindow();
  const svgDrawing = initExport({ root: window.document, save: () => {} });
  const remote = window.document.querySelector('.canvas__remote');
  remote.hidden = false;
  remote.replaceChildren(svgOf(window));
  assert.equal(await svgDrawing.exportAs('copy-svg'), true);
  assert.deepEqual(written[0], ['text', '<?xml']);
  assert.match(window.document.querySelector('.canvas__status').textContent, /SVG скопирован/);
  assert.ok(png);
  const refused = editor(editorHtmlEn, { imageWindow: imageWindow() });
  draw(refused);
  const failing = initExport({ root: refused.document, save: () => {}, copy: async () => Promise.reject(new Error('no')) });
  assert.equal(await failing.exportAs('copy-png'), false);
  assert.match(refused.status.textContent, /Браузер не дал записать в буфер/);
  const works = initExport({ root: refused.document, save: () => {}, copy: async () => {} });
  assert.equal(await works.exportAs('copy-png'), true);
  assert.match(refused.status.textContent, /PNG скопирован в буфер обмена/);
});

test('copying a PNG hands the image to the clipboard as an item', async () => {
  const written = [];
  const { window } = imageWindow();
  window.document.documentElement.innerHTML = new JSDOM(editorHtml).window.document.documentElement.innerHTML;
  window.ClipboardItem = class {
    constructor(items) {
      this.items = items;
    }
  };
  Object.defineProperty(window.navigator, 'clipboard', { value: { write: async (items) => written.push(Object.keys(items[0].items)[0]) }, configurable: true });
  const api = initExport({ root: window.document, save: () => {} });
  const remote = window.document.querySelector('.canvas__remote');
  remote.hidden = false;
  remote.replaceChildren(svgOf(window));
  assert.equal(await api.exportAs('copy-png'), true);
  assert.deepEqual(written, ['image/png']);
});

test('the English page reports the copy in English', async () => {
  const window = new JSDOM(editorHtmlEn, { url: 'http://localhost/' }).window;
  const english = initExport({ root: window.document, save: () => {}, copy: async () => {} });
  const remote = window.document.querySelector('.canvas__remote');
  remote.hidden = false;
  remote.replaceChildren(svgOf(window));
  assert.equal(await english.exportAs('copy-svg'), true);
  assert.equal(window.document.querySelector('.canvas__status').textContent, 'SVG copied to the clipboard.');
});

test('a big code is checked for the text formats after a pause, and a new run restarts the pause', () => {
  const timers = [];
  const cleared = [];
  const window = new JSDOM(editorHtml, { url: 'http://localhost/' }).window;
  const { document } = window;
  initExport({ root: document, save: () => {}, setTimer: (fn, ms) => (timers.push({ fn, ms }), timers.length), clearTimer: (id) => cleared.push(id) });
  const note = document.querySelector('[data-export-note]');
  const run = (code) => {
    showCode(document, document.querySelector('.code__lines'), code);
    document.querySelector('.app-page--editor').dispatchEvent(new window.CustomEvent('dslkit:run', { bubbles: true }));
  };
  run(TEMPLATES.idef0);
  assert.match(note.textContent, /нет точного соответствия/, 'a small code is checked at once');
  assert.equal(timers.length, 0);
  run(`${TEMPLATES['uml-class']}\n${'# padding\n'.repeat(500)}`);
  assert.equal(timers.length, 1, 'a big code waits');
  assert.equal(timers[0].ms, SYNC_DELAY_MS);
  assert.match(note.textContent, /нет точного соответствия/, 'the note still shows the old answer');
  run(`${TEMPLATES['uml-class']}\n${'# padding\n'.repeat(501)}`);
  assert.deepEqual(cleared, [1], 'the earlier pause is cancelled');
  timers[1].fn();
  assert.doesNotMatch(note.textContent, /нет точного соответствия/);
  run(TEMPLATES.idef0);
  assert.deepEqual(cleared, [1], 'nothing is waiting any more, so nothing is cancelled');
  assert.match(note.textContent, /нет точного соответствия/);
});

test('Visio export is refused for a picture without blocks and saved for a drawing with blocks', async () => {
  const context = editor();
  draw(context);
  assert.equal(await context.api.exportAs('vsdx'), false);
  assert.equal(context.status.textContent, 'Не удалось подготовить файл. Попробуйте ещё раз.');
  const markup = NOTATIONS.bpmn.render(parseDiagram(TEMPLATES.bpmn));
  context.remote.replaceChildren(new JSDOM(`<body>${markup}</body>`).window.document.querySelector('svg'));
  assert.equal(await context.api.exportAs('vsdx'), true);
  const { blob, name } = context.saved.at(-1);
  assert.match(name, /\.vsdx$/);
  assert.equal(blob.type, 'application/vnd.ms-visio.drawing');
});

test('printing builds a page from the chosen sheet, orientation and frame and hands it to the printer', async () => {
  const context = editor();
  context.remote.hidden = false;
  context.remote.replaceChildren(new JSDOM(`<body>${NOTATIONS.bpmn.render(parseDiagram(TEMPLATES.bpmn))}</body>`).window.document.querySelector('svg'));
  context.document.querySelector('[data-print="sheet"]').value = 'A3';
  context.document.querySelector('[data-print="frame"]').value = 'stamp';
  assert.equal(await context.api.exportAs('print'), true);
  assert.equal(context.saved.length, 0, 'nothing is downloaded');
  assert.match(context.printed[0], /size:420mm 297mm/);
  assert.match(context.printed[0], /<table class="stamp">/);
  assert.equal(context.status.textContent, 'Открыт диалог печати.');
  showCode(context.document, context.document.querySelector('.code__lines'), 'diagram foo');
  assert.equal(await context.api.exportAs('print'), true);
  assert.doesNotMatch(context.printed[1], /undefined/, 'a code without a known notation leaves the notation of the title block empty');
});

test('the print frame is removed after the print dialog, and a page without the controls prints with defaults', async () => {
  const html =
    '<!doctype html><html><body><div class="app-page--editor"><button data-export="print"></button><div class="canvas__remote"><svg viewBox="0 0 10 10"></svg></div><div class="code__lines"></div></div></body></html>';
  const window = new JSDOM(html).window;
  const calls = [];
  const original = window.HTMLIFrameElement.prototype;
  const api = initExport({ root: window.document });
  assert.ok(api);
  Object.defineProperty(original, 'contentWindow', {
    configurable: true,
    get() {
      const frame = this;
      return { print: () => calls.push('print'), addEventListener: (type, handler) => type === 'afterprint' && calls.push(() => (handler(), frame)) };
    },
  });
  assert.equal(await api.exportAs('print'), true);
  const frame = window.document.querySelector('iframe');
  assert.ok(frame);
  frame.dispatchEvent(new window.Event('load'));
  assert.equal(calls[1], 'print');
  calls[0]();
  assert.equal(window.document.querySelector('iframe'), null);
});

test('a size given as a share of the parent is not taken as pixels', () => {
  const window = blank();
  assert.deepEqual(sizeOf(svgOf(window, 'width="100%" height="100%"')), { width: 800, height: 600 });
  assert.deepEqual(sizeOf(svgOf(window, 'width="100%" height="300"')), { width: 800, height: 300 });
});

test('a very small drawing still gets a canvas of one pixel at least', async () => {
  const { window, drawn } = imageWindow();
  await rasterize({ svg: svgOf(window, 'viewBox="0 0 0.2 0.2"'), window, scale: 1 });
  assert.deepEqual([drawn.canvas.width, drawn.canvas.height], [1, 1]);
});

test('the temporary address of a download is revoked after the click, not during it', async () => {
  const window = blank();
  const calls = [];
  window.URL.createObjectURL = () => 'blob:one';
  window.URL.revokeObjectURL = (address) => calls.push(address);
  window.HTMLAnchorElement.prototype.click = function click() {
    calls.push(`click:${this.download}:${this.href}`);
  };
  download(window.document, 5)(new window.Blob(['x']), 'a.png');
  assert.deepEqual(calls, ['click:a.png:blob:one']);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.deepEqual(calls, ['click:a.png:blob:one', 'blob:one']);
  assert.equal(window.document.querySelector('a'), null);
});

test('the theme chosen in the menu colours the exported SVG, HTML and draw.io files', async () => {
  const context = editor(editorHtml);
  draw(context);
  const select = context.document.querySelector('[data-export-theme]');
  assert.deepEqual(
    [...select.options].map((option) => option.value),
    ['light', 'dark', 'gost', 'print'],
  );
  select.value = 'dark';
  await context.api.exportAs('svg');
  assert.match(await context.saved.at(-1).blob.text(), /data-theme-background="dark"[^>]*fill="#111827"|fill="#111827"/);
  await context.api.exportAs('html');
  assert.match(await context.saved.at(-1).blob.text(), /figure\{[^}]*background:#111827/);
  await context.api.exportAs('drawio');
  assert.equal(context.saved.at(-1).blob.type, 'application/vnd.jgraph.mxfile');
  select.value = 'unknown';
  await context.api.exportAs('svg');
  assert.doesNotMatch(await context.saved.at(-1).blob.text(), /data-theme/);
});

test('the English editor offers the same four themes', () => {
  const english = editor(editorHtmlEn);
  assert.equal(english.document.querySelectorAll('[data-export-theme] option').length, 4);
});

test('the chosen theme is stored and restored, and a broken storage is ignored', () => {
  const make = (storage) => {
    const window = new JSDOM(editorHtml, { url: 'http://localhost/' }).window;
    initExport({ root: window.document, storage });
    return window.document.querySelector('[data-export-theme]');
  };
  const data = {};
  const storage = { getItem: (key) => data[key] ?? null, setItem: (key, value) => (data[key] = value) };
  const first = make(storage);
  first.value = 'gost';
  first.dispatchEvent(new first.ownerDocument.defaultView.Event('change'));
  assert.equal(data['dslkit.export-theme'], 'gost');
  assert.equal(make(storage).value, 'gost');
  data['dslkit.export-theme'] = 'bogus';
  assert.equal(make(storage).value, 'light');
  const broken = {
    getItem: () => {
      throw new Error('off');
    },
    setItem: () => {
      throw new Error('off');
    },
  };
  const select = make(broken);
  assert.equal(select.value, 'light');
  select.value = 'dark';
  select.dispatchEvent(new select.ownerDocument.defaultView.Event('change'));
  assert.equal(select.value, 'dark');
});
