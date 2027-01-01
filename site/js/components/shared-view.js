import { apiUrl } from '../storage/server-api.js';
import { pageLanguage, pick } from '../utils/lang.js';

const TEXTS = {
  noLink: {
    ru: 'Откройте ссылку, которую вам прислали: без неё диаграмма не показывается.',
    en: 'Open the link you were sent: the diagram is not shown without it.',
  },
  missing: {
    ru: 'Ссылка недействительна: она отозвана, истёк её срок или адрес набран с ошибкой.',
    en: 'The link is not valid: it was revoked, it has expired, or the address has a typo.',
  },
  busy: { ru: 'Слишком много запросов. Подождите несколько минут и повторите.', en: 'Too many requests. Wait a few minutes and try again.' },
  failed: { ru: 'Сервер недоступен. Попробуйте позже.', en: 'The server is not available. Try again later.' },
  meta: { ru: 'Только чтение · автор {name} · ссылка действует до {date}', en: 'Read-only · by {name} · link valid until {date}' },
};

const TOKEN_HASH = /^#token=([\w-]{20,200})$/;

// The read-only page of a public link. The token lives in the URL fragment, so it reaches neither logs nor referrers,
// and is removed from the address bar at once. The answer is shown as text: nothing here edits or saves.
export const initSharedView = ({ root = document, fetchImpl } = {}) => {
  const line = root.querySelector('#shared-message');
  const box = root.querySelector('#shared-project');
  if (!line || !box) return null;
  const view = root.defaultView;
  const lang = pageLanguage(root);
  const text = (key, params) => pick(TEXTS[key], lang, params);
  const token = TOKEN_HASH.exec(view.location.hash)?.[1] ?? null;
  if (token !== null) view.history.replaceState(null, '', `${view.location.pathname}${view.location.search}`);
  if (token === null) {
    line.textContent = text('noLink');
    return { done: Promise.resolve() };
  }
  const send = fetchImpl ?? view.fetch.bind(view);
  const done = (async () => {
    try {
      const res = await send(apiUrl('/api/shared/view', view), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      });
      if (res.status === 404) return void (line.textContent = text('missing'));
      if (res.status === 429) return void (line.textContent = text('busy'));
      if (!res.ok) return void (line.textContent = text('failed'));
      const { project, expiresAt } = await res.json();
      const date = new Date(expiresAt).toISOString().slice(0, 10);
      root.querySelector('#shared-title').textContent = project.title;
      root.querySelector('#shared-notation').textContent = project.notation;
      root.querySelector('#shared-source').textContent = project.source;
      line.textContent = text('meta', { name: project.owner.displayName, date });
      box.hidden = false;
    } catch {
      line.textContent = text('failed');
    }
  })();
  return { done };
};
