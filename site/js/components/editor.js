// @ts-nocheck -- type-check debt: remove this line when the file passes npm run typecheck
import { scopedKey } from '../storage/scope.js';
import { NOTATIONS, TEMPLATE_LANGS, templateFor } from '../notations/index.js';
import { ui } from '../notations/messages.js';
import { readCode, showCode } from './code-lines.js';
import { initSourceAutosave } from './source-autosave.js';
import { pageLanguage, pick } from '../utils/lang.js';

const TEXTS = {
  closeFile: { ru: 'Закрыть файл', en: 'Close the file' },
  templateLang: { ru: 'Язык шаблона', en: 'Template language' },
  templateRu: { ru: 'Шаблон: русский', en: 'Template: Russian' },
  templateEn: { ru: 'Шаблон: English', en: 'Template: English' },
  closeAsk: {
    ru: 'Закрыть файл {name}? Несохранённые изменения будут потеряны, если не сохранить.',
    en: 'Close the file {name}? Unsaved changes are lost unless you save.',
  },
};

const VIEWS = ['code', 'canvas', 'both'];
const KEY_STEPS = { ArrowRight: 1, ArrowLeft: -1 };

const isPlainObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

// Settings live under one storage key, a damaged value is treated as "no settings".
const createSettings = (storage) => {
  const read = () => {
    const saved = storage.get(scopedKey(storage, 'settings'), {});
    return isPlainObject(saved) ? saved : {};
  };
  return { read, save: (key, value) => storage.set(scopedKey(storage, 'settings'), { ...read(), [key]: value }) };
};

const announceRun = (page, root) => page.dispatchEvent(new root.defaultView.CustomEvent('dslkit:run', { bubbles: true }));

// File tabs: selection, arrow-key navigation and the remembered tab.
const initTabs = ({ page, root, storage, tabs }) => {
  const panels = tabs.map((tab) => root.getElementById(tab.getAttribute('aria-controls')));
  const closeButton = page.querySelector('.editor-tabs__close');
  const tabName = (index) => tabs[index].querySelector('span').textContent.trim();
  const current = () => tabs.findIndex((tab) => tab.getAttribute('aria-selected') === 'true');

  const select = (index, { focus = false } = {}) => {
    tabs.forEach((tab, position) => {
      const active = position === index;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      tab.classList.toggle('editor-tabs__tab--active', active);
      panels[position].hidden = !active;
    });
    if (focus) tabs[index].focus();
    closeButton?.setAttribute('aria-label', `${pick(TEXTS.closeFile, pageLanguage(root))} ${tabName(index)}`);
    storage.set('editor-tab', index);
  };

  const list = page.querySelector('.editor-tabs__list');
  list.addEventListener('click', (event) => {
    const tab = event.target.closest('[role="tab"]');
    if (tab) select(tabs.indexOf(tab));
  });
  list.addEventListener('keydown', (event) => {
    const visible = tabs.filter((tab) => !tab.hidden);
    const position = visible.indexOf(event.target.closest('[role="tab"]'));
    if (position < 0) return;
    let next;
    if (event.key in KEY_STEPS) next = (position + KEY_STEPS[event.key] + visible.length) % visible.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = visible.length - 1;
    else return;
    event.preventDefault();
    select(tabs.indexOf(visible[next]), { focus: true });
  });

  const savedTab = storage.get('editor-tab', null);
  select(Number.isInteger(savedTab) && tabs[savedTab] ? savedTab : Math.max(0, current()));
  return { select, current, tabName, panels, closeButton };
};

// The dialog that asks what to do with unsaved changes when a tab is closed.
const initCloseDialog = ({ page, root, tabs, tabsApi }) => {
  const dialog = root.querySelector('#close-tab-modal');
  const dialogText = dialog?.querySelector('.modal__text');
  const { select, current, tabName, panels, closeButton } = tabsApi;

  const markSaved = () => {
    page.querySelectorAll('.editor-tabs__dot, .editor-topbar__dot').forEach((dot) => (dot.hidden = true));
    page.querySelectorAll('.visually-hidden').forEach((note) => {
      if (['не сохранено', 'unsaved'].includes(note.textContent.trim())) note.hidden = true;
    });
  };

  // Closing the last open file leaves the editor: the project list is shown.
  const announce = (name) => page.dispatchEvent(new root.defaultView.CustomEvent(name, { bubbles: true, cancelable: true }));
  const discard = () => {
    const index = current();
    tabs[index].hidden = true;
    panels[index].hidden = true;
    const next = tabs.findIndex((tab) => !tab.hidden);
    if (next >= 0) select(next);
    else announce('dslkit:close');
  };

  // The file has unsaved changes when a dot or a note of the tab is shown; a file without them closes at once.
  const unsaved = () =>
    [...page.querySelectorAll('.editor-tabs__dot, .editor-topbar__dot')].some((dot) => !dot.hidden) ||
    [...page.querySelectorAll('.visually-hidden')].some((note) => !note.hidden && ['не сохранено', 'unsaved'].includes(note.textContent.trim()));

  closeButton?.addEventListener('click', () => {
    if (!unsaved()) {
      discard();
      return;
    }
    if (!dialog) return;
    dialog.returnValue = '';
    if (dialogText) {
      const name = tabName(current());
      dialogText.textContent = pick(TEXTS.closeAsk, pageLanguage(root), { name });
    }
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  });
  // A press on the backdrop is the same as Cancel: the file stays open and nothing is lost.
  dialog?.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close('');
  });
  dialog?.addEventListener('close', () => {
    if (dialog.returnValue === 'save') {
      // A save that is refused (limit, full storage, conflict) cancels the event: the file stays open with the reason.
      if (announce('dslkit:save')) {
        markSaved();
        discard();
      }
    } else if (dialog.returnValue === 'discard') discard();
    dialog.returnValue = '';
  });
  return { markSaved };
};

const initAutosave = ({ page, settings }) => {
  const autosave = page.querySelector('.editor-toolbar__switch');
  if (!autosave) return;
  const status = page.querySelector('.editor-status__cursor');
  const apply = (on) => {
    autosave.setAttribute('aria-checked', String(on));
    if (status)
      status.textContent = status.textContent.replace(/(Автосохранение|Autosave): (?:вкл|выкл|on|off)/, (_, label) =>
        label === 'Autosave' ? `Autosave: ${on ? 'on' : 'off'}` : `Автосохранение: ${on ? 'вкл' : 'выкл'}`,
      );
  };
  const saved = settings.read().autosave;
  apply(typeof saved === 'boolean' ? saved : autosave.getAttribute('aria-checked') === 'true');
  autosave.addEventListener('click', () => {
    const on = autosave.getAttribute('aria-checked') !== 'true';
    apply(on);
    settings.save('autosave', on);
  });
};

// Settings of the settings page that the editor uses: code font size, line numbers, canvas grid and autocomplete.
const CODE_SIZES = ['12', '13', '14', '16', '18'];
const GRIDS = ['dots', 'lines', 'none'];
const applySettings = ({ page, settings }) => {
  const saved = settings.read();
  if (CODE_SIZES.includes(saved['code-font-size'])) page.style.setProperty('--code-size', `${saved['code-font-size']}px`);
  if (saved['line-numbers'] === false) page.dataset.lineNumbers = 'off';
  if (GRIDS.includes(saved['canvas-grid'])) page.dataset.grid = saved['canvas-grid'];
  if (saved.autocomplete === 'off') page.dataset.autocomplete = 'off';
};

const initViews = ({ page, storage }) => {
  const main = page.querySelector('.editor-main');
  const viewButtons = [...page.querySelectorAll('[data-view]')];
  const win = page.ownerDocument.defaultView;
  const wide = win?.matchMedia?.('(min-width: 1100px)');
  const split = win?.matchMedia?.('(min-width: 576px), (orientation: landscape) and (max-height: 500px)');
  const storageKey = () => (wide?.matches ? 'editor-view-wide' : 'editor-view');
  // A hidden pane (display none) loses its scroll, so the scroll of the code and of the drawing is kept while the other view is shown.
  const scrollers = ['.editor-panel', '.code textarea', '.canvas__remote'].map((selector) => page.querySelector(selector)).filter(Boolean);
  const memory = new Map();
  const apply = (view) => {
    if (main && main.dataset.view !== view) {
      scrollers.forEach((node) => {
        if (node.clientHeight > 0 || node.clientWidth > 0) memory.set(node, [node.scrollTop, node.scrollLeft]);
      });
    }
    if (main) main.dataset.view = view;
    // The commands of the header menu follow the view: zoom and layout belong to the canvas, formatting to the code.
    page.dataset.view = view;
    viewButtons.forEach((button) => {
      const on = button.dataset.view === view;
      if (button.getAttribute('role') === 'radio') {
        button.setAttribute('aria-checked', String(on));
        button.tabIndex = on ? 0 : -1;
      } else button.setAttribute('aria-pressed', String(on));
    });
    scrollers.forEach((node) => {
      const [top, left] = memory.get(node) ?? [0, 0];
      node.scrollTop = top;
      node.scrollLeft = left;
    });
  };
  const showView = (view) => {
    apply(view);
    storage.set(storageKey(), view);
  };
  const restore = () => {
    const saved = storage.get(storageKey(), null);
    const available = VIEWS.includes(saved) && (saved !== 'both' || split?.matches);
    apply(available ? saved : wide?.matches ? 'both' : 'canvas');
  };
  viewButtons.forEach((button) => button.addEventListener('click', () => showView(button.dataset.view)));
  page.querySelector('[role="radiogroup"]')?.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const radios = [...event.currentTarget.querySelectorAll('[role="radio"]')];
    const next = radios[(radios.indexOf(event.target.closest('[role="radio"]')) + step + radios.length) % radios.length];
    next.focus();
    showView(next.dataset.view);
  });
  // A link of the problems panel or a failed run needs the code on the screen: the view changes for the moment, the saved choice stays.
  page.addEventListener('dslkit:show-code', () => {
    if (main?.dataset.view === 'canvas') apply('code');
  });
  wide?.addEventListener('change', restore);
  split?.addEventListener('change', restore);
  restore();
  return { showView, view: () => main?.dataset.view };
};

// The Run button and Ctrl+Enter ask the runner to draw, unless the code has errors: then focus goes to the first problem.
const initRun = ({ page, root }) => {
  const runButtons = [...page.querySelectorAll('.button--run')];
  const run = (event) => {
    event.preventDefault();
    if (runButtons.some((button) => button.getAttribute('aria-disabled') === 'true')) {
      page.dispatchEvent(new page.ownerDocument.defaultView.CustomEvent('dslkit:show-code'));
      page.querySelector('.problems__location')?.focus();
      return false;
    }
    announceRun(page, root);
    return true;
  };
  page.addEventListener('click', (event) => {
    if (event.target.closest('.button--run')) run(event);
  });
  page.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') run(event);
  });
};

// Templates: the buttons and the notation list replace the code with a starter example and ask the runner to draw it.
const initTemplates = ({ page, root, storage }) => {
  const lang = pageLanguage(root);
  const codeLines = page.querySelector('.code__lines');
  // The template comes in two languages: the language of the page is the first choice, the select next to the list changes it.
  const asked = new root.defaultView.URLSearchParams(root.defaultView.location.search).get('tl');
  let templateLang = TEMPLATE_LANGS.includes(asked) ? asked : lang;
  let loaded = null;
  // The template that is open is lit in the list (a bar on the left, aria-current) and remembered for the next visit.
  const mark = (key) =>
    page.querySelectorAll('.templates__item').forEach((button) => {
      const current = button.dataset.template === key;
      button.classList.toggle('templates__item--current', current);
      if (current) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    });
  // Every starter has a file name of its own, taken from the notation key.
  const fileOf = (key) => {
    page.querySelectorAll('.editor-topbar__title, .editor-tabs__tab--active span').forEach((node) => (node.textContent = `${key}.dsl`));
    // The button that closes the tab is named after the file it closes, so it follows the name.
    const close = page.querySelector('.editor-tabs__close');
    const text = `${pick(TEXTS.closeFile, lang)} ${key}.dsl`;
    close?.setAttribute('aria-label', text);
    if (close) close.dataset.tip = text;
  };
  // The address and the list of notations show the starter that is open, so a reload or a shared link brings the same one.
  const showOpen = (key) => {
    const picker = page.querySelector('[data-notation-select]');
    if (picker) picker.value = key;
    const { location, history } = root.defaultView;
    const url = new URL(location.href);
    if (['p', 'tpl', 'my'].some((name) => url.searchParams.has(name))) return;
    url.searchParams.set('template', key);
    if (url.hash.startsWith('#s=')) url.hash = '';
    history.replaceState(null, '', url);
  };
  const loadTemplate = (key) => {
    const source = templateFor(key, templateLang);
    if (!codeLines || source === undefined) return false;
    showCode(root, codeLines, source);
    loaded = { key, source };
    mark(key);
    fileOf(key);
    showOpen(key);
    storage.set('editor-template', key);
    // A diagram of the user keeps the name of its file; a starter is named by its notation.
    if (!new root.defaultView.URLSearchParams(root.defaultView.location.search).has('p')) {
      root.title = `${root.title.split(' ')[0]} ${NOTATIONS[key].name[lang]} – DSLKit`;
    }
    page.dispatchEvent(new root.defaultView.CustomEvent('dslkit:open', { bubbles: true }));
    announceRun(page, root);
    return true;
  };
  // The Templates tab lists every notation of the editor, the three most used ones first, with a field that filters the list.
  const list = page.querySelector('.templates');
  if (list) {
    const keys = ['idef0', 'dfd', 'erd', ...Object.keys(NOTATIONS).filter((key) => !['idef0', 'dfd', 'erd'].includes(key))];
    list.replaceChildren(
      ...keys.map((key) => {
        const item = root.createElement('li');
        const button = root.createElement('button');
        button.type = 'button';
        button.className = 'templates__item';
        button.dataset.template = key;
        const name = root.createElement('span');
        name.textContent = NOTATIONS[key].name[lang];
        const short = root.createElement('span');
        short.className = 'badge';
        short.textContent = NOTATIONS[key].short;
        button.append(name, short);
        item.append(button);
        return item;
      }),
    );
    const search = root.createElement('input');
    search.type = 'search';
    search.className = 'templates__search settings-row__select';
    search.placeholder = ui('template', {}, lang);
    search.setAttribute('aria-label', ui('template', {}, lang));
    search.addEventListener('input', () => {
      const query = search.value.trim().toLowerCase();
      list.querySelectorAll('li').forEach((item) => {
        item.hidden = query !== '' && !item.textContent.toLowerCase().includes(query);
      });
    });
    list.before(search);
    const saved = storage.get('editor-template', null);
    if (typeof saved === 'string') mark(saved);
  }
  page.querySelectorAll('[data-template]').forEach((button) => button.addEventListener('click', () => loadTemplate(button.dataset.template)));
  const picker = page.querySelector('[data-notation-select]');
  if (picker) {
    const choice = root.createElement('select');
    choice.className = 'settings-row__select templates__select templates__lang';
    choice.dataset.templateLang = '';
    choice.setAttribute('aria-label', pick(TEXTS.templateLang, lang));
    [
      ['ru', TEXTS.templateRu],
      ['en', TEXTS.templateEn],
    ].forEach(([value, text]) => {
      const option = root.createElement('option');
      option.value = value;
      option.textContent = pick(text, lang);
      choice.append(option);
    });
    choice.value = templateLang;
    choice.addEventListener('change', () => {
      templateLang = choice.value;
      // The template that was loaded and not edited since is shown again in the new language; the text of the user is never replaced.
      if (loaded && readCode(codeLines) === loaded.source) loadTemplate(loaded.key);
    });
    picker.before(choice);
    picker.setAttribute('aria-label', ui('template', {}, lang));
    picker.replaceChildren(
      ...Object.entries(NOTATIONS).map(([key, notation]) => {
        const option = root.createElement('option');
        option.value = key;
        option.textContent = notation.name[lang];
        return option;
      }),
    );
    picker.addEventListener('change', () => loadTemplate(picker.value));
  }
  return loadTemplate;
};

export const initEditor = ({ root = document, storage, ...timing } = {}) => {
  const page = root.querySelector('.app-page--editor');
  const tabs = page ? [...page.querySelectorAll('.editor-tabs__list [role="tab"]')] : [];
  if (tabs.length === 0) return null;

  const settings = createSettings(storage);
  const tabsApi = initTabs({ page, root, storage, tabs });
  const { markSaved } = initCloseDialog({ page, root, tabs, tabsApi });
  initAutosave({ page, settings });
  applySettings({ page, settings });
  initRun({ page, root });
  const sourceAutosave = initSourceAutosave({ page, root, storage, onSaved: markSaved, ...timing });
  const loadTemplate = initTemplates({ page, root, storage });
  const { showView, view } = initViews({ page, storage });

  return { select: tabsApi.select, showView, loadTemplate, view, sourceAutosave };
};
