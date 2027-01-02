// @ts-nocheck -- type-check debt: remove this line when the file passes npm run typecheck
import { readCode, showCode } from './code-lines.js';
import { isFreeSource, withMode } from '../notations/free-mode.js';
import { notify } from './toast.js';
import { fileName as exportFileName } from '../utils/exporters.js';
import { TEMPLATE_LANGS, parseDiagram, templateFor } from '../notations/index.js';
import { currentUser } from '../storage/accounts.js';
import { can } from '../auth/permissions.js';
import { clipTitle, copyTitle, createProjectStore, createTemplateStore, showQuota, titleOf } from '../storage/projects.js';
import { createDraftStore } from '../storage/drafts.js';
import { createDialogs } from './dialog.js';
import { codeFromHash, packCode } from './editor-actions.js';
import { openServer } from './server-session.js';
import { GUEST, SAFETY } from './editor-safety-texts.js';
import { formatClock, pageLanguage, pick } from '../utils/lang.js';

const TEXTS = {
  kind: {
    sample: { ru: 'Пример', en: 'Sample' },
    draft: { ru: 'Черновик', en: 'Draft' },
    project: { ru: 'Проект', en: 'Project' },
  },
  editor: { ru: 'Редактор', en: 'Editor' },
  closeFile: { ru: 'Закрыть файл', en: 'Close the file' },
  examples: { ru: 'Примеры', en: 'Examples' },
  saved: { ru: 'Сохранено в «Мои проекты»: {title}', en: 'Saved to "My projects": {title}' },
  badLink: { ru: 'Ссылка повреждена или такого образца нет, открыт пример.', en: 'The link is damaged or the starter does not exist, the sample is open.' },
  notFound: { ru: 'Проект не найден, открыта новая диаграмма.', en: 'The project is not found, a new diagram is open.' },
  templateSaved: { ru: 'Шаблон сохранён в «Мои шаблоны»: {title}', en: 'Template saved to "My templates": {title}' },
  templateDeleted: {
    ru: 'Этот шаблон удалён в другой вкладке. Правка не сохранена, сохраните её как новый шаблон или проект.',
    en: 'This template was deleted in another tab. The change is not saved; save it as a new template or project.',
  },
  editingTemplate: { ru: 'Шаблон (изменение)', en: 'Template (editing)' },
  limit: {
    ru: 'Лимит беты: 20 новых диаграмм в день. Проект не сохранён, завтра лимит обновится.',
    en: 'Beta limit: 20 new diagrams a day. The project is not saved, the limit renews tomorrow.',
  },
  fresh: { ru: 'Новая диаграмма (не сохранена)', en: 'New diagram (not saved)' },
  storage: {
    ru: 'Не сохранено: хранилище браузера переполнено или отключено. Освободите место (удалите ненужные проекты) и повторите.',
    en: 'Not saved: the browser storage is full or off. Free some space (delete projects you do not need) and try again.',
  },
  gone: {
    ru: 'Этот проект удалён в другой вкладке. Правка не сохранена, сохраните её как новый проект.',
    en: 'This project was deleted in another tab. The change is not saved; save it as a new project.',
  },
};
export const PROJECT_AUTOSAVE_MS = 1000;

const fileName = (title) => exportFileName(title, 'dsl');

// Connects the editor to the list of projects. The address says what to open: ?p=<id> is a saved project,
// ?template=<name> a starter, nothing is a new diagram. The Save button and Ctrl+S create the project,
// after that the autosave keeps it up to date; a new diagram becomes a project with the first change of its code. The project appears on the "My projects" page.
export const initEditorProjects = ({
  root = document,
  storage,
  now = () => Date.now(),
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  navigate,
  dialogs = createDialogs(root),
} = {}) => {
  const page = root.querySelector('.app-page--editor');
  const codeLines = page?.querySelector('.code__lines');
  if (!codeLines) return null;
  const view = root.defaultView;
  const lang = pageLanguage(root);
  const user = currentUser(storage);
  const owner = user?.id ?? null;
  const store = createProjectStore({ storage, now, owner, unlimited: can(user, 'diagram.unlimited') });
  const templates = createTemplateStore({ storage, now, owner });
  const server = openServer({ root, storage, user, store, now });
  const drafts = createDraftStore({ storage, now, owner, onEvict: () => notify(root, SAFETY.draftEvicted[lang], 'info') });
  const note = page.querySelector('.editor-status__saved');
  const switchButton = page.querySelector('.editor-toolbar__switch');
  const params = new view.URLSearchParams(view.location.search);
  const run = () => page.dispatchEvent(new view.CustomEvent('dslkit:run', { bubbles: true }));
  const go = navigate ?? ((url) => view.location.assign(url));

  const shownSource = (item) => (item.mode === 'free' ? withMode(item.source, true) : item.source);
  let project = params.has('p') ? store.get(params.get('p')) : null;
  // A board is not text: its address leads to the page of boards.
  if (project?.kind === 'board') {
    go(`board.html?p=${encodeURIComponent(project.id)}`);
    project = null;
  }
  // ?tpl=<id> changes a template of the user, ?my=<id> starts a new diagram from it.
  let template = params.has('tpl') ? templates.get(params.get('tpl')) : null;
  const start = template ?? (params.has('my') ? templates.get(params.get('my')) : null);
  let lastSaved = null;
  let baseline = null;
  let timer = null;

  const label = (text) => {
    root.title = `${pick(TEXTS.editor, lang)} ${text} – DSLKit`;
    const heading = page.querySelector('h1');
    if (heading) heading.textContent = `${pick(TEXTS.editor, lang)} ${text}`;
  };
  const tabName = (title) => {
    page.querySelectorAll('.editor-topbar__title').forEach((node) => (node.textContent = fileName(title)));
    const tab = page.querySelector('.editor-tabs__tab--active span');
    if (tab) tab.textContent = fileName(title);
    // The button that closes the tab is named after the file it closes.
    const close = page.querySelector('.editor-tabs__close');
    if (close) {
      const text = `${pick(TEXTS.closeFile, lang)} ${fileName(title)}`;
      close.setAttribute('aria-label', text);
      close.dataset.tip = text;
    }
  };
  // The status of the open file: a sample that nobody has changed, a draft with changes that are not in a project yet, or a saved project.
  let dirty = false;
  const kindNode = page.querySelector('[data-file-kind]');
  const showKind = () => {
    if (!kindNode) return;
    const kind = project || template ? 'project' : dirty ? 'draft' : 'sample';
    kindNode.dataset.kind = kind;
    kindNode.textContent = pick(TEXTS.kind[kind], lang);
  };
  const name = (title) => {
    label(fileName(title));
    tabName(title);
    showKind();
  };

  // The dot "unsaved" on the tab shows only after an edit: a file that has just been opened is what it was.
  const markers = () => [
    ...page.querySelectorAll('.editor-tabs__dot, .editor-topbar__dot'),
    ...[...page.querySelectorAll('.visually-hidden')].filter((note) => ['не сохранено', 'unsaved'].includes(note.textContent.trim())),
  ];
  const setDirty = (value) => {
    dirty = value;
    markers().forEach((node) => (node.hidden = !value));
    showKind();
  };
  setDirty(false);
  // The style of the text is a field of the project; the component of the style reads it from the page.
  const applyStyle = (item) => {
    if (item?.textStyle) page.dataset.textStyle = item.textStyle;
    else delete page.dataset.textStyle;
    page.dispatchEvent(new view.CustomEvent('dslkit:text-style-opened'));
  };
  applyStyle(project);
  if (project) {
    // The mode of the project is a field; the editor carries it as the comment line of the text.
    lastSaved = shownSource(project);
    showCode(root, codeLines, lastSaved);
    name(titleOf(project, lang));
  } else {
    const key = params.get('template');
    // templateFor looks only at own keys, so an address such as ?template=__proto__ or ?template=constructor does not reach an
    // inherited property, which is not a diagram source and breaks the rest of this component.
    // ?tl=<ru|en> picks the language of the starter, the language of the page is the default.
    const tl = TEMPLATE_LANGS.includes(params.get('tl')) ? params.get('tl') : lang;
    baseline = start?.source ?? templateFor(key, tl) ?? templateFor('idef0', tl);
    showCode(root, codeLines, baseline);
    const opened = parseDiagram(baseline);
    label(opened.notation.toUpperCase());
    // The tab carries the name of the diagram, not a fixed file name.
    if (opened.title) tabName(opened.title);
    // The autosave writes into the status line a moment later, so the reason also stays in a notification until the user closes it.
    const missing = (params.has('p') || params.has('tpl') || params.has('my')) && !start;
    if (missing && note) note.textContent = TEXTS.notFound[lang];
    // A project of a server account may arrive with the first pull: the notification waits for it.
    if (missing && !(server && params.has('p'))) notify(root, TEXTS.notFound[lang], 'error');
    // A link that cannot be read must not look like a normal start with the sample.
    const unreadable =
      (params.has('template') && templateFor(key, tl) === undefined) || (view.location.hash.startsWith('#s=') && codeFromHash(view.location.hash) === null);
    if (unreadable && !start && note) note.textContent = TEXTS.badLink[lang];
    if (unreadable && !start) notify(root, TEXTS.badLink[lang], 'error');
  }
  // The list of notations names the notation of the open code, not the one of the sample in the markup.
  const notationList = page.querySelector('[data-notation-select]');
  const shown = parseDiagram(readCode(codeLines)).notation;
  if (notationList && [...notationList.options].some((option) => option.value === shown)) notationList.value = shown;
  // The text that could not be kept can be taken out of the page as a file.
  const rescue = () => ({
    label: pick(SAFETY.download, lang),
    run: () => {
      const { URL, Blob } = view;
      const link = root.createElement('a');
      link.href = URL.createObjectURL(new Blob([readCode(codeLines)], { type: 'text/plain' }));
      link.download = 'diagram.dsl';
      root.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(link.href);
    },
  });
  // The draft belongs to what the address opens: a project, a template of the user or a new diagram.
  const writeDraft = () => {
    const ok = drafts.set(slotOf(), readCode(codeLines), project?.rev ?? 0);
    setDirty(true);
    if (note) note.textContent = pick(ok ? SAFETY.draftKept : SAFETY.draftLost, lang);
    if (!ok) notify(root, SAFETY.draftLost[lang], 'error', rescue());
    return ok;
  };
  // A draft that differs from what is open is offered back, never applied silently: it may be older or newer than the saved text.
  const offerDraft = () => {
    // A starter picked in the address (?template=) is a new beginning on purpose: the draft of the earlier new diagram is not put in front of it.
    if (!project && !template && params.has('template')) return null;
    const draft = drafts.get(slotOf());
    if (!draft) return null;
    if (draft.source === readCode(codeLines)) {
      drafts.clear(slotOf());
      return null;
    }
    const time = formatClock(draft.at, lang);
    const text = (project && project.updated > draft.at ? SAFETY.draftNewer : SAFETY.draftOlder)[lang].replace('{time}', time);
    return dialogs
      .choose(text, [
        { label: SAFETY.restore[lang], value: 'restore' },
        { label: SAFETY.discard[lang], value: 'discard' },
      ])
      .then((answer) => {
        if (answer === 'restore') {
          showCode(root, codeLines, draft.source);
          run();
        } else if (answer === 'discard') drafts.clear(slotOf());
        return answer;
      });
  };
  // The link to the other language keeps the project or the template of the address.
  const carryQuery = () =>
    page.querySelectorAll('a[hreflang]').forEach((link) => {
      link.href = `${link.getAttribute('href').split('?')[0]}${view.location.search}`;
    });
  carryQuery();
  // The other language opens the starter in its own language, which would replace the text of the user: a changed text travels in the address
  // (as a share link does), so the page of the other language opens the same text.
  page.querySelectorAll('a[hreflang]').forEach((link) =>
    link.addEventListener('click', () => {
      const packed = project || baseline === null || readCode(codeLines) === baseline ? null : packCode(readCode(codeLines));
      link.href = `${link.getAttribute('href').split('#')[0]}${packed === null ? '' : `#s=${packed}`}`;
    }),
  );
  run();

  // The explorer lists the saved projects of the user; pressing one opens it, the open one is marked.
  const tree = page.querySelector('.file-tree');
  const quotaText = page.querySelector('#quota-text');
  const quotaBar = page.querySelector('.editor-sidebar__beta progress');
  const renderTree = () => {
    showQuota(quotaText, quotaBar, store.createdOn(), lang, can(user, 'diagram.unlimited'));
    if (!tree) return;
    const items = store.list().filter((item) => item.kind !== 'board');
    const labelOf = (item) => {
      const plain = fileName(titleOf(item, lang));
      return items.filter((other) => fileName(titleOf(other, lang)) === plain).length > 1 ? fileName(`${titleOf(item, lang)} ${item.notation}`) : plain;
    };
    const rowOf = (item) => ({ id: item.id, label: labelOf(item), active: item.id === project?.id });
    const rows = items.filter((item) => !item.seed).map(rowOf);
    const examples = items.filter((item) => item.seed).map(rowOf);
    if (!project) rows.unshift({ id: '', label: (template ? TEXTS.editingTemplate : TEXTS.fresh)[lang], active: true });
    const entry = (row) => {
      const li = root.createElement('li');
      const button = root.createElement('button');
      button.type = 'button';
      button.className = `file-tree__item${row.active ? ' file-tree__item--active' : ''}`;
      button.dataset.project = row.id;
      if (row.active) button.setAttribute('aria-current', 'true');
      button.textContent = row.label;
      li.append(button);
      return li;
    };
    const nodes = rows.map(entry);
    if (examples.length > 0) {
      const group = root.createElement('li');
      const details = root.createElement('details');
      details.className = 'file-tree__examples';
      details.open = examples.some((row) => row.active);
      const summary = root.createElement('summary');
      summary.textContent = `${pick(TEXTS.examples, lang)} (${examples.length})`;
      const list = root.createElement('ul');
      list.className = 'file-tree__group';
      list.append(...examples.map(entry));
      details.append(summary, list);
      group.append(details);
      nodes.push(group);
    }
    tree.replaceChildren(...nodes);
  };
  tree?.addEventListener('click', (event) => {
    const id = event.target.closest('[data-project]')?.dataset.project;
    if (id && id !== project?.id) go(`${view.location.pathname}?p=${encodeURIComponent(id)}`);
  });
  renderTree();
  // Closing the last file leaves the editor for the list of projects.
  page.addEventListener('dslkit:close', () => go('dashboard.html'));

  // The code of the editor with its title and notation, the same for a project and for a template.
  // The stored name stays until the title in the code is changed: "My projects" may have renamed it, and code without a header has no title.
  const describe = () => {
    const source = readCode(codeLines);
    const model = parseDiagram(source);
    const stored = template ?? project;
    const title = stored && model.title === parseDiagram(stored.source).title ? stored.title : model.title;
    return { source, title: clipTitle(title), notation: model.notation ?? 'idef0' };
  };
  // What the user sees after the template store answered: the saved template or a refusal with its reason.
  const reportTemplate = (saved) => {
    if (!saved) {
      const saidDeleted = saved === false ? TEXTS.storage[lang] : TEXTS.templateDeleted[lang];
      if (note) note.textContent = saidDeleted;
      notify(root, saidDeleted, 'error');
      setDirty(true);
      return null;
    }
    const saidTemplate = TEXTS.templateSaved[lang].replace('{title}', titleOf(saved, lang));
    if (note) note.textContent = saidTemplate;
    notify(root, saidTemplate, 'success');
    return saved;
  };
  // The open template after a save; a copy has a new id, the address follows it.
  const keepTemplate = (answer) => {
    const saved = reportTemplate(answer);
    if (saved === null) return null;
    drafts.clear(slotOf());
    if (saved.id !== template.id) {
      params.set('tpl', saved.id);
      view.history.replaceState(null, '', `${view.location.pathname}?${params}`);
      carryQuery();
    }
    template = saved;
    lastSaved = saved.source;
    setDirty(false);
    name(titleOf(template, lang));
    return template;
  };
  const save = () => {
    if (template) {
      const mine = describe();
      const saved = templates.save({ id: template.id, ...mine, baseRev: template.rev ?? 0 });
      if (saved?.conflict) {
        resolveTemplateConflict(saved.conflict, mine);
        return null;
      }
      return keepTemplate(saved);
    }
    const { source, title, notation } = describe();
    return finish(
      store.save({
        id: project?.id,
        title,
        notation,
        source,
        mode: isFreeSource(source) ? 'free' : 'strict',
        textStyle: page.dataset.textStyle,
        baseRev: project ? (project.rev ?? 0) : undefined,
      }),
      { source, title, notation },
    );
  };
  // What the user sees after the store answered: the saved project, a refusal with its reason, or the question of a conflict.
  const finish = (saved, { source, title, notation }) => {
    if (saved?.conflict) {
      resolveConflict(saved.conflict, { source, title, notation });
      return null;
    }
    if (!saved) {
      const text = saved === null ? TEXTS.limit[lang] : saved === false ? TEXTS.storage[lang] : TEXTS.gone[lang];
      return refuse(text);
    }
    if (saved === 'full') return refuse(SAFETY.full[lang]);
    drafts.clear(slotOf());
    project = saved;
    lastSaved = source;
    setDirty(false);
    name(titleOf(project, lang));
    params.set('p', project.id);
    params.delete('template');
    view.history.replaceState(null, '', `${view.location.pathname}?${params}`);
    carryQuery();
    renderTree();
    if (note) note.textContent = TEXTS.saved[lang].replace('{title}', titleOf(project, lang));
    offerAccount();
    sendToServer(project);
    return project;
  };
  // The text stays in the editor and in a draft, so a refused save loses nothing.
  const refuse = (text) => {
    // One message: the plain "ready" note of the drawing must not stand next to "not saved".
    const canvasNote = page.querySelector('.canvas__status');
    if (canvasNote) {
      canvasNote.textContent = text;
      canvasNote.dataset.state = 'note';
    }
    drafts.set(slotOf(), readCode(codeLines), project?.rev ?? 0);
    if (note) note.textContent = text;
    notify(root, text, 'error', rescue());
    // The plain autosave of the code hid the marks on the same command: the project is still not saved.
    setDirty(true);
    return null;
  };
  const askAboutServer = (result) => {
    const conflict = result.conflicts.find((item) => item.id === project?.id);
    if (conflict?.gone) resolveGone(conflict.gone);
    else if (conflict) resolveConflict(conflict.remote, describe(), conflict);
  };
  const flushServer = async () => {
    const result = await server.sync.flush();
    server.announce(result, project?.id);
    askAboutServer(result);
  };
  const sendToServer = (saved) => {
    if (!server) return;
    server.sync.changed(saved.id);
    return flushServer();
  };
  if (server) root.defaultView.addEventListener('online', flushServer);
  const slotOf = () => (project ? project.id : template ? `tpl:${template.id}` : 'new');
  // Another device moved the project to the trash or deleted it for good: the save is not sent until the user chooses.
  const resolveGone = async (state) => {
    if (asking) return;
    asking = true;
    drafts.set(slotOf(), readCode(codeLines), project.rev);
    const answer = await dialogs.choose(SAFETY.gone[state][lang], [
      { label: SAFETY.goneKeep[state][lang], value: 'keep' },
      { label: SAFETY.goneLeave[lang], value: 'leave' },
    ]);
    asking = false;
    if (answer === 'keep') {
      const done = await server.sync.revive(project.id);
      if (!done.ok) notify(root, SAFETY.goneFailed[lang], 'error');
    } else server.sync.release(project.id);
  };
  // What exactly differs between the stored project and this tab: the title, the notation, the text.
  const differences = (theirs, mine) =>
    [
      theirs.title !== mine.title && SAFETY.diffTitle[lang].replace('{theirs}', theirs.title).replace('{mine}', mine.title),
      theirs.notation !== mine.notation && SAFETY.diffNotation[lang],
      theirs.source !== mine.source && SAFETY.diffSource[lang],
    ]
      .filter(Boolean)
      .join(' ');
  // Another tab saved the project after this one opened it: the user picks what survives. Nothing is written before the answer.
  let asking = false;
  // Keeps the text in a draft and asks what to do with it; null when the window is closed without a choice.
  const askConflict = async (question, theirs, mine, rev) => {
    asking = true;
    drafts.set(slotOf(), mine.source, rev);
    const answer = await dialogs.choose(`${question} ${differences(theirs, mine)}`, [
      { label: SAFETY.mine[lang], value: 'mine' },
      { label: SAFETY.theirs[lang], value: 'theirs' },
      { label: SAFETY.copy[lang], value: 'copy' },
    ]);
    asking = false;
    return answer;
  };
  // The stored text takes the place of the one in the editor.
  const showTheirs = (theirs) => {
    lastSaved = theirs.source;
    drafts.clear(slotOf());
    setDirty(false);
    showCode(root, codeLines, theirs.source);
    name(titleOf(theirs, lang));
    run();
  };
  const resolveTemplateConflict = async (theirs, mine) => {
    if (asking) return;
    const answer = await askConflict(SAFETY.templateConflict[lang], theirs, mine, template.rev ?? 0);
    if (answer === 'mine') keepTemplate(templates.save({ id: theirs.id, ...mine, force: true }));
    else if (answer === 'copy') keepTemplate(templates.save({ ...mine, title: copyTitle(mine.title, SAFETY.copySuffix[lang]) }));
    else if (answer === 'theirs') {
      template = theirs;
      showTheirs(theirs);
    }
  };
  // The mode and the text style of the code stay with it when the conflict is answered with "keep mine" or "copy".
  const keepStyle = ({ source }) => ({ mode: isFreeSource(source) ? 'free' : 'strict', textStyle: page.dataset.textStyle });
  const resolveConflict = async (theirs, mine, remote = null) => {
    if (asking) return;
    const answer = await askConflict(SAFETY.conflict[lang], theirs, mine, project.rev);
    if (answer === 'mine') {
      if (remote) server.sync.rebase(project.id, remote.remoteRev);
      finish(store.save({ id: project.id, ...mine, ...keepStyle(mine), force: true }), mine);
    } else if (answer === 'copy') {
      const copy = store.save({ ...mine, ...keepStyle(mine), title: copyTitle(mine.title, SAFETY.copySuffix[lang]) });
      if (remote) server.sync.accept(project.id, theirs, remote.remoteRev);
      finish(copy, mine);
    } else if (answer === 'theirs') {
      if (remote) server.sync.accept(project.id, theirs, remote.remoteRev);
      project = remote ? store.raw(project.id) : theirs;
      showTheirs(theirs);
    }
  };

  // A guest may save at once; the moment it matters is the first save: the page says where the project lives and offers the account.
  let offered = false;
  let warned = false;
  const offerAccount = () => {
    if (storage.volatile && !warned) {
      warned = true;
      notify(root, SAFETY.volatile[lang], 'error');
    }
    if (owner !== null || offered) return;
    offered = true;
    notify(root, GUEST.hint[lang], 'info');
    const link = root.createElement('a');
    link.className = 'editor-status__register';
    link.href = 'register.html';
    link.textContent = GUEST.link[lang];
    note?.after(link);
  };

  // A change is written into the project when the autosave is on; with it off the change goes into a draft, so a reload does not lose it.
  const maybeSave = () => {
    if (asking || readCode(codeLines) === (lastSaved ?? baseline)) return;
    // A new diagram stays a draft until the user saves it: the first edit must not spend the daily limit of projects.
    if ((project || template) && (!switchButton || switchButton.getAttribute('aria-checked') === 'true')) {
      save();
      // The version history hears about every autosave and keeps a version now and then.
      if (lastSaved === readCode(codeLines)) page.dispatchEvent(new view.CustomEvent('dslkit:autosaved', { bubbles: true }));
    } else writeDraft();
  };
  const schedule = () => {
    if (timer !== null) clearTimer(timer);
    timer = setTimer(() => {
      timer = null;
      maybeSave();
    }, PROJECT_AUTOSAVE_MS);
  };
  new view.MutationObserver(schedule).observe(codeLines, { childList: true, subtree: true, characterData: true });
  // A new style of the text is saved with the project at once; a diagram that is not saved yet takes it with the first save.
  page.addEventListener('dslkit:text-style', () => {
    if (project && !template) save();
  });
  page.addEventListener('dslkit:save', (event) => {
    if (!save()) event.preventDefault();
  });
  // Signing in or out in another tab changes the owner of the projects: the pending change is kept for the old owner, then the page opens again
  // for the new one, so a save never lands in the wrong account.
  view.addEventListener?.('storage', (event) => {
    if (event.key !== null && !/(^|\.)sessions?$/.test(event.key)) return;
    if ((currentUser(storage)?.id ?? null) === owner) return;
    if (timer !== null) clearTimer(timer);
    timer = null;
    maybeSave();
    go(view.location.pathname);
  });
  // A click on a language link or on "sign out" leaves the page before the autosave timer fires; pagehide
  // flushes the pending change first so the last second of editing is never lost.
  view.addEventListener?.('pagehide', () => {
    if (timer !== null) clearTimer(timer);
    timer = null;
    maybeSave();
  });
  page.addEventListener('click', (event) => {
    if (event.target.closest('[data-action="save-template"]')) reportTemplate(templates.save(describe()));
  });

  // A link ?p=<id> opened in a new profile finds nothing before the first pull: after the pull the project is looked for again,
  // unless the user has already changed the text of the new diagram.
  const findAgain = () => {
    if (project || template || start || !params.has('p') || baseline === null) return;
    const found = store.get(params.get('p'));
    if (!found || readCode(codeLines) !== baseline) return;
    project = found;
    applyStyle(found);
    baseline = null;
    lastSaved = shownSource(found);
    showCode(root, codeLines, lastSaved);
    name(titleOf(found, lang));
    setDirty(false);
    if (note?.textContent === TEXTS.notFound[lang]) note.textContent = '';
    run();
  };
  const lost = !project && !start && params.has('p');
  server?.ready(project?.id).then((result) => {
    if (result.ok) {
      findAgain();
      renderTree();
      askAboutServer(result);
    }
    if (lost && !store.get(params.get('p'))) notify(root, TEXTS.notFound[lang], 'error');
  });

  // A share link must not replace work by itself. The address loses the code at once, so initEditorActions, which runs next, does not apply it.
  const guardShared = () => {
    const { hash, pathname, search } = view.location;
    const shared = codeFromHash(hash);
    if (shared === null) return undefined;
    // On a saved project or a template the autosave would write the link over it: the link opens as a new diagram instead.
    const owned = project !== null || template !== null;
    const draft = owned ? null : drafts.get(slotOf());
    if (!owned && !draft) return undefined;
    // The draft is the code of the link already: there is nothing to ask about.
    if (draft?.source === shared) return null;
    view.history.replaceState(null, '', `${pathname}${search}`);
    if (owned) {
      go(`${pathname}${hash}`);
      return null;
    }
    const open = (source) => {
      showCode(root, codeLines, source);
      run();
    };
    return dialogs
      .choose(SAFETY.shared[lang].replace('{time}', formatClock(draft.at, lang)), [
        { label: SAFETY.keepDraft[lang], value: 'keep' },
        { label: SAFETY.openShared[lang], value: 'open' },
      ])
      .then((answer) => {
        if (answer === 'open') {
          drafts.clear(slotOf());
          open(shared);
        } else if (answer === 'keep') open(draft.source);
        // A closed dialog changes nothing: the draft stays and is offered at the next visit.
        return answer;
      });
  };

  const guarded = guardShared();
  const pending = guarded === undefined ? offerDraft() : guarded;
  return { save, current: () => project, store, drafts, pending };
};
