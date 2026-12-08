import { currentUser, isServerUser, SERVER_PREFIX } from '../storage/accounts.js';
import { createServerApi, resolveBase } from '../storage/server-api.js';
import { pageLanguage, pick } from '../utils/lang.js';

const TEXT = {
  error: { ru: 'Серверные данные недоступны. Повторите попытку или войдите снова.', en: 'Server data is unavailable. Try again or sign in again.' },
  count: { ru: 'Записей: {n}', en: 'Records: {n}' },
};
const DATA = {
  waitlist: ['createdAt', 'name', 'email', 'notation', 'team', 'comment'],
};

export const initServerAdmin = ({ root = document, storage = undefined } = {}) => {
  const panel = root.querySelector('[data-server-admin]');
  if (!panel) return null;
  const user = currentUser(storage);
  if (!isServerUser(user) || user.role !== 'admin') return null;
  const view = root.defaultView;
  const api = createServerApi({ storage, fetchImpl: view.fetch?.bind(view), base: resolveBase(view), expectedUserId: user.id.slice(SERVER_PREFIX.length) });
  const lang = pageLanguage(root);
  panel.removeAttribute('hidden');
  panel.querySelectorAll('[data-admin-list]').forEach((section) => {
    const key = section.getAttribute('data-admin-list');
    const table = section.querySelector('tbody');
    const status = section.querySelector('[role="status"]');
    const refresh = section.querySelector('[data-admin-refresh]');
    const previous = section.querySelector('[data-admin-previous]');
    const next = section.querySelector('[data-admin-next]');
    let page = 1;
    const load = async (target) => {
      refresh.setAttribute('disabled', '');
      previous.setAttribute('disabled', '');
      next.setAttribute('disabled', '');
      const result = await api.adminList(key, target);
      refresh.removeAttribute('disabled');
      if (!result.ok || !Array.isArray(result.data?.items)) {
        table.replaceChildren();
        status.textContent = pick(TEXT.error, lang);
        return;
      }
      const { items, total, pageSize } = result.data;
      page = target;
      const rows = items.map((item) => {
        const row = root.createElement('tr');
        for (const column of DATA[key]) {
          const cell = root.createElement('td');
          cell.textContent = String(item[column]);
          row.append(cell);
        }
        return row;
      });
      table.replaceChildren(...rows);
      status.textContent = pick(TEXT.count, lang, { n: total });
      previous.toggleAttribute('disabled', page <= 1);
      next.toggleAttribute('disabled', page * pageSize >= total);
    };
    refresh.addEventListener('click', () => load(page));
    previous.addEventListener('click', () => load(page - 1));
    next.addEventListener('click', () => load(page + 1));
  });
  return panel;
};
