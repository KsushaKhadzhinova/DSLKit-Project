import { createDiffView } from './diff-view.js';
import { formatDateTime } from '../utils/lang.js';

const TEXTS = {
  title: { ru: 'Версии на сервере', en: 'Versions on the server' },
  loading: { ru: 'Загрузка версий…', en: 'Loading versions…' },
  empty: { ru: 'На сервере пока нет версий.', en: 'There are no versions on the server yet.' },
  failed: { ru: 'Не удалось получить версии с сервера.', en: 'The versions could not be loaded from the server.' },
  offline: { ru: 'Нет связи с сервером.', en: 'No connection to the server.' },
  compare: { ru: 'Сравнить две версии', en: 'Compare two versions' },
  with: { ru: 'Сравнить с текущим кодом', en: 'Compare with the current code' },
  restore: { ru: 'Восстановить', en: 'Restore' },
  restored: { ru: 'Код возвращён к версии {rev} с сервера.', en: 'The code is restored to server version {rev}.' },
  pick: { ru: 'Отметьте две версии', en: 'Tick two versions' },
  mark: { ru: 'Выбрать для сравнения версию {rev}', en: 'Pick version {rev} for comparison' },
  version: { ru: 'Версия {rev}', en: 'Version {rev}' },
};

const fill = (text, params = {}) => text.replace(/\{(\w+)\}/g, (_, name) => params[name]);

// The versions of an open project that the server keeps: the list, the comparison of two of them (through the diff view) and the restore.
export const createServerVersions = ({ root, lang, api, serverId, getCode, setCode, notify = (text) => void text, editorPanel = null }) => {
  const t = (key, params) => fill(TEXTS[key][lang], params);
  const el = (tag, className, text) => {
    const node = root.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const node = el('section', 'server-versions');
  node.setAttribute('aria-label', t('title'));
  const status = el('p', 'editor-tools__empty', '');
  status.setAttribute('role', 'status');
  const list = el('ul', 'editor-tools__list');
  const compareButton = el('button', 'button button--ghost', t('compare'));
  compareButton.type = 'button';
  compareButton.disabled = true;
  compareButton.title = t('pick');
  node.append(el('h3', 'server-versions__title', t('title')), status, list, compareButton);

  let items = [];
  let picked = [];
  let target = null;
  const texts = new Map();
  const entry = (row) => ({ id: String(row.rev), message: row.title ?? '', at: Date.parse(row.createdAt) || 0, text: texts.get(row.rev) ?? '' });
  const diffView = createDiffView({
    root,
    lang,
    versions: () => items.map(entry),
    current: () => target ?? getCode(),
    revert: (row) => restore(Number(row.id)),
    onClose: () => {
      target = null;
      editorPanel?.classList.remove('editor-panel--diff');
    },
  });
  editorPanel?.append(diffView.node);

  const load = async (rev) => {
    if (texts.has(rev)) return true;
    const result = await api.version(serverId, rev);
    if (!result.ok) return false;
    texts.set(rev, result.version.source);
    return true;
  };
  const fail = (result) => {
    status.textContent = t(result.error === 'offline' ? 'offline' : 'failed');
    return false;
  };
  async function restore(rev) {
    if (!(await load(rev))) return fail({});
    setCode(texts.get(rev));
    notify(t('restored', { rev }));
    return true;
  }
  const open = async (revs, withCurrent) => {
    const ok = (await Promise.all(revs.map(load))).every(Boolean);
    if (!ok) return fail({});
    editorPanel?.classList.add('editor-panel--diff');
    target = withCurrent ? null : texts.get(revs[1]);
    return diffView.open(String(revs[0]), null);
  };
  const render = () => {
    compareButton.disabled = picked.length !== 2;
    list.replaceChildren(
      ...items.map((row) => {
        const item = el('li', 'editor-tools__commit');
        item.dataset.rev = String(row.rev);
        const box = el('input');
        box.type = 'checkbox';
        box.checked = picked.includes(row.rev);
        box.setAttribute('aria-label', t('mark', { rev: row.rev }));
        box.addEventListener('change', () => {
          picked = box.checked ? [...picked, row.rev].slice(-2) : picked.filter((rev) => rev !== row.rev);
          render();
        });
        const title = el('span', 'editor-tools__commit-title', `${t('version', { rev: row.rev })} ${row.title ?? ''}`.trim());
        const time = el('time', 'editor-tools__commit-time', formatDateTime(Date.parse(row.createdAt) || 0, lang));
        const against = el('button', 'button button--ghost', t('with'));
        against.type = 'button';
        against.dataset.act = 'diff';
        against.addEventListener('click', () => open([row.rev], true));
        const back = el('button', 'button button--ghost', t('restore'));
        back.type = 'button';
        back.dataset.act = 'restore';
        back.addEventListener('click', () => restore(row.rev));
        item.append(box, title, time, against, back);
        return item;
      }),
    );
  };
  compareButton.addEventListener('click', () => {
    const [older, newer] = [...picked].sort((a, b) => a - b);
    return open([older, newer], false);
  });

  // Reads the list again; the server keeps the newest versions first.
  const refresh = async () => {
    status.textContent = t('loading');
    const result = await api.versions(serverId);
    if (!result.ok) return fail(result);
    items = result.items;
    picked = picked.filter((rev) => items.some((row) => row.rev === rev));
    status.textContent = items.length === 0 ? t('empty') : '';
    render();
    return true;
  };
  return { node, refresh, restore, diffView };
};
