import { createFontStore } from '../storage/fonts.js';
import { scopedKey } from '../storage/scope.js';
import { DEFAULT_FONT, DIAGRAM_FONT, FONT_LIMITS, checkFontFile, fontName, fontStack, userChoice, userFamily, userId } from '../utils/fonts.js';
import { pageLanguage, pick } from '../utils/lang.js';
import { notify } from './toast.js';

const TEXTS = {
  added: { ru: 'Шрифт добавлен.', en: 'The font is added.' },
  removed: { ru: 'Шрифт удалён.', en: 'The font is deleted.' },
  remove: { ru: 'Удалить', en: 'Delete' },
  type: { ru: 'Нужен файл woff2, woff, ttf или otf.', en: 'A woff2, woff, ttf or otf file is needed.' },
  empty: { ru: 'Файл пуст.', en: 'The file is empty.' },
  size: { ru: 'Файл больше 2 МБ.', en: 'The file is larger than 2 MB.' },
  content: { ru: 'Файл не похож на шрифт или повреждён.', en: 'The file is not a font or is damaged.' },
  count: { ru: 'Можно хранить не больше 10 шрифтов.', en: 'No more than 10 fonts can be kept.' },
  license: {
    ru: 'Отметьте, что лицензия шрифта разрешает встраивать его в экспортируемые файлы.',
    en: 'Confirm that the font license allows embedding it in exported files.',
  },
  storage: { ru: 'Хранилище шрифтов недоступно или переполнено.', en: 'The font storage is unavailable or full.' },
  fallback: {
    ru: 'Выбранный шрифт не загрузился, используется шрифт по умолчанию.',
    en: 'The chosen font did not load, the default font is used.',
  },
};

// The family of an uploaded file becomes known to the page; a damaged file is rejected by the browser here.
const registerFace = async (view, record) => {
  const face = new view.FontFace(userFamily(record.id), record.data);
  await face.load();
  view.document.fonts.add(face);
};

// The font of the diagrams starts as Inter, the font of the interface as its own default.
const defaultOf = (key) => (key === 'diagram-font' ? DIAGRAM_FONT : DEFAULT_FONT);

const readSettings = (storage) => {
  const saved = storage.get(scopedKey(storage, 'settings'), {});
  return saved !== null && typeof saved === 'object' ? saved : {};
};

export const initFonts = ({
  root = document,
  storage,
  store = createFontStore({ indexedDB: root.defaultView?.indexedDB }),
  register = (record) => registerFace(/** @type {Window} */ (root.defaultView), record),
  createId = () => crypto.randomUUID(),
}) => {
  const lang = pageLanguage(root);
  const say = (key, kind) => notify(root, pick(TEXTS[key], lang), kind);
  const panel = root.querySelector('[data-fonts]');
  const selects = /** @type {HTMLSelectElement[]} */ ([...root.querySelectorAll('select[data-font-choice]')]);

  // Without a choice, or when the choice cannot be loaded, the variable is removed and the style sheet decides.
  const applyInterface = (choice) => {
    const style = root.documentElement.style;
    const stack = fontStack(choice);
    if (stack) style.setProperty('--font-sans', stack);
    else style.removeProperty('--font-sans');
  };

  const registered = new Set();
  const use = async (choice) => {
    const id = userId(choice);
    if (!id || registered.has(id)) return true;
    try {
      const record = await store.get(id);
      if (!record) return false;
      await register(record);
      registered.add(id);
      return true;
    } catch {
      return false;
    }
  };

  // The fonts that are chosen now are loaded on every page: the editor draws with them, the interface shows them.
  const restore = async () => {
    const settings = readSettings(storage);
    const ui = settings['ui-font'] ?? DEFAULT_FONT;
    applyInterface(ui);
    const results = await Promise.all([ui, settings['diagram-font'] ?? DIAGRAM_FONT].map(use));
    if (!results[0]) applyInterface(DEFAULT_FONT);
    if (results.includes(false)) say('fallback', 'error');
  };

  const list = panel?.querySelector('[data-font-list]');

  const render = async () => {
    const fonts = await store.list();
    const settings = readSettings(storage);
    selects.forEach((select) => {
      select.querySelectorAll('option[data-user-font]').forEach((option) => option.remove());
      fonts.forEach((font) => {
        const option = root.createElement('option');
        option.value = userChoice(font.id);
        option.textContent = font.name;
        option.dataset.userFont = '';
        select.append(option);
      });
      const wanted = settings[select.id] ?? defaultOf(select.id);
      select.value = [...select.options].some((option) => option.value === wanted) ? wanted : defaultOf(select.id);
    });
    list?.replaceChildren(
      ...fonts.map((font) => {
        const item = root.createElement('li');
        const name = root.createElement('span');
        name.textContent = font.name;
        const button = root.createElement('button');
        button.type = 'button';
        button.className = 'button button--ghost';
        button.dataset.fontRemove = font.id;
        button.textContent = pick(TEXTS.remove, lang);
        button.setAttribute('aria-label', `${pick(TEXTS.remove, lang)}: ${font.name}`);
        item.append(name, button);
        return item;
      }),
    );
  };

  const confirmation = /** @type {HTMLInputElement | null} */ (panel?.querySelector('[data-font-license]') ?? null);
  const add = async (file) => {
    if (confirmation && !confirmation.checked) return say('license', 'error');
    const bytes = await file.arrayBuffer();
    const checked = checkFontFile({ name: file.name, bytes });
    if (!checked.ok) return say(checked.reason, 'error');
    try {
      if ((await store.list()).length >= FONT_LIMITS.maxFonts) return say('count', 'error');
      const record = { id: createId(), name: fontName(file.name), format: checked.format, data: bytes };
      try {
        await register(record);
      } catch {
        return say('content', 'error');
      }
      await store.add(record);
      registered.add(record.id);
      await render();
      return say('added', 'success');
    } catch {
      return say('storage', 'error');
    }
  };

  // A deleted font cannot stay chosen.
  const remove = async (id) => {
    try {
      await store.remove(id);
      const settings = readSettings(storage);
      ['ui-font', 'diagram-font'].forEach((key) => {
        if (settings[key] === userChoice(id)) settings[key] = defaultOf(key);
      });
      storage.set(scopedKey(storage, 'settings'), settings);
      applyInterface(settings['ui-font']);
      await render();
      say('removed', 'success');
    } catch {
      say('storage', 'error');
    }
  };

  panel?.addEventListener('change', async (event) => {
    const input = /** @type {HTMLInputElement} */ (event.target);
    if (input.matches('[data-font-file]')) {
      const file = input.files?.[0];
      input.value = '';
      if (file) await add(file);
    }
  });
  panel?.addEventListener('click', (event) => {
    const button = /** @type {Element} */ (event.target).closest('[data-font-remove]');
    if (button) remove(String(/** @type {HTMLElement} */ (button).dataset.fontRemove));
  });
  selects.forEach((select) =>
    select.addEventListener('change', async () => {
      const ok = await use(select.value);
      if (select.id === 'ui-font') applyInterface(ok ? select.value : DEFAULT_FONT);
      if (!ok) say('fallback', 'error');
    }),
  );

  const ready = restore().then(() => (panel ? render().catch(() => say('storage', 'error')) : undefined));
  // On a page without the list of fonts and without a chosen font there is nothing to report as started.
  const settings = readSettings(storage);
  const chosen = ['ui-font', 'diagram-font'].some((key) => (settings[key] ?? defaultOf(key)) !== defaultOf(key));
  return panel || chosen ? { ready, add, remove } : null;
};
