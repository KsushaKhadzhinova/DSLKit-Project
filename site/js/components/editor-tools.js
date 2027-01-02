// @ts-nocheck -- type-check debt: remove this line when the file passes npm run typecheck
import { scopedKey } from '../storage/scope.js';
import { readCode, revealLine, showCode } from './code-lines.js';
import { createExpertPanel } from './expert-panel.js';
import { createModelPanel } from './model-panel.js';
import { notify } from './toast.js';
import { createDiffView } from './diff-view.js';
import { createServerApi, resolveBase } from '../storage/server-api.js';
import { createServerVersions } from './server-versions.js';
import { currentUser, isServerUser, SERVER_PREFIX } from '../storage/accounts.js';
import { countChanges, diffLines, diffText } from '../utils/diff.js';
import { addCommit, assistant, replaceAll, searchLines } from '../utils/editor-tools.js';
import { formatDateTime, formatTime, pageLanguage } from '../utils/lang.js';

const TEXTS = {
  search: { ru: 'Поиск', en: 'Search' },
  git: { ru: 'История версий', en: 'Version history' },
  ai: { ru: 'AI-помощник', en: 'AI assistant' },
  close: { ru: 'Закрыть панель', en: 'Close the panel' },
  find: { ru: 'Найти', en: 'Find' },
  replace: { ru: 'Заменить на', en: 'Replace with' },
  replaceAll: { ru: 'Заменить всё', en: 'Replace all' },
  matchCase: { ru: 'Учитывать регистр', en: 'Match case' },
  found: { ru: 'Найдено: {n}', en: 'Found: {n}' },
  replaced: { ru: 'Заменено: {n}', en: 'Replaced: {n}' },
  line: { ru: 'стр. {line}, стлб. {column}', en: 'line {line}, col {column}' },
  message: { ru: 'Сообщение коммита', en: 'Commit message' },
  commit: { ru: 'Закоммитить', en: 'Commit' },
  committed: { ru: 'Коммит {id} создан.', en: 'Commit {id} created.' },
  full: { ru: 'Версия не сохранена: хранилище браузера переполнено или отключено.', en: 'The version is not saved: the browser storage is full or off.' },
  unchanged: { ru: 'Нет изменений с прошлого коммита.', en: 'No changes since the last commit.' },
  empty: { ru: 'Коммитов пока нет.', en: 'No commits yet.' },
  changes: { ru: 'Изменений с последнего коммита: +{add} −{del}', en: 'Changes since the last commit: +{add} −{del}' },
  clean: { ru: 'Рабочая копия совпадает с последним коммитом.', en: 'The working copy equals the last commit.' },
  autoCommit: { ru: 'Сохранение', en: 'Save' },
  autoVersion: { ru: 'Автосохранение', en: 'Autosave' },
  untracked: { ru: 'Коммитов нет, весь код не отслеживается.', en: 'No commits, all the code is untracked.' },
  diff: { ru: 'Сравнить', en: 'Compare' },
  restore: { ru: 'Вернуть', en: 'Restore' },
  restored: { ru: 'Код возвращён к коммиту {id}.', en: 'The code is restored to commit {id}.' },
  copyPatch: { ru: 'Скопировать diff', en: 'Copy the diff' },
  patchCopied: { ru: 'Diff скопирован в буфер обмена.', en: 'The diff is copied to the clipboard.' },
  patchFailed: { ru: 'Не удалось скопировать diff.', en: 'The diff could not be copied.' },
  about: {
    ru: 'Выполняет команды над открытым кодом по готовым правилам, это не нейросеть. Выбрать нотацию или разобрать диаграмму подробно: «Эксперт». Сравнить варианты по критериям: «Решения».',
    en: 'Runs commands on the open code by fixed rules, it is not a neural network. To choose a notation or review a diagram in detail use Expert. To compare options by criteria use Decisions.',
  },
  ask: { ru: 'Спросите помощника', en: 'Ask the assistant' },
  send: { ru: 'Отправить', en: 'Send' },
  fix: { ru: 'Исправить ошибки', en: 'Fix errors' },
  explain: { ru: 'Объяснить диаграмму', en: 'Explain the diagram' },
  format: { ru: 'Форматировать', en: 'Format' },
  fixPrompt: { ru: 'исправь ошибки', en: 'fix errors' },
  explainPrompt: { ru: 'объясни диаграмму', en: 'explain the diagram' },
  formatPrompt: { ru: 'форматируй код', en: 'format the code' },
  you: { ru: 'Вы', en: 'You' },
  helper: { ru: 'Помощник', en: 'Assistant' },
  output: { ru: 'Вывод', en: 'Output' },
  versions: { ru: 'Версии', en: 'Versions' },
  run: { ru: 'Запуск: {status}', en: 'Run: {status}' },
  noOutput: { ru: 'Запусков пока не было.', en: 'No runs yet.' },
};

const STORAGE_KEY = 'git-commits';
export const AUTO_VERSION_MS = 5 * 60 * 1000;
// The versions of all projects are one list in the storage; each has the slot of its project, and all together are bounded.
const ALL_COMMITS = 500;
const VIEWS = ['search', 'git', 'ai'];
const DRAWER_VIEWS = ['search', 'git'];

// The panels of the activity bar and the tabs under the code: search and replace, local Git history, the offline assistant, the run output.
export const initEditorTools = ({ root = document, storage, now = () => Date.now(), clipboard = root.defaultView.navigator.clipboard } = {}) => {
  const page = root.querySelector('.app-page--editor');
  const codeLines = page?.querySelector('.code__lines');
  if (!codeLines) return null;
  const lang = pageLanguage(root);
  const t = (key, params = {}) => TEXTS[key][lang].replace(/\{(\w+)\}/g, (_, name) => params[name]);
  const el = (tag, className, text) => {
    const node = root.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const button = (text, className = 'button button--ghost') => {
    const node = el('button', className, text);
    node.type = 'button';
    return node;
  };
  const input = (placeholder, label) => {
    const node = el('input', 'editor-tools__input');
    node.type = 'text';
    node.placeholder = placeholder;
    node.setAttribute('aria-label', label);
    return node;
  };
  const code = () => readCode(codeLines);
  const write = (text) => {
    showCode(root, codeLines, text);
    page.dispatchEvent(new root.defaultView.CustomEvent('dslkit:run', { bubbles: true }));
  };
  const status = el('p', 'editor-tools__status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  const say = (text) => {
    status.textContent = text;
    return text;
  };
  // The results of actions (a version, a restore, a copy, a replace) are also shown as toasts; the live count of the search is not.
  const tell = (text) => {
    notify(root, text);
    return say(text);
  };

  const loadCommits = () => {
    const saved = storage.get(scopedKey(storage, STORAGE_KEY), []);
    // A damaged value, or an entry of a wrong shape, is dropped instead of breaking the panel.
    const sound = (item) =>
      item !== null && typeof item === 'object' && ['id', 'message', 'text'].every((field) => typeof item[field] === 'string') && Number.isFinite(item.at);
    return Array.isArray(saved) ? saved.filter(sound) : [];
  };
  let all = loadCommits();
  // The address says what is open: a saved project, a template, or a diagram that is not saved yet.
  const slotNow = () => {
    const params = new root.defaultView.URLSearchParams(root.defaultView.location.search);
    return params.has('p') ? `p:${params.get('p')}` : params.has('tpl') ? `tpl:${params.get('tpl')}` : 'new';
  };
  // Versions kept before they had a slot belong to no known project: only a new diagram shows them.
  const slotOf = (item) => item.slot ?? 'new';
  const fresh = new Set();
  const commits = () => {
    const slot = slotNow();
    // The new diagram of this page became a project: the versions made here go with it.
    if (slot !== 'new' && fresh.size > 0) {
      all = all.map((item) => (fresh.has(item.id) ? { ...item, slot } : item));
      fresh.clear();
      storage.set(scopedKey(storage, STORAGE_KEY), all);
    }
    return all.filter((item) => slotOf(item) === slot);
  };
  // Keeps the versions of the open project; false when the browser refused the write.
  const keep = (mine) => {
    const slot = slotNow();
    const before = new Set(commits().map((item) => item.id));
    const added = mine.filter((item) => !before.has(item.id)).map((item) => item.id);
    const others = all.filter((item) => slotOf(item) !== slot);
    const next = [...mine.map((item) => ({ ...item, slot })), ...others].slice(0, ALL_COMMITS);
    if (!storage.set(scopedKey(storage, STORAGE_KEY), next)) return false;
    all = next;
    if (slot === 'new') added.forEach((id) => fresh.add(id));
    return true;
  };

  // ----- search and replace
  const searchView = el('section', 'editor-tools__view');
  const findBox = input(t('find'), t('find'));
  const replaceBox = input(t('replace'), t('replace'));
  const caseLabel = el('label', 'editor-tools__check');
  const caseBox = el('input');
  caseBox.type = 'checkbox';
  caseLabel.append(caseBox, ` ${t('matchCase')}`);
  const replaceButton = button(t('replaceAll'));
  const results = el('ul', 'editor-tools__list');
  const search = () => {
    const matches = searchLines(code(), findBox.value, caseBox.checked);
    results.replaceChildren(
      ...matches.map((match) => {
        const item = el('li');
        const go = button(`${t('line', match)}: ${match.text.trim()}`, 'button button--ghost editor-tools__hit');
        go.dataset.line = String(match.line);
        item.append(go);
        return item;
      }),
    );
    return say(t('found', { n: matches.length }));
  };
  findBox.addEventListener('input', search);
  caseBox.addEventListener('change', search);
  // A result of an older text may point at a line that is gone: nothing is marked then.
  results.addEventListener('click', (event) => {
    const hit = event.target.closest('[data-line]');
    if (!hit) return;
    revealLine(codeLines, Number(hit.dataset.line));
  });
  // A run means the code changed: the list of an open search follows it.
  page.addEventListener('dslkit:run', () => {
    if (findBox.value !== '') search();
  });
  replaceButton.addEventListener('click', () => {
    const done = replaceAll(code(), findBox.value, replaceBox.value, caseBox.checked);
    if (done.count > 0) write(done.text);
    search();
    return tell(t('replaced', { n: done.count }));
  });
  searchView.append(findBox, caseLabel, replaceBox, replaceButton, results);

  // ----- local Git
  const gitView = el('section', 'editor-tools__view');
  const messageBox = input(t('message'), t('message'));
  const commitButton = button(t('commit'), 'button button--primary');
  const patchButton = button(t('copyPatch'));
  const summary = button('', 'editor-tools__summary');
  summary.setAttribute('aria-haspopup', 'true');
  const log = el('ul', 'editor-tools__list editor-tools__log');
  const editorPanel = page.querySelector('.editor-panel');
  const diffView = createDiffView({
    root,
    lang,
    versions: commits,
    current: code,
    revert: (entry) => {
      write(entry.text);
      renderLog();
      tell(t('restored', { id: entry.id }));
    },
    onClose: () => editorPanel.classList.remove('editor-panel--diff'),
  });
  editorPanel?.append(diffView.node);
  const compare = (id) => {
    open(null);
    editorPanel.classList.add('editor-panel--diff');
    const reachable = buttons.filter((node) => node.dataset.panel === 'git' && node.offsetParent)[0] ?? page.querySelector('.code__input');
    return diffView.open(id, reachable);
  };
  const showSummary = () => {
    const mine = commits();
    if (mine.length === 0) summary.textContent = t('untracked');
    else {
      const { add, del } = countChanges(diffLines(mine[0].text, code()));
      summary.textContent = add + del === 0 ? t('clean') : t('changes', { add, del });
    }
    const branch = page.querySelector('.editor-status__branch');
    if (branch) branch.lastChild.textContent = mine.length > 0 && summary.textContent !== t('clean') ? ' main*' : ' main';
  };
  const renderLog = () => {
    const rows = commits().map((commit) => {
      const item = el('li', 'editor-tools__commit');
      item.dataset.id = commit.id;
      const title = el('span', 'editor-tools__commit-title', `${commit.id} ${commit.message}`);
      const time = el('time', 'editor-tools__commit-time', formatDateTime(commit.at, lang));
      const compareButton = button(t('diff'));
      compareButton.dataset.act = 'diff';
      const back = button(t('restore'));
      back.dataset.act = 'restore';
      item.append(title, time, compareButton, back);
      return item;
    });
    log.replaceChildren(...(rows.length > 0 ? rows : [el('li', 'editor-tools__empty', t('empty'))]));
    showSummary();
  };
  const commit = () => {
    const result = addCommit(commits(), code(), messageBox.value, now());
    if (!result.added) return tell(t('unchanged'));
    if (!keep(result.commits)) return tell(t('full'));
    messageBox.value = '';
    renderLog();
    return tell(t('committed', { id: result.commits[0].id }));
  };
  commitButton.addEventListener('click', commit);
  // Every explicit save (the Save button, Ctrl+S) also leaves a version, so the history of a work is not empty.
  page.addEventListener('dslkit:save', () => {
    const result = addCommit(commits(), code(), t('autoCommit'), now());
    if (!result.added) return;
    keep(result.commits);
    renderLog();
  });
  // The autosave keeps a version at most once in a few minutes, so the history shows the work and is not flooded with every pause.
  let lastAuto = -Infinity;
  page.addEventListener('dslkit:autosaved', () => {
    if (now() - lastAuto < AUTO_VERSION_MS) return;
    const result = addCommit(commits(), code(), t('autoVersion'), now());
    if (!result.added) return;
    lastAuto = now();
    keep(result.commits);
    renderLog();
  });
  log.addEventListener('click', (event) => {
    const target = event.target.closest('[data-act]');
    const entry = target && commits().find((item) => item.id === target.closest('li').dataset.id);
    if (!entry) return;
    if (target.dataset.act === 'diff') {
      compare(entry.id);
      return;
    }
    write(entry.text);
    renderLog();
    tell(t('restored', { id: entry.id }));
  });
  summary.addEventListener('click', () => {
    const [last] = commits();
    if (last) compare(last.id);
  });
  page.addEventListener('dslkit:run', () => diffView.refresh());
  patchButton.addEventListener('click', async () => {
    try {
      await clipboard.writeText(diffText(diffLines(commits()[0]?.text ?? '', code())));
      tell(t('patchCopied'));
    } catch {
      tell(t('patchFailed'));
    }
  });
  gitView.append(messageBox, commitButton, patchButton, summary, log);

  // ----- the assistant
  const aiView = el('section', 'editor-tools__view');
  const chat = el('ol', 'editor-tools__chat');
  const askBox = input(t('ask'), t('ask'));
  const sendButton = button(t('send'), 'button button--primary');
  const quick = [
    ['fix', 'fixPrompt'],
    ['explain', 'explainPrompt'],
    ['format', 'formatPrompt'],
  ].map(([label, prompt]) => {
    const node = button(t(label));
    node.dataset.prompt = t(prompt);
    return node;
  });
  const message = (who, text) => {
    const item = el('li', `editor-tools__message editor-tools__message--${who === t('you') ? 'user' : 'bot'}`);
    item.append(el('strong', '', `${who}: `), root.createTextNode(text));
    chat.append(item);
    item.scrollIntoView?.({ block: 'nearest' });
  };
  const ask = (prompt) => {
    if (prompt.trim() === '') return null;
    message(t('you'), prompt);
    const answer = assistant(prompt, code(), lang);
    if (answer.code !== undefined) write(answer.code);
    message(t('helper'), answer.text);
    askBox.value = '';
    return answer;
  };
  sendButton.addEventListener('click', () => ask(askBox.value));
  askBox.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') ask(askBox.value);
  });
  quick.forEach((node) => node.addEventListener('click', () => ask(node.dataset.prompt)));
  aiView.append(el('p', 'editor-tools__about', t('about')), chat, askBox, sendButton, ...quick);
  message(t('helper'), assistant('?', '', lang).text);

  // ----- the drawer with the three views
  const drawer = el('aside', 'editor-tools');
  drawer.hidden = true;
  const heading = el('h2', 'editor-tools__heading');
  const closeButton = button(t('close'), 'button button--icon editor-tools__close');
  closeButton.setAttribute('aria-label', t('close'));
  closeButton.textContent = '×';
  const views = { search: searchView, git: gitView };
  drawer.append(el('div', 'editor-tools__head'), status);
  drawer.firstChild.append(heading, closeButton);
  drawer.insertBefore(searchView, status);
  drawer.insertBefore(gitView, status);
  page.append(drawer);
  const buttons = [...page.querySelectorAll('[data-panel]')].filter((node) => VIEWS.includes(node.dataset.panel));
  let current = null;
  // The assistant lives in the panel under the code, next to the problems and the output; the drawer holds search and Git.
  const open = (name) => {
    current = name;
    drawer.hidden = name === null || name === 'ai';
    DRAWER_VIEWS.forEach((view) => (views[view].hidden = view !== name));
    buttons.forEach((node) => node.setAttribute('aria-pressed', String(node.dataset.panel === name)));
    if (name === 'ai') {
      tabs.filter((node) => node.dataset.problemsTab === 'ai').forEach((node) => node.click());
      selectTab('ai');
      askBox.focus();
      return name;
    }
    if (currentTab === 'ai') selectTab('problems');
    if (name === null) return null;
    heading.textContent = t(name);
    if (name === 'search') {
      findBox.focus();
      search();
    } else {
      renderLog();
      say('');
    }
    return name;
  };
  buttons.forEach((node) => node.addEventListener('click', () => open(current === node.dataset.panel ? null : node.dataset.panel)));
  closeButton.addEventListener('click', () => open(null));
  // The explorer takes the same place as the drawer, so opening it closes the drawer.
  page.querySelectorAll('[data-panel="files"]').forEach((node) => node.addEventListener('click', () => open(null)));
  drawer.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') open(null);
  });
  page.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && (event.code === 'KeyF' || event.key.toLowerCase() === 'f')) {
      event.preventDefault();
      open('search');
    }
  });

  // ----- the tabs under the code: problems, assistant, output, versions
  const panel = page.querySelector('.problems');
  const tabs = [...page.querySelectorAll('[data-problems-tab]')];
  const outputList = el('ul', 'editor-tools__list problems__extra');
  const versionsList = el('ul', 'editor-tools__list problems__extra');
  aiView.hidden = true;
  panel?.append(aiView);
  const expert = createExpertPanel({ root, lang, storage, getCode: code, showLine: revealLine.bind(null, codeLines) });
  // The canvas shows where the tokens of the simulation are: the nodes that hold them and the node that fired last.
  const markTokens = (holders, last) =>
    page.querySelectorAll('.notation__node').forEach((node) => {
      node.classList.toggle('notation__node--token', holders.includes(node.dataset.id));
      node.classList.toggle('notation__node--fired', node.dataset.id === last);
    });
  const model = createModelPanel({ root, lang, getCode: code, getVersions: commits, showLine: revealLine.bind(null, codeLines), highlight: markTokens });
  const extra = { output: outputList, versions: versionsList, ai: aiView, expert: expert.node, model: model.node };
  let currentTab = 'problems';
  Object.values(extra).forEach((node) => {
    node.hidden = true;
    panel?.append(node);
  });
  const lines = [];
  const showOutput = () => outputList.replaceChildren(...(lines.length > 0 ? lines : [el('li', 'editor-tools__empty', t('noOutput'))]));
  // A project that lives on the server also shows the versions the server keeps: list, comparison of two, restore.
  let serverVersions = null;
  const showServerVersions = () => {
    const user = currentUser(storage);
    const view = root.defaultView;
    const localId = new view.URLSearchParams(view.location.search).get('p');
    const serverId = isServerUser(user) && localId ? storage.get(`server.map.${user.id}`, {})?.[localId]?.id : null;
    if (typeof serverId !== 'string') return;
    const api = createServerApi({ storage, fetchImpl: view.fetch?.bind(view), base: resolveBase(view), expectedUserId: user.id.slice(SERVER_PREFIX.length) });
    serverVersions = createServerVersions({
      root,
      lang,
      api,
      serverId,
      getCode: code,
      setCode: (text) => {
        write(text);
        renderLog();
      },
      notify: tell,
      editorPanel,
    });
    versionsList.after(serverVersions.node);
    serverVersions.refresh();
  };
  const showVersions = () => {
    if (serverVersions) serverVersions.refresh();
    else showServerVersions();
    versionsList.replaceChildren(
      ...(commits().length > 0 ? commits() : [{ id: '', message: t('empty') }]).map((entry) =>
        el('li', 'editor-tools__empty', `${entry.id} ${entry.message}`.trim()),
      ),
    );
  };
  const selectTab = (name) => {
    currentTab = name;
    page.dataset.tab = name;
    buttons.filter((node) => node.dataset.panel === 'ai').forEach((node) => node.setAttribute('aria-pressed', String(name === 'ai')));
    tabs.forEach((node) => {
      const active = node.dataset.problemsTab === name;
      node.setAttribute('aria-pressed', String(active));
      node.classList.toggle('problems__tab--active', active);
    });
    panel?.querySelectorAll('.problems__list, .problems__status').forEach((node) => (node.hidden = name !== 'problems'));
    Object.entries(extra).forEach(([key, node]) => (node.hidden = key !== name));
    if (serverVersions) serverVersions.node.hidden = name !== 'versions';
    if (name === 'output') showOutput();
    if (name === 'versions') showVersions();
    if (name === 'expert') expert.refresh();
    if (name === 'model') model.refresh();
    if (name === 'ai' && current !== 'ai') {
      current = 'ai';
      askBox.focus();
    }
    return name;
  };
  tabs.forEach((node) => node.addEventListener('click', () => selectTab(node.dataset.problemsTab)));
  page.addEventListener('dslkit:run', () => {
    setTimeout(() => {
      const text = page.querySelector('.problems__status')?.textContent ?? '';
      lines.unshift(el('li', '', `${formatTime(now(), lang)} ${t('run', { status: text })}`));
      lines.length = Math.min(lines.length, 50);
      if (!outputList.hidden) showOutput();
    }, 0);
  });

  // The Fix button of a problem repairs the code with the same rules as the assistant.
  panel?.addEventListener('click', (event) => {
    if (!event.target.closest('.problems__item .button')) return;
    selectTab('ai');
    ask(t('fixPrompt'));
  });

  // The notation button of the menu leads to the list of notations: the explorer opens and the choice gets the focus.
  page.querySelectorAll('[data-notation-label]').forEach((node) =>
    node.addEventListener('click', () => {
      page.querySelector('.editor-sidebar')?.classList.add('editor-sidebar--open');
      page.querySelector('[data-notation-select]')?.focus();
    }),
  );

  renderLog();
  return { open, selectTab, commit, ask, commits, current: () => current };
};
