import { createServerApi, resolveBase } from '../storage/server-api.js';
import { createMigration, createSync } from '../storage/server-sync.js';
import { createProjectStore } from '../storage/projects.js';
import { isServerUser, SERVER_PREFIX } from '../storage/accounts.js';
import { notify } from './toast.js';
import { pageLanguage, pick } from '../utils/lang.js';

const TEXTS = {
  ended: {
    ru: 'Сессия на сервере закончилась. Войдите снова, чтобы проекты синхронизировались; пока они хранятся в этом браузере.',
    en: 'The session on the server ended. Sign in again to sync the projects; for now they stay in this browser.',
  },
  offer: {
    ru: 'В этом браузере есть проекты гостя: {n}. Загрузить их в аккаунт на сервере? Копии останутся и в браузере.',
    en: 'This browser holds guest projects: {n}. Upload them to your account on the server? The copies also stay in the browser.',
  },
  upload: { ru: 'Загрузить в аккаунт', en: 'Upload to the account' },
  keep: { ru: 'Оставить только здесь', en: 'Keep only here' },
  skip: { ru: 'Спросить позже', en: 'Ask me later' },
  uploaded: { ru: 'Загружено проектов: {n}.', en: 'Projects uploaded: {n}.' },
  partial: {
    ru: 'Загружено {n}, осталось {left}. Ничего не потеряно: повторите вход или откройте панель позже.',
    en: 'Uploaded {n}, {left} left. Nothing is lost: sign in again or open the dashboard later.',
  },
};

export const openServer = ({ root, storage, user, store, now = () => Date.now(), fetchImpl }) => {
  if (!isServerUser(user)) return null;
  const view = root.defaultView;
  const api = createServerApi({
    storage,
    fetchImpl: fetchImpl ?? view.fetch?.bind(view),
    base: resolveBase(view),
    expectedUserId: user.id.slice(SERVER_PREFIX.length),
    now,
  });
  if (!api.signedIn()) return null;
  const lang = pageLanguage(root);
  const sync = createSync({ api, store, storage, owner: user.id, now });
  const announce = (result) => {
    if (result?.error === 'unauthorized') notify(root, pick(TEXTS.ended, lang), 'info');
    return result;
  };
  const ready = async () => {
    if (!(await api.available())) return { ok: false, error: 'offline' };
    const pulled = await sync.pull();
    if (!pulled.ok) return announce(pulled);
    const sent = await sync.flush();
    return announce({ ...sent, changed: pulled.changed });
  };
  const offerGuestWork = async (dialogs) => {
    const guest = createProjectStore({ storage, now, owner: null });
    const migration = createMigration({ guest, store, sync, storage, owner: user.id });
    const waiting = migration.pending();
    if (waiting.length === 0) return null;
    const answer = await dialogs.choose(pick(TEXTS.offer, lang, { n: waiting.length }), [
      { label: pick(TEXTS.upload, lang), value: 'upload' },
      { label: pick(TEXTS.keep, lang), value: 'keep' },
      { label: pick(TEXTS.skip, lang), value: 'skip' },
    ]);
    if (answer === 'keep') migration.keep();
    if (answer !== 'upload') return answer;
    const result = await migration.upload();
    notify(root, pick(result.ok ? TEXTS.uploaded : TEXTS.partial, lang, { n: result.sent, left: result.left }), result.ok ? 'success' : 'error');
    return answer;
  };
  return { api, sync, ready, offerGuestWork, announce };
};
