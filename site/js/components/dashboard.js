// @ts-nocheck -- type-check debt: remove this line when the file passes npm run typecheck
import { createDialogs } from './dialog.js';
import { NOTATIONS, NOTATION_KEYS, TEMPLATE_LANGS, parseDiagram, templateFor } from '../notations/index.js';
import { currentUser } from '../storage/accounts.js';
import { openServer } from './server-session.js';
import { scopedKey } from '../storage/scope.js';
import { can } from '../auth/permissions.js';
import { notify } from './toast.js';
import { TITLE_MAX, TRASH_DAYS, createProjectStore, createTemplateStore, showQuota, titleOf } from '../storage/projects.js';
import { formatDateTime, pageLanguage, pluralForm } from '../utils/lang.js';
import { parseHeader, sourceLines } from '../notations/common.js';
import { fillPreview } from './project-preview.js';

const FILTERS = ['all', ...NOTATION_KEYS];
const SORTS = ['newest', 'oldest', 'name'];
const SECTIONS = ['mine', 'templates', 'shared', 'trash'];

const LABELS = {
  ru: {
    found: (count) => `Найдено проектов: ${count}`,
    none: 'Проектов не найдено',
    changed: (time) => `Изменён ${time}`,
    sample: 'Общий пример',
    published: 'опубликован',
    board: 'Доска',
    saveTemplate: 'Сохранить как шаблон',
    edit: 'Изменить шаблон',
    removeTemplate: 'Удалить шаблон',
    askNewTemplate: 'Название нового шаблона',
    askRemoveTemplate: (title) => `Удалить шаблон «${title}»? Это нельзя отменить.`,
    foundTemplates: (count) => `Найдено шаблонов: ${count}`,
    noneTemplates: 'Шаблонов не найдено. Сохраните проект как шаблон или создайте новый.',
    trashed: (time, left) => `Удалён ${time}, будет стёрт через ${left} дн.`,
    rename: 'Переименовать',
    nameHint: (max) => `Не больше ${max} символов.`,
    remove: 'В корзину',
    restore: 'Восстановить',
    purge: 'Удалить навсегда',
    copy: 'Сохранить копию в «Мои проекты»',
    copyTemplate: 'Добавить в «Мои шаблоны»',
    storage: 'Не сохранено: хранилище браузера переполнено или отключено. Освободите место (удалите ненужные проекты) и повторите.',
    limit: 'Лимит беты: 20 новых диаграмм в день. Попробуйте завтра или сохраните пример как шаблон.',
    full: 'Не сохранено: в хранилище уже 200 проектов (корзина тоже считается). Удалите ненужные или очистите корзину.',
    like: 'Нравится',
    liked: 'В избранном',
    emptyTrash: 'Очистить корзину',
    askEmpty: (count) => `Удалить навсегда все проекты в корзине (${count})? Это нельзя отменить.`,
    askName: 'Новое название проекта',
    nameEmpty: 'Название не может быть пустым, прежнее оставлено.',
    done: {
      rename: 'Название изменено.',
      template: 'Проект сохранён как шаблон.',
      'remove-template': 'Шаблон удалён.',
      remove: 'Проект перемещён в корзину.',
      restore: 'Проект восстановлен.',
      purge: 'Проект удалён навсегда.',
      copy: 'Копия сохранена в «Мои проекты».',
      'copy-template': 'Пример добавлен в «Мои шаблоны».',
      like: 'Добавлено в избранное.',
      unlike: 'Убрано из избранного.',
      emptied: 'Корзина очищена.',
    },
    askTrash: (title) => `Переместить проект «${title}» в корзину?`,
    askPurge: (title) => `Удалить проект «${title}» навсегда? Это нельзя отменить.`,
    actions: (title) => `Действия с проектом ${title}`,
    titles: { mine: 'Мои проекты', templates: 'Мои шаблоны', shared: 'Общие примеры', trash: 'Корзина' },
    leads: {
      mine: 'Проекты — ваши сохранённые диаграммы: их можно менять, переименовывать и удалять.',
      templates: 'Мои шаблоны — ваши заготовки: начинайте новые диаграммы с них. Готовые шаблоны DSLKit лежат на странице «Шаблоны».',
      shared: 'Общие примеры — готовые диаграммы только для просмотра. «Сохранить копию» создаёт ваш проект, сам пример не меняется.',
      trash: 'Удалённые проекты хранятся 30 дней, потом стираются.',
    },
    templateLang: 'Язык шаблонов',
    templateOption: { ru: 'Шаблон: русский', en: 'Шаблон: English' },
  },
  en: {
    found: (count) => `Projects found: ${count}`,
    none: 'No projects found',
    changed: (time) => `Changed ${time}`,
    sample: 'Shared example',
    published: 'published',
    board: 'Board',
    saveTemplate: 'Save as a template',
    edit: 'Edit the template',
    removeTemplate: 'Delete the template',
    askNewTemplate: 'Name of the new template',
    askRemoveTemplate: (title) => `Delete the template "${title}"? This cannot be undone.`,
    foundTemplates: (count) => `Templates found: ${count}`,
    noneTemplates: 'No templates found. Save a project as a template or create a new one.',
    trashed: (time, left) => `Deleted ${time}, erased in ${left} ${left === 1 ? 'day' : 'days'}`,
    rename: 'Rename',
    nameHint: (max) => `Up to ${max} characters.`,
    remove: 'Move to trash',
    restore: 'Restore',
    purge: 'Delete forever',
    copy: 'Save a copy to "My projects"',
    copyTemplate: 'Add to "My templates"',
    storage: 'Not saved: the browser storage is full or off. Free some space (delete projects you do not need) and try again.',
    limit: 'Beta limit: 20 new diagrams a day. Try tomorrow, or save the example as a template.',
    full: 'Not saved: the store already holds 200 projects (the trash counts too). Delete projects you do not need or empty the trash.',
    like: 'Like',
    liked: 'Liked',
    emptyTrash: 'Empty the trash',
    askEmpty: (count) => `Delete all ${count} ${pluralForm(count, ['project', 'projects'], 'en')} in the trash forever? This cannot be undone.`,
    askName: 'New project name',
    nameEmpty: 'The name cannot be empty, the old one is kept.',
    done: {
      rename: 'The name is changed.',
      template: 'The project is saved as a template.',
      'remove-template': 'The template is deleted.',
      remove: 'The project is moved to the trash.',
      restore: 'The project is restored.',
      purge: 'The project is deleted forever.',
      copy: 'A copy is saved to "My projects".',
      'copy-template': 'The example is added to "My templates".',
      like: 'Added to favourites.',
      unlike: 'Removed from favourites.',
      emptied: 'The trash is emptied.',
    },
    askTrash: (title) => `Move the project "${title}" to the trash?`,
    askPurge: (title) => `Delete the project "${title}" forever? This cannot be undone.`,
    actions: (title) => `Actions for the project ${title}`,
    titles: { mine: 'My projects', templates: 'My templates', shared: 'Shared examples', trash: 'Trash' },
    leads: {
      mine: 'Projects are your own saved diagrams: you can edit, rename and delete them.',
      templates: 'My templates are your own starting points: begin new diagrams from them. The ready DSLKit templates are on the "Templates" page.',
      shared: 'Shared examples are ready diagrams to look at. "Save a copy" creates your own project, the example itself never changes.',
      trash: 'Deleted projects stay here for 30 days and are then erased.',
    },
    templateLang: 'Template language',
    templateOption: { ru: 'Template: Russian', en: 'Template: English' },
  },
};

const normalize = (saved) => ({
  filter: FILTERS.includes(saved?.filter) ? saved.filter : 'all',
  query: typeof saved?.query === 'string' ? saved.query : '',
  sort: SORTS.includes(saved?.sort) ? saved.sort : 'newest',
});

// The title written in the header of the code is the name the editor saves, so a rename writes it there too. Code without a header stays as it is.
const retitle = (source, title) => {
  const first = sourceLines(source)[0];
  if (!first || !parseHeader(first.text)) return source;
  const lines = source.split('\n');
  const start = /^\s*diagram\s+[\w-]+(?:\s+[\w-]+)?/.exec(lines[first.n - 1])[0];
  const escaped = title.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  lines[first.n - 1] = `${start} "${escaped}"`;
  return lines.join('\n');
};

// A dialog answers with a promise; a replaced (test) dialog may answer at once, and then nothing waits.
const then = (value, next) => (typeof value?.then === 'function' ? value.then(next) : next(value));

export const initDashboard = ({ root = document, storage, now = () => Date.now(), navigate, dialogs = createDialogs(root) } = {}) => {
  const list = root.querySelector('#project-list');
  if (!list) return null;

  const view = root.defaultView;
  const lang = pageLanguage(root);
  const labels = LABELS[lang];
  const user = currentUser(storage);
  const owner = user?.id ?? null;
  const store = createProjectStore({ storage, now, owner, unlimited: can(user, 'diagram.unlimited') });
  const templates = createTemplateStore({ storage, now, owner });
  const go = navigate ?? ((url) => view.location.assign(url));
  const server = openServer({ root, storage, user, store, now });
  store.purgeExpired();
  const chips = [...root.querySelectorAll('.filter__chip[data-filter]')];
  const others = root.querySelector('#notation-filter');
  const search = root.querySelector('.app-topbar__search-input');
  const sortSelect = root.querySelector('#project-sort');
  const count = root.querySelector('#project-count');
  const heading = root.querySelector('.dashboard__title');
  const lead = root.querySelector('#section-lead');
  const empty = root.querySelector('#projects-empty');
  const newTemplate = root.querySelector('[data-new-template]');
  const likesKey = `likes-${owner ?? 'guest'}`;
  const likes = () => {
    const saved = storage.get(likesKey, []);
    return Array.isArray(saved) ? saved : [];
  };
  const navigation = [...root.querySelectorAll('[data-section]')];
  const quotaText = root.querySelector('.app-nav__quota-text');
  const quotaBar = root.querySelector('.app-nav__progress');
  const title = (item) => item.querySelector('.project-card__link').textContent.trim();
  const el = (tag, className, text) => {
    const node = root.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const button = (act, text) => {
    const node = el('button', 'button button--ghost', text);
    node.type = 'button';
    node.dataset.act = act;
    return node;
  };
  const emptyTrash = el('button', 'button button--ghost', labels.emptyTrash);
  emptyTrash.type = 'button';
  emptyTrash.hidden = true;
  newTemplate?.after(emptyTrash);
  const time = (ms) => formatDateTime(ms, lang);
  const sources = new WeakMap();

  // A card of a saved project, built like the sample cards of the page. A project in the trash cannot be opened.
  const card = (project, kind = 'project') => {
    const trashed = kind === 'trash';
    const item = el('li', 'project-list__item');
    if (kind === 'template') item.dataset.template = project.id;
    else item.dataset.project = project.id;
    if (trashed) item.dataset.trashed = 'yes';
    item.dataset.notation = FILTERS.includes(project.notation) ? project.notation : 'other';
    const article = el('article', 'project-card');
    const headingBox = el('h2', 'project-card__title');
    const link = el('a', 'project-card__link', titleOf(project, lang));
    if (trashed) link.setAttribute('aria-disabled', 'true');
    else if (project.kind === 'board') link.href = `board.html?p=${encodeURIComponent(project.id)}`;
    else link.href = `editor.html?${kind === 'template' ? 'my' : 'p'}=${encodeURIComponent(project.id)}`;
    if (project.kind === 'board') item.dataset.kind = 'board';
    headingBox.append(link);
    const tag = el('p', 'project-card__notation');
    tag.append(
      el('span', 'project-card__tag', project.kind === 'board' ? labels.board : (NOTATIONS[project.notation]?.short ?? project.notation.toUpperCase())),
    );
    if (project.published) tag.append(' ', el('span', 'badge', labels.published));
    const stamp = trashed
      ? labels.trashed(time(project.trashedAt), Math.min(TRASH_DAYS, Math.max(0, Math.ceil(TRASH_DAYS - (now() - project.trashedAt) / 86400000))))
      : labels.changed(time(project.updated));
    article.append(el('div', 'project-card__preview'), headingBox, tag, el('p', 'project-card__updated', stamp));
    sources.set(item, project.source);
    item.append(article);
    return item;
  };

  // Every card gets a menu: a saved project can be renamed and moved to the trash, a project in the trash restored or deleted for good,
  // a shared example copied to the saved projects.
  const addMenu = (item) => {
    const article = item.querySelector('.project-card');
    let menu = article.querySelector('.project-card__menu');
    if (!menu) {
      menu = el('button', 'project-card__menu');
      menu.type = 'button';
      menu.textContent = '⋯';
      article.append(menu);
    }
    menu.setAttribute('aria-label', labels.actions(title(item)));
    menu.setAttribute('aria-expanded', 'false');
    const actions = el('div', 'project-card__actions');
    actions.hidden = true;
    if (item.dataset.trashed) actions.append(button('restore', labels.restore), button('purge', labels.purge));
    else if (item.dataset.kind === 'board') actions.append(button('rename', labels.rename), button('remove', labels.remove));
    else if (item.dataset.project) actions.append(button('rename', labels.rename), button('template', labels.saveTemplate), button('remove', labels.remove));
    else if (item.dataset.template)
      actions.append(button('rename', labels.rename), button('edit', labels.edit), button('remove-template', labels.removeTemplate));
    else actions.append(button('like', labels.like), button('copy', labels.copy), button('copy-template', labels.copyTemplate));
    article.append(actions);
  };

  // One shared example for every notation of the editor, the page asks for them with the attribute data-examples.
  // The language of the examples: the language of the page first, the select above the list changes it.
  let exampleLang = lang;
  let exampleChoice = null;
  const fillExamples = () =>
    list.querySelectorAll('.project-list__item:not([data-project]):not([data-template])').forEach((item) => {
      const link = item.querySelector('.project-card__link');
      const key = item.dataset.notation;
      link.textContent = parseDiagram(templateFor(key, exampleLang)).title;
      link.href = `editor.html?template=${encodeURIComponent(key)}&tl=${encodeURIComponent(exampleLang)}`;
      delete item.dataset.previewed;
      item.querySelector('.project-card__menu').setAttribute('aria-label', labels.actions(link.textContent));
    });
  const examples = () => {
    if (list.dataset.examples === undefined) return;
    NOTATION_KEYS.forEach((key) => {
      const item = el('li', 'project-list__item');
      item.dataset.notation = key;
      const article = el('article', 'project-card');
      const headingBox = el('h2', 'project-card__title');
      const link = el('a', 'project-card__link', parseDiagram(templateFor(key, exampleLang)).title);
      link.href = `editor.html?template=${encodeURIComponent(key)}&tl=${encodeURIComponent(exampleLang)}`;
      headingBox.append(link);
      const tag = el('p', 'project-card__notation');
      tag.append(el('span', 'project-card__tag', NOTATIONS[key].short));
      article.append(el('div', 'project-card__preview'), headingBox, tag, el('p', 'project-card__updated'));
      item.append(article);
      list.append(item);
    });
    exampleChoice = el('select', 'filter__select templates__lang');
    exampleChoice.setAttribute('aria-label', labels.templateLang);
    TEMPLATE_LANGS.forEach((code) => {
      const option = el('option', '', labels.templateOption[code]);
      option.value = code;
      exampleChoice.append(option);
    });
    exampleChoice.value = exampleLang;
    exampleChoice.addEventListener('change', () => {
      exampleLang = exampleChoice.value;
      fillExamples();
      render();
    });
    list.before(exampleChoice);
  };
  examples();

  let original = [];
  const collect = () => {
    original = [...list.querySelectorAll('.project-list__item')];
    original
      .filter((item) => !item.querySelector('.project-card__actions'))
      .forEach((item) => {
        const stamp = item.querySelector('.project-card__updated');
        if (stamp && !item.dataset.project) stamp.textContent = labels.sample;
        addMenu(item);
      });
  };
  const rebuild = () => {
    list.querySelectorAll('[data-project], [data-template]').forEach((item) => item.remove());
    store
      .listTrash()
      .reverse()
      .forEach((project) => list.prepend(card(project, 'trash')));
    templates
      .list()
      .reverse()
      .forEach((template) => list.prepend(card(template, 'template')));
    store
      .list()
      .reverse()
      .forEach((project) => list.prepend(card(project)));
    collect();
  };
  rebuild();

  // The notations without a chip are chosen from a list.
  const chipKeys = new Set(chips.map((chip) => chip.dataset.filter));
  if (others) {
    NOTATION_KEYS.filter((key) => !chipKeys.has(key)).forEach((key) => {
      const option = el('option', '', NOTATIONS[key].name[lang]);
      option.value = key;
      others.append(option);
    });
    others.addEventListener('change', () => update({ filter: others.value === '' ? 'all' : others.value }));
  }

  const fromAddress = new view.URLSearchParams(view.location.search).get('q');
  let state = normalize(storage.get(scopedKey(storage, 'dashboard')));
  if (fromAddress !== null) state.query = fromAddress;
  // A link from another page such as dashboard.html#shared or #trash opens straight into that section.
  const fromHash = view.location.hash.slice(1);
  let section = SECTIONS.includes(fromHash) ? fromHash : 'mine';
  const sectionOf = (item) => {
    if (item.dataset.trashed) return 'trash';
    if (item.dataset.template) return 'templates';
    return item.dataset.project ? 'mine' : 'shared';
  };

  const sorted = () => {
    if (state.sort === 'oldest') return [...original].reverse();
    if (state.sort === 'name') return [...original].sort((a, b) => title(a).localeCompare(title(b)));
    return original;
  };

  // The picture of a card is drawn when the card is first shown, so a section nobody opens costs nothing.
  const preview = (item) => {
    const box = item.querySelector('.project-card__preview');
    const source = item.dataset.project || item.dataset.template ? sources.get(item) : templateFor(item.dataset.notation, exampleLang);
    if (!box || item.dataset.previewed === 'yes') return;
    item.dataset.previewed = 'yes';
    fillPreview(box, source, lang, item.dataset.kind);
  };

  const render = () => {
    const query = state.query.trim().toLowerCase();
    let shown = 0;
    original.forEach((item) => {
      const matches =
        sectionOf(item) === section && (state.filter === 'all' || item.dataset.notation === state.filter) && title(item).toLowerCase().includes(query);
      item.hidden = !matches;
      if (matches) shown += 1;
      if (matches) preview(item);
    });
    sorted().forEach((item) => list.append(item));
    chips.forEach((chip) => {
      const active = chip.dataset.filter === state.filter;
      chip.setAttribute('aria-pressed', String(active));
      chip.classList.toggle('filter__chip--active', active);
    });
    navigation.forEach((node) => {
      if (node.dataset.section === section) node.setAttribute('aria-current', 'page');
      else node.removeAttribute('aria-current');
    });
    if (heading) heading.textContent = labels.titles[section];
    if (lead) lead.textContent = labels.leads[section];
    if (empty) empty.hidden = section !== 'mine' || store.list().length > 0;
    if (others) others.value = chipKeys.has(state.filter) ? '' : state.filter;
    if (search) search.value = state.query;
    if (sortSelect) sortSelect.value = state.sort;
    if (newTemplate) newTemplate.hidden = section !== 'templates';
    if (exampleChoice) exampleChoice.hidden = section !== 'shared';
    // The notation filters have no meaning among the templates and in the trash.
    root.querySelectorAll('.filter, #notation-filter').forEach((node) => (node.hidden = section === 'templates' || section === 'trash'));
    emptyTrash.hidden = section !== 'trash' || store.listTrash().length === 0;
    const liked = likes();
    original
      .filter((item) => item.dataset.notation && sectionOf(item) === 'shared')
      .forEach((item) => {
        const mark = item.querySelector('[data-act="like"]');
        const on = liked.includes(item.dataset.notation);
        mark.setAttribute('aria-pressed', String(on));
        mark.textContent = `${on ? '♥' : '♡'} ${on ? labels.liked : labels.like}`;
      });
    if (count) {
      const own = section === 'templates';
      if (shown > 0) count.textContent = own ? labels.foundTemplates(shown) : labels.found(shown);
      else count.textContent = own ? labels.noneTemplates : empty?.hidden === false ? '' : labels.none;
    }
    showQuota(quotaText, quotaBar, store.createdOn(), lang, can(user, 'diagram.unlimited'));
  };
  // Only what the user of this tab chose is written: a render that follows another tab must not write, or two tabs would answer each other for ever.
  const remember = () => storage.set(scopedKey(storage, 'dashboard'), state);

  const update = (change) => {
    state = normalize({ ...state, ...change });
    render();
    remember();
  };
  const show = (name) => {
    if (!SECTIONS.includes(name)) return false;
    section = name;
    render();
    return true;
  };

  chips[0]?.parentElement.addEventListener('click', (event) => {
    const chip = event.target.closest('.filter__chip[data-filter]');
    if (chip) update({ filter: chip.dataset.filter });
  });
  search?.addEventListener('input', () => update({ query: search.value }));
  sortSelect?.addEventListener('change', () => update({ sort: sortSelect.value }));
  navigation.forEach((node) =>
    node.addEventListener('click', (event) => {
      event.preventDefault();
      const name = node.dataset.section;
      if (name !== section) view.history.pushState(null, '', name === 'mine' ? view.location.pathname + view.location.search : `#${name}`);
      show(name);
    }),
  );
  // The browser Back and Forward move between the sections instead of leaving the page.
  view.addEventListener('popstate', () => {
    const name = view.location.hash.slice(1);
    show(SECTIONS.includes(name) ? name : 'mine');
  });

  const storageFailed = () => {
    if (count) count.textContent = labels.storage;
    notify(root, labels.storage, 'error');
    return false;
  };
  const nameLimit = { maxLength: TITLE_MAX, hint: labels.nameHint(TITLE_MAX) };
  // Rename, trash and the deletions ask first, in a dialog of the page; the answer goes to `run`.
  const act = (action, item) => {
    const ask = {
      rename: () => dialogs.prompt(labels.askName, title(item), nameLimit),
      'remove-template': () => dialogs.confirm(labels.askRemoveTemplate(title(item))),
      remove: () => dialogs.confirm(labels.askTrash(title(item))),
      purge: () => dialogs.confirm(labels.askPurge(title(item))),
    }[action];
    return ask ? then(ask(), (answer) => run(action, item, answer)) : run(action, item);
  };
  const run = (action, item, answer) => {
    const id = item.dataset.project ?? item.dataset.template;
    let said = action;
    if (action === 'rename') {
      const name = answer;
      const done = item.dataset.template ? templates.rename(id, name ?? '') : store.rename(id, name ?? '');
      if (done === false) return storageFailed();
      if (done) {
        const source = retitle(done.source, done.title);
        if (!(item.dataset.template ? templates.save({ ...done, source }) : store.adopt({ ...done, source }))) return storageFailed();
      }
      if (done && !item.dataset.template) server?.sync.changed(id);
      if (done === null) {
        if (name !== null && name.trim() === '') {
          if (count) count.textContent = labels.nameEmpty;
          notify(root, labels.nameEmpty, 'error');
        }
        return false;
      }
    } else if (action === 'template') {
      const project = store.get(id);
      if (!templates.save({ title: project.title, notation: project.notation, source: project.source })) return storageFailed();
    } else if (action === 'edit') {
      go(`editor.html?tpl=${encodeURIComponent(id)}`);
      return true;
    } else if (action === 'remove-template') {
      if (!answer) return false;
      if (!templates.remove(id)) return storageFailed();
    } else if (action === 'remove') {
      if (!answer) return false;
      if (!store.trash(id)) return storageFailed();
      server?.sync.trashed(id);
    } else if (action === 'restore') {
      if (!store.restore(id)) return storageFailed();
      server?.sync.restored(id);
    } else if (action === 'purge') {
      if (!answer) return false;
      if (!store.remove(id)) return storageFailed();
      server?.sync.removed(id);
    } else {
      const params = new view.URL(item.querySelector('.project-card__link').href).searchParams;
      const key = params.get('template');
      const tl = TEMPLATE_LANGS.includes(params.get('tl')) ? params.get('tl') : lang;
      const copy = {
        title: title(item),
        notation: item.dataset.notation,
        source: templateFor(key, tl) ?? templateFor('idef0', tl),
      };
      if (action === 'copy-template') {
        if (!templates.save(copy)) return storageFailed();
      } else if (action === 'like') {
        const liked = likes();
        said = liked.includes(key) ? 'unlike' : 'like';
        if (liked.includes(key))
          storage.set(
            likesKey,
            liked.filter((entry) => entry !== key),
          );
        else storage.set(likesKey, [...liked, key]);
      } else {
        const saved = store.save(copy);
        if (saved === false) return storageFailed();
        if (saved === null) {
          if (count) count.textContent = labels.limit;
          notify(root, labels.limit, 'error');
          return false;
        }
        if (saved === 'full') {
          notify(root, labels.full, 'error');
          return false;
        }
        server?.sync.changed(saved.id);
      }
    }
    server?.sync.flush().then(server.announce);
    rebuild();
    render();
    notify(root, labels.done[said], 'success');
    return true;
  };
  emptyTrash.addEventListener('click', () => {
    const trashed = store.listTrash();
    if (trashed.length === 0) return;
    then(dialogs.confirm(labels.askEmpty(trashed.length)), (yes) => {
      if (!yes) return;
      if (!trashed.every((project) => store.remove(project.id))) {
        storageFailed();
        return;
      }
      trashed.forEach((project) => server?.sync.removed(project.id));
      server?.sync.flush();
      rebuild();
      render();
      notify(root, labels.done.emptied, 'success');
    });
  });
  newTemplate?.addEventListener('click', () => {
    then(dialogs.prompt(labels.askNewTemplate, '', nameLimit), (name) => {
      if (name === null || name.trim() === '') return;
      const template = templates.save({ title: name, notation: 'idef0', source: templateFor('idef0', lang) });
      if (!template) {
        storageFailed();
        return;
      }
      go(`editor.html?tpl=${encodeURIComponent(template.id)}`);
    });
  });
  list.addEventListener('click', (event) => {
    const menu = event.target.closest('.project-card__menu');
    if (menu) {
      const actions = menu.closest('.project-card').querySelector('.project-card__actions');
      actions.hidden = !actions.hidden;
      menu.setAttribute('aria-expanded', String(!actions.hidden));
      return;
    }
    const target = event.target.closest('[data-act]');
    if (!target) return;
    const item = target.closest('.project-list__item');
    // The menu of the card closes before a dialog opens over the page.
    if (target.dataset.act !== 'like') {
      target.closest('.project-card__actions').hidden = true;
      item.querySelector('.project-card__menu').setAttribute('aria-expanded', 'false');
    }
    act(target.dataset.act, item);
  });

  // Another tab may have changed the projects, the templates or the trash: the list follows at once, so no card acts on a stale entry.
  // The key has the prefix of the storage; it is null when the whole storage was cleared.
  view.addEventListener('storage', (event) => {
    if (event.key && !/^dslkit\.(projects|templates)(\.|$)/.test(event.key)) return;
    store.purgeExpired();
    rebuild();
    render();
  });

  render();
  remember();

  server?.ready().then(async (result) => {
    if (!result.ok) return;
    await server.offerGuestWork(dialogs);
    rebuild();
    render();
  });

  return { state: () => ({ ...state }), update, store, templates, show, section: () => section };
};
