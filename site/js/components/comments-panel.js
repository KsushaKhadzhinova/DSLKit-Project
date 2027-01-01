import { createServerApi, resolveBase } from '../storage/server-api.js';
import { currentUser, isServerUser, SERVER_PREFIX } from '../storage/accounts.js';
import { pageLanguage, pick } from '../utils/lang.js';

const SVG = 'http://www.w3.org/2000/svg';
const NODE = '.notation__node[data-id]';
const MAX = 2000;

export const TEXTS = {
  title: { ru: 'Комментарии', en: 'Comments' },
  close: { ru: 'Закрыть', en: 'Close' },
  whole: { ru: 'Вся диаграмма', en: 'Whole diagram' },
  element: { ru: 'Элемент {id}', en: 'Element {id}' },
  placeholder: { ru: 'Новый комментарий', en: 'New comment' },
  reply: { ru: 'Ответить', en: 'Reply' },
  replyLabel: { ru: 'Ответ в ветке', en: 'Reply in the thread' },
  send: { ru: 'Отправить', en: 'Send' },
  resolve: { ru: 'Решено', en: 'Resolve' },
  reopen: { ru: 'Открыть снова', en: 'Reopen' },
  remove: { ru: 'Удалить', en: 'Delete' },
  resolved: { ru: 'решено', en: 'resolved' },
  showResolved: { ru: 'Показывать решённые', en: 'Show resolved' },
  forPicked: { ru: 'К выбранному элементу: {id}', en: 'On the selected element: {id}' },
  forWhole: { ru: 'К диаграмме целиком (выберите элемент, чтобы привязать)', en: 'On the whole diagram (select an element to attach it)' },
  empty: { ru: 'Комментариев пока нет.', en: 'No comments yet.' },
  loading: { ru: 'Загрузка…', en: 'Loading…' },
  readOnly: { ru: 'Читатель может только читать комментарии.', en: 'A viewer can only read the comments.' },
  needAccount: { ru: 'Комментарии доступны в аккаунте на сервере: войдите.', en: 'Comments need an account on the server: sign in.' },
  notSynced: { ru: 'Проект ещё не на сервере. Дождитесь синхронизации.', en: 'The project is not on the server yet. Wait for the sync.' },
  offline: { ru: 'Нет связи с сервером. Повторите позже.', en: 'The server is not reachable. Try again later.' },
  failed: { ru: 'Не получилось. Повторите позже.', en: 'It did not work. Try again later.' },
  needText: { ru: 'Введите текст комментария.', en: 'Enter the comment text.' },
  limit: { ru: 'Достигнут лимит комментариев проекта.', en: 'The comment limit of the project is reached.' },
  markerLabel: { ru: 'Комментарии к элементу {id}: {count}', en: 'Comments on element {id}: {count}' },
  added: { ru: 'Комментарий добавлен.', en: 'Comment added.' },
};

const el = (doc, tag, props = {}, ...children) => {
  const node = doc.createElement(tag);
  Object.entries(props).forEach(([key, value]) => (key === 'text' ? (node.textContent = value) : node.setAttribute(key, value)));
  node.append(...children);
  return node;
};

export const messageFor = (result, t) => {
  if (result.error === 'offline') return t('offline');
  if (result.error === 'validation_failed') return t('needText');
  return result.error === 'comments_limit' ? t('limit') : t('failed');
};

// Threads: the first comments in order, each with its replies.
export const toThreads = (items) => {
  const roots = items.filter((c) => c.parentId === null);
  return roots.map((root) => ({ root, replies: items.filter((c) => c.parentId === root.id) }));
};

const openApi = (root, storage) => {
  const user = currentUser(storage);
  if (!isServerUser(user)) return { user: null, api: null };
  const view = root.defaultView;
  const api = createServerApi({ storage, fetchImpl: view.fetch?.bind(view), base: resolveBase(view), expectedUserId: user.id.slice(SERVER_PREFIX.length) });
  return { user, api };
};

const button = (root, label, onClick) => {
  const node = el(root, 'button', { type: 'button', class: 'button button--ghost', text: label });
  node.addEventListener('click', onClick);
  return node;
};

const when = (iso, lang) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString(lang === 'en' ? 'en-GB' : 'ru-RU', { dateStyle: 'short', timeStyle: 'short' });
};

// One marker on a block: the number of the threads tied to it; it opens the panel at the first of them.
const markerFor = (root, node, list, t, show) => {
  const open = list.filter((c) => !c.resolved).length;
  const box = node.getBBox?.() ?? { x: 0, y: 0, width: 0 };
  const marker = root.createElementNS(SVG, 'g');
  marker.setAttribute('class', open === 0 ? 'comment-marker comment-marker--resolved' : 'comment-marker');
  marker.setAttribute('transform', `translate(${box.x + box.width}, ${box.y})`);
  marker.setAttribute('tabindex', '0');
  marker.setAttribute('role', 'button');
  marker.setAttribute('aria-label', t('markerLabel', { id: node.dataset.id, count: String(list.length) }));
  const circle = root.createElementNS(SVG, 'circle');
  circle.setAttribute('r', '9');
  const label = root.createElementNS(SVG, 'text');
  label.setAttribute('text-anchor', 'middle');
  label.setAttribute('dy', '4');
  label.textContent = String(list.length);
  marker.append(circle, label);
  const go = (event) => {
    event.stopPropagation();
    show(list[0].id);
  };
  marker.addEventListener('pointerdown', (event) => event.stopPropagation());
  marker.addEventListener('click', go);
  marker.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      go(event);
    }
  });
  return marker;
};

const drawMarkers = (root, remote, items, t, show) => {
  remote.querySelectorAll('.comment-marker').forEach((node) => node.remove());
  const byElement = new Map();
  for (const { root: first } of toThreads(items)) {
    if (first.elementId === null) continue;
    byElement.set(first.elementId, [...(byElement.get(first.elementId) ?? []), first]);
  }
  for (const node of /** @type {any[]} */ ([...remote.querySelectorAll(NODE)])) {
    const list = byElement.get(node.dataset.id);
    if (list) node.append(markerFor(root, node, list, t, show));
  }
};

// The list of threads and the forms; `ctx` holds what the panel knows: state, picked element, filter and the thread to focus.
const createView = (ctx) => {
  const { root, lang, t } = ctx;
  const say = (text) => {
    const status = ctx.body.querySelector('.comments__status');
    if (status) status.textContent = text;
  };
  const act = async (promise) => {
    const result = await promise;
    if (result.ok) await ctx.load();
    else say(messageFor(result, t));
  };
  const form = ({ label, parentId, submitLabel }) => {
    const area = el(root, 'textarea', { 'aria-label': label, maxlength: String(MAX), rows: '2', required: '' });
    const send = el(root, 'button', { type: 'submit', class: 'button button--primary', text: submitLabel });
    const node = el(root, 'form', { class: 'comments__form', novalidate: '' }, area, send);
    node.addEventListener('submit', async (event) => {
      event.preventDefault();
      const text = area.value.trim();
      if (text === '') return say(t('needText'));
      const { api, id } = ctx.state;
      const result = await api.addComment(id, { body: text, elementId: parentId ? undefined : (ctx.picked ?? undefined), parentId, language: lang });
      if (!result.ok) return say(messageFor(result, t));
      ctx.focusId = parentId ?? result.comment.id;
      await ctx.load();
      return say(t('added'));
    });
    return node;
  };
  const entry = (c, own) => {
    const actions = own ? [button(root, t('remove'), () => act(ctx.state.api.deleteComment(ctx.state.id, c.id)))] : [];
    return el(
      root,
      'li',
      { class: 'comments__item' },
      el(root, 'p', { class: 'comments__meta', text: `${c.author.displayName} · ${when(c.createdAt, lang)}` }),
      el(root, 'p', { class: 'comments__text', text: c.body }),
      ...actions,
    );
  };
  const thread = ({ root: first, replies }) => {
    const { state } = ctx;
    const title = first.elementId === null ? t('whole') : t('element', { id: first.elementId });
    const item = entry(first, first.author.id === state.me);
    item.classList.toggle('comments__item--resolved', first.resolved);
    item.id = `comment-${first.id}`;
    item.prepend(el(root, 'h3', { class: 'comments__where', text: first.resolved ? `${title} · ${t('resolved')}` : title }));
    if (replies.length) item.append(el(root, 'ul', { class: 'comments__replies' }, ...replies.map((r) => entry(r, r.author.id === state.me))));
    if (state.canComment) {
      item.append(
        button(root, first.resolved ? t('reopen') : t('resolve'), () => act(state.api.updateComment(state.id, first.id, { resolved: !first.resolved }))),
      );
      item.append(form({ label: t('replyLabel'), parentId: first.id, submitLabel: t('reply') }));
    }
    return item;
  };
  const render = () => {
    const threads = toThreads(ctx.state.items).filter((th) => ctx.showResolved || !th.root.resolved || th.root.id === ctx.focusId);
    const toggle = el(root, 'input', { type: 'checkbox', id: 'comments-resolved' });
    toggle.checked = ctx.showResolved;
    toggle.addEventListener('change', () => {
      ctx.showResolved = toggle.checked;
      render();
    });
    const target = ctx.picked === null ? t('forWhole') : t('forPicked', { id: ctx.picked });
    const writing = [el(root, 'p', { class: 'comments__note', text: target }), form({ label: t('placeholder'), parentId: undefined, submitLabel: t('send') })];
    ctx.body.replaceChildren(
      el(root, 'div', { class: 'comments__filter' }, toggle, el(root, 'label', { for: 'comments-resolved', text: t('showResolved') })),
      threads.length ? el(root, 'ul', { class: 'comments__list' }, ...threads.map(thread)) : el(root, 'p', { class: 'comments__note', text: t('empty') }),
      ...(ctx.state.canComment ? writing : [el(root, 'p', { class: 'comments__note', text: t('readOnly') })]),
      el(root, 'p', { class: 'comments__status', role: 'status', 'aria-live': 'polite' }),
    );
    ctx.markers();
    const found = /** @type {HTMLElement | null} */ (ctx.focusId ? ctx.body.querySelector(`#comment-${ctx.focusId}`) : null);
    found?.setAttribute('tabindex', '-1');
    found?.focus();
    ctx.focusId = null;
  };
  return render;
};

/** Comments of the canvas: a panel with threads and markers at the elements they are tied to.
 * @param {{ root?: Document, storage?: any, connect?: typeof openApi }} [options] */
export const initCommentsPanel = ({ root = document, storage, connect = openApi } = {}) => {
  const opener = /** @type {HTMLElement | null} */ (root.querySelector('[data-action="comments"]'));
  if (!opener) return null;
  const page = root.querySelector('.app-page--editor') ?? root.body;
  const remote = root.querySelector('.canvas__remote');
  const lang = pageLanguage(root);
  const t = (key, vars) => pick(TEXTS[key], lang, vars);
  /** @type {any} */
  const ctx = { root, lang, t, panel: null, body: null, state: null, picked: null, showResolved: false, focusId: null };
  ctx.markers = () => remote && ctx.state && drawMarkers(root, remote, ctx.state.items, t, show);
  ctx.load = async () => {
    const result = await ctx.state.api.comments(ctx.state.id);
    if (!result.ok) return note(messageFor(result, t));
    ctx.state = { ...ctx.state, items: result.items, canComment: result.canComment };
    return render();
  };
  const render = createView(ctx);
  const note = (text) => ctx.body.replaceChildren(el(root, 'p', { class: 'comments__note', text }));

  const close = () => {
    ctx.panel.hidden = true;
    opener.setAttribute('aria-expanded', 'false');
    opener.focus();
  };
  // A marker was used: the panel opens (or stays) at the thread of that marker.
  const show = (id) => {
    ctx.focusId = id;
    if (ctx.panel.hidden) opener.click();
    else render();
  };

  const build = () => {
    const closeButton = el(root, 'button', { type: 'button', class: 'button button--ghost comments__close', 'aria-label': t('close'), text: '×' });
    ctx.body = el(root, 'div', { class: 'comments__body' });
    ctx.panel = el(
      root,
      'aside',
      { class: 'comments', id: 'comments-panel', 'aria-labelledby': 'comments-title', hidden: '' },
      el(root, 'div', { class: 'comments__head' }, el(root, 'h2', { id: 'comments-title', text: t('title') }), closeButton),
      ctx.body,
    );
    closeButton.addEventListener('click', close);
    ctx.panel.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') close();
    });
    root.body.append(ctx.panel);
    opener.setAttribute('aria-controls', 'comments-panel');
  };

  // The server project of the page; a problem key when the page is for a guest or the project is not synced.
  const resolve = () => {
    const { user, api } = connect(root, storage);
    if (!user) return { problem: 'needAccount' };
    const localId = new root.defaultView.URLSearchParams(root.defaultView.location.search).get('p');
    const id = storage.get(`server.map.${user.id}`, {})?.[localId]?.id;
    return typeof id === 'string' ? { api, id, me: user.id.slice(SERVER_PREFIX.length) } : { problem: 'notSynced' };
  };

  opener.addEventListener('click', async () => {
    if (!ctx.panel) build();
    if (!ctx.panel.hidden && ctx.focusId === null) return close();
    ctx.panel.hidden = false;
    opener.setAttribute('aria-expanded', 'true');
    const found = resolve();
    if (found.problem) return note(t(found.problem));
    ctx.state = { ...found, items: [], canComment: false };
    note(t('loading'));
    return ctx.load();
  });

  page.addEventListener('dslkit:pick', (event) => {
    ctx.picked = /** @type {CustomEvent} */ (event).detail?.id ?? null;
    if (ctx.state && !ctx.panel.hidden) render();
  });
  // A new drawing replaces the old one: the markers are put on it again.
  if (remote) new root.defaultView.MutationObserver(() => ctx.markers()).observe(remote, { childList: true });
  return { opener };
};
