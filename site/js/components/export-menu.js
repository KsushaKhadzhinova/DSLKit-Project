// @ts-nocheck -- type-check debt: remove this line when the file passes npm run typecheck
import { NOTATIONS, parseDiagram } from '../notations/index.js';
import { ORM_FORMATS, exportText } from '../export/text-formats.js';
import { drawioFile, fileName, htmlFile, rasterize, serializeSvg, sizeOf } from '../utils/exporters.js';
import { createFontStore } from '../storage/fonts.js';
import { embedFont } from '../utils/fonts.js';
import { printPage } from '../utils/print-sheet.js';
import { readCode } from './code-lines.js';
import { notify } from './toast.js';
import { formatDateTime, pageLanguage } from '../utils/lang.js';

const TEXT = {
  ru: {
    none: 'Нет диаграммы для экспорта: сначала нажмите «Запустить».',
    saved: (name) => `Файл ${name} сохранён.`,
    copied: (what) => `${what} скопирован в буфер обмена.`,
    copyFailed: 'Браузер не дал записать в буфер обмена. Сохраните файл кнопкой экспорта.',
    fontMissing: 'Шрифт не удалось вложить в файл: будет показан шрифт по умолчанию.',
    printing: 'Открыт диалог печати.',
    failed: 'Не удалось подготовить файл. Попробуйте ещё раз.',
    colorDropped: 'Цвет блоков не попадёт в файл.',
    lastGood: 'Есть ошибки в коде: будет выгружена последняя успешная схема.',
    typeDropped: (format) => `${format} не хранит тип нотации: другие программы прочтут схему как обычную; DSLKit вернёт тип из строки с кодом в конце файла.`,
    typeNote: 'Mermaid и PlantUML не хранят тип нотации этой диаграммы: в другой программе схема откроется как обычная, DSLKit вернёт тип из кода в файле.',
    colorNote: 'У этой нотации цвет блоков не попадёт в PlantUML и Mermaid: файл будет без цвета.',
    refusal: {
      empty: 'Нет диаграммы для экспорта в текст: введите код диаграммы.',
      errors: (name) => `В коде диаграммы (${name}) есть ошибки: исправьте их, иначе файл был бы неполным. Экспорт в текст отключён.`,
      notation: (name, format) => `У нотации «${name}» нет точного соответствия в ${format}: экспорт отключён, чтобы не выдать неверный файл.`,
    },
  },
  en: {
    none: 'There is no diagram to export: press Run first.',
    saved: (name) => `File ${name} saved.`,
    copied: (what) => `${what} copied to the clipboard.`,
    copyFailed: 'The browser did not allow writing to the clipboard. Save the file with an export button.',
    fontMissing: 'The font could not be put into the file: the default font will be shown.',
    printing: 'The print dialog is open.',
    failed: 'The file could not be prepared. Try again.',
    colorDropped: 'The colour of blocks is not in the file.',
    lastGood: 'The code has errors: the last successful diagram will be exported.',
    typeDropped: (format) =>
      `${format} does not keep the type of the notation: other programs read the diagram as a plain one; DSLKit restores the type from the line with the code at the end of the file.`,
    typeNote:
      'Mermaid and PlantUML do not keep the notation type of this diagram: another program opens it as a plain one, DSLKit restores the type from the code in the file.',
    colorNote: 'In this notation the colours of blocks are not carried to PlantUML and Mermaid: the file has no colour.',
    refusal: {
      empty: 'There is no diagram to export as text: enter the diagram code.',
      errors: (name) => `The diagram code (${name}) has errors: fix them, or the file would be incomplete. The text export is switched off.`,
      notation: (name, format) => `The notation "${name}" has no exact mapping in ${format}: the export is switched off so that no wrong file is produced.`,
    },
  },
};
const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());
// Opening the storage can throw (a page of an opaque origin, blocked cookies): then there is none.
const browserStorage = (root) => {
  try {
    return root.defaultView.localStorage;
  } catch {
    return null;
  }
};
// The code of the themes is loaded only when a theme other than the light one is chosen.
const DEFAULT_THEME = 'light';
const THEME_IDS = ['light', 'dark', 'gost', 'print'];
const THEME_KEY = 'dslkit.export-theme';
const LANGUAGE_NAME = { plantuml: 'PlantUML', mermaid: 'Mermaid', sequelize: 'Sequelize', prisma: 'Prisma' };

// The browser downloads a file when a link to a temporary address of the data is clicked.
// The temporary address lives a little longer than the click: some browsers start reading the data after it, and a revoked address gives a failed download.
export const REVOKE_DELAY_MS = 10_000;
export const download =
  (root, delay = REVOKE_DELAY_MS) =>
  (blob, name) => {
    const { URL } = root.defaultView;
    const link = root.createElement('a');
    const address = URL.createObjectURL(blob);
    link.href = address;
    link.download = name;
    root.body.append(link);
    link.click();
    link.remove();
    root.defaultView.setTimeout(() => URL.revokeObjectURL(address), delay);
  };

// The page is printed from a hidden frame, so the diagram page itself stays as it is; the frame is removed when the dialog of the browser is closed.
const printFrame = (root) => (html) => {
  const frame = root.createElement('iframe');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden';
  frame.srcdoc = html;
  frame.addEventListener('load', () => {
    frame.contentWindow.addEventListener('afterprint', () => frame.remove());
    frame.contentWindow.print();
  });
  root.body.append(frame);
};

// The writers of the heavy formats are fetched the first time the format is chosen, so the editor does not carry them to people who only draw.
const docs = () => import('../utils/model-docs.js');
const pdfOf = async (jpeg, size) => (await import('../utils/pdf-file.js')).pdfFromJpeg({ jpeg, ...size });

const FORMATS = {
  // Printing: the sheet, the orientation and the frame come from the controls of the menu; the page is made here and given to the printer.
  print: {
    print: true,
    make: ({ svg, window, title, source, lang, options }) =>
      printPage({
        title,
        svgText: serializeSvg(svg, window, source),
        ...sizeOf(svg),
        ...options,
        lang,
        notation: NOTATIONS[parseDiagram(source).notation]?.name[lang] ?? '',
        date: formatDateTime(Date.now(), lang),
      }),
  },
  svg: { extension: 'svg', make: ({ svg, window, source }) => new window.Blob([serializeSvg(svg, window, source)], { type: 'image/svg+xml' }) },
  png: { extension: 'png', make: ({ svg, window }) => rasterize({ svg, window, type: 'image/png' }) },
  jpeg: { extension: 'jpg', make: ({ svg, window }) => rasterize({ svg, window, type: 'image/jpeg' }) },
  drawio: {
    extension: 'drawio',
    // Blocks and lines become shapes and connectors; a drawing without blocks (a Kroki picture) is placed as one picture.
    make: async ({ svg, window, title, source }) => {
      const size = sizeOf(svg);
      const { drawioShapesFile } = await import('../utils/drawio-shapes.js');
      const text = drawioShapesFile({ title, svg, source, ...size }) ?? drawioFile({ title, svgText: serializeSvg(svg, window), source, ...size });
      return new window.Blob([text], { type: 'application/vnd.jgraph.mxfile' });
    },
  },
  // Visio: only a drawing with blocks can become shapes; a picture of another kind has none, and the export reports a failure.
  vsdx: {
    extension: 'vsdx',
    make: async ({ svg, window, title }) => {
      const { vsdxFile } = await import('../utils/vsdx-file.js');
      const bytes = vsdxFile({ title, svg, ...sizeOf(svg) });
      if (bytes === null) throw new Error('The drawing has no blocks to turn into Visio shapes.');
      return new window.Blob([bytes], { type: 'application/vnd.ms-visio.drawing' });
    },
  },
  pdf: {
    extension: 'pdf',
    make: async ({ svg, window }) => {
      const jpeg = await bytesOf(await rasterize({ svg, window, type: 'image/jpeg' }));
      return new window.Blob([await pdfOf(jpeg, sizeOf(svg))], { type: 'application/pdf' });
    },
  },
  // Documentation from the model: a Markdown file, a Word file and a PDF sheet with the frame and the title block of GOST.
  'doc-md': {
    extension: 'md',
    make: async ({ svg, window, source, lang }) => {
      const { docModel, markdownDoc } = await docs();
      const model = docModel(source, lang, formatDateTime(Date.now(), lang));
      return new window.Blob([markdownDoc(model, fileName(model.title, 'svg'))], { type: 'text/markdown' });
    },
  },
  'doc-docx': {
    extension: 'docx',
    make: async ({ svg, window, source, lang }) => {
      const { docModel, docxFile } = await docs();
      const model = docModel(source, lang, formatDateTime(Date.now(), lang));
      const png = await bytesOf(await rasterize({ svg, window, type: 'image/png' }));
      return new window.Blob([docxFile(model, png, ...Object.values(sizeOf(svg)))], {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
    },
  },
  'doc-pdf': {
    extension: 'pdf',
    make: async ({ svg, window, source, lang }) => {
      const { docModel, sheetSvg } = await docs();
      const model = docModel(source, lang, formatDateTime(Date.now(), lang));
      const { width, height } = sizeOf(svg);
      const sheet = new window.DOMParser().parseFromString(sheetSvg(model, serializeSvg(svg, window), width, height), 'image/svg+xml').documentElement;
      const jpeg = await bytesOf(await rasterize({ svg: sheet, window, type: 'image/jpeg' }));
      const page = sizeOf(sheet);
      return new window.Blob([await pdfOf(jpeg, { width: Math.round(page.width * 0.75), height: Math.round(page.height * 0.75) })], {
        type: 'application/pdf',
      });
    },
  },
  // The whole diagram in one archive: the code, the drawing as SVG, PNG, JPEG, PDF, draw.io and HTML, and the text formats that are exact for this notation.
  zip: {
    extension: 'zip',
    make: async ({ svg, window, title, source, lang, background }) => {
      const base = fileName(title, 'x').slice(0, -2);
      const jpeg = await bytesOf(await rasterize({ svg, window, type: 'image/jpeg' }));
      const svgText = serializeSvg(svg, window, source);
      const files = [
        { name: `${base}.dsl`, data: source },
        { name: `${base}.svg`, data: svgText },
        { name: `${base}.png`, data: await bytesOf(await rasterize({ svg, window, type: 'image/png' })) },
        { name: `${base}.jpg`, data: jpeg },
        { name: `${base}.pdf`, data: await pdfOf(jpeg, sizeOf(svg)) },
        { name: `${base}.drawio`, data: await (await FORMATS.drawio.make({ svg, window, title, source })).text() },
        { name: `${base}.html`, data: htmlFile({ title, svgText, source, lang, background }) },
      ];
      for (const format of ['plantuml', 'mermaid']) {
        const result = exportText(source, format);
        if (result.ok) files.push({ name: `${base}.${result.extension}`, data: result.text });
      }
      return new window.Blob([(await import('../utils/zip-writer.js')).zipFiles(files)], { type: 'application/zip' });
    },
  },
  'copy-png': { copy: true, label: { ru: 'PNG', en: 'PNG' }, make: ({ svg, window }) => rasterize({ svg, window, type: 'image/png' }) },
  'copy-svg': {
    copy: true,
    label: { ru: 'SVG', en: 'SVG' },
    make: ({ svg, window, source }) => new window.Blob([serializeSvg(svg, window, source)], { type: 'image/svg+xml' }),
  },
  puml: { text: 'plantuml' },
  mmd: { text: 'mermaid' },
  sequelize: { text: 'sequelize' },
  prisma: { text: 'prisma' },
  html: {
    extension: 'html',
    make: ({ svg, window, title, source, lang, background }) =>
      new window.Blob([htmlFile({ title, svgText: serializeSvg(svg, window), source, lang, background })], { type: 'text/html' }),
  },
};

// The files of the built-in fonts lie next to the folder of the style sheets, whatever the address of the page is.
const fontSources = (root) => {
  const view = root.defaultView;
  return {
    store: createFontStore({ indexedDB: view.indexedDB }),
    fetchFile: async (name) => {
      const sheet = root.querySelector('link[rel="stylesheet"]');
      const response = await view.fetch(new view.URL(`../fonts/${name}`, sheet?.href ?? root.baseURI).href);
      if (!response.ok) throw new Error(`The font file ${name} is not available.`);
      return response.arrayBuffer();
    },
  };
};

// Export buttons of the editor: the diagram that is on the canvas now becomes a file in the chosen format.
// A picture goes to the clipboard as an image, an SVG as text, so it pastes into both a document and a code editor.
const copyToClipboard = async (root, blob) => {
  const { navigator, ClipboardItem } = root.defaultView;
  if (blob.type === 'image/svg+xml') await navigator.clipboard.writeText(await blob.text());
  else await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
};

// A source of this size or more is checked for the text formats after a pause: the check turns the whole code into PlantUML and Mermaid, and a big diagram would wait for it after every run.
export const BIG_SOURCE = 4000;
export const SYNC_DELAY_MS = 600;

export const initExport = ({
  root = document,
  save = download(root),
  fonts = fontSources(root),
  copy = (blob) => copyToClipboard(root, blob),
  print = printFrame(root),
  storage = browserStorage(root),
  setTimer = setTimeout,
  clearTimer = clearTimeout,
} = {}) => {
  const page = root.querySelector('.app-page--editor');
  const buttons = page ? [...page.querySelectorAll('[data-export]')] : [];
  if (buttons.length === 0) return null;
  const status = page.querySelector('.canvas__status');
  // The chosen theme of the drawing is remembered; a browser without storage just forgets it.
  const themeSelect = page.querySelector('[data-export-theme]');
  const remembered = (() => {
    try {
      return storage?.getItem(THEME_KEY);
    } catch {
      return null;
    }
  })();
  if (themeSelect && THEME_IDS.includes(remembered)) themeSelect.value = remembered;
  themeSelect?.addEventListener('change', () => {
    try {
      storage?.setItem(THEME_KEY, themeSelect.value);
    } catch {
      /* the choice then lasts until the page is closed */
    }
  });
  const lang = pageLanguage(root);
  const say = (text) => {
    if (status) status.textContent = text;
    notify(root, text);
  };

  // The value of a control of the print settings, or the default when the page has none.
  const pick = (name, fallback) => page.querySelector(`[data-print="${name}"], [data-export-${name}]`)?.value || fallback;
  const sourceNow = () => readCode(page.querySelector('.code__lines'));
  // While the code has errors, the canvas keeps the last good drawing, and every format is made from the code of that drawing.
  let kept = null;
  const exportSource = () => kept ?? sourceNow();
  const tail = () => (kept === null ? '' : ` ${TEXT[lang].lastGood}`);
  const textButtons = buttons.filter((button) => FORMATS[button.dataset.export]?.text);
  const note = page.querySelector('[data-export-note]');
  // The sentence that says why a text format is not offered, or '' when it is.
  const reasonFor = (result, format) => {
    if (result.ok) return '';
    const name = NOTATIONS[result.notation]?.name[lang] ?? '';
    const sentence = TEXT[lang].refusal[result.reason];
    return typeof sentence === 'function' ? sentence(name, LANGUAGE_NAME[format]) : sentence;
  };
  // The text formats follow the code: a button that has no faithful mapping is disabled and its reason is shown.
  const syncText = () => {
    const source = exportSource();
    let shown = '';
    textButtons.forEach((button) => {
      const format = FORMATS[button.dataset.export].text;
      const reason = reasonFor(exportText(source, format, lang), format);
      button.setAttribute('aria-disabled', String(reason !== ''));
      button.title = reason;
      // The code of a data model is offered for an ERD only: for other diagrams it is just switched off, without a note.
      if (!Object.hasOwn(ORM_FORMATS, format)) shown ||= reason;
    });
    // Not an error: the file is made, only the colour is left out, so the note says it in advance.
    const dropsColor = shown === '' && textButtons.some((button) => exportText(source, FORMATS[button.dataset.export].text, lang).colorIgnored);
    if (dropsColor) shown = TEXT[lang].colorNote;
    else if (shown === '' && textButtons.some((button) => exportText(source, FORMATS[button.dataset.export].text, lang).notationLost))
      shown = TEXT[lang].typeNote;
    shown = kept === null ? shown : `${TEXT[lang].lastGood} ${shown}`.trim();
    if (note) note.textContent = shown;
    // Every button of the drawing (SVG, PNG and the rest) carries the same label before the click, not only after the file is made.
    buttons.forEach((button) => {
      if (textButtons.includes(button) && button.title !== '') return;
      if (kept === null) {
        button.removeAttribute('data-last-good');
        button.removeAttribute('title');
      } else {
        button.dataset.lastGood = 'true';
        button.title = TEXT[lang].lastGood;
      }
    });
    return shown;
  };

  const exportTextFile = async (format) => {
    const source = exportSource();
    const result = exportText(source, FORMATS[format].text, lang);
    if (!result.ok) {
      say(reasonFor(result, FORMATS[format].text));
      return false;
    }
    const name = fileName(parseDiagram(source).title, result.extension);
    save(new root.defaultView.Blob([result.text], { type: result.mime }), name);
    const notes = [result.colorIgnored ? TEXT[lang].colorDropped : '', result.notationLost ? TEXT[lang].typeDropped(LANGUAGE_NAME[FORMATS[format].text]) : ''];
    say(`${[TEXT[lang].saved(name), ...notes].filter(Boolean).join(' ')}${tail()}`);
    return true;
  };

  const exportOne = async (format) => {
    if (FORMATS[format]?.text) return exportTextFile(format);
    const svg = page.querySelector('.canvas__remote:not([hidden]) svg');
    if (!svg || !(format in FORMATS)) {
      say(TEXT[lang].none);
      return false;
    }
    const source = exportSource();
    const { title } = parseDiagram(source);
    try {
      let drawing = svg;
      let missing = false;
      try {
        drawing = await embedFont(svg, fonts);
      } catch {
        missing = true;
      }
      const theme = pick('theme', DEFAULT_THEME);
      let background = '#fff';
      if (THEME_IDS.includes(theme) && theme !== DEFAULT_THEME) {
        const themes = await import('../utils/diagram-themes.js');
        drawing = themes.themeSvg(drawing, theme);
        background = themes.paletteOf(theme).page;
      }
      const options = { sheet: pick('sheet', 'A4'), orientation: pick('orientation', 'auto'), frame: pick('frame', 'simple') };
      const blob = await FORMATS[format].make({ svg: drawing, window: root.defaultView, title, source, lang, options, background });
      if (FORMATS[format].print) {
        print(blob);
        say(`${TEXT[lang].printing}${tail()}`);
        return true;
      }
      if (FORMATS[format].copy) {
        try {
          await copy(blob);
        } catch {
          say(TEXT[lang].copyFailed);
          return false;
        }
        say(`${TEXT[lang].copied(FORMATS[format].label[lang])}${tail()}`);
        return true;
      }
      const name = fileName(title, FORMATS[format].extension);
      save(blob, name);
      say(`${missing ? `${TEXT[lang].saved(name)} ${TEXT[lang].fontMissing}` : TEXT[lang].saved(name)}${tail()}`);
      return true;
    } catch {
      say(TEXT[lang].failed);
      return false;
    }
  };
  const exportAs = async (format) => {
    const done = await exportOne(format);
    if (done) page.dispatchEvent(new root.defaultView.CustomEvent('dslkit:exported', { bubbles: true }));
    return done;
  };
  buttons.forEach((button) => button.addEventListener('click', () => exportAs(button.dataset.export)));
  let pending = null;
  const syncSoon = () => {
    if (pending !== null) clearTimer(pending);
    pending = null;
    if (sourceNow().length < BIG_SOURCE) syncText();
    else
      pending = setTimer(() => {
        pending = null;
        syncText();
      }, SYNC_DELAY_MS);
  };
  page.addEventListener('dslkit:run', syncSoon);
  page.addEventListener('dslkit:canvas-state', (event) => {
    kept = event.detail.state === 'errors' ? event.detail.source : null;
    syncSoon();
  });
  syncText();
  return { exportAs, syncText };
};
