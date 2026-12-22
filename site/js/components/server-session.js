import { createServerApi, resolveBase } from '../storage/server-api.js';
import { createMigration, createSync } from '../storage/server-sync.js';
import { copyGuestTemplates, createProjectStore, guestTemplatesWaiting } from '../storage/projects.js';
import { isServerUser, SERVER_PREFIX } from '../storage/accounts.js';
import { notify } from './toast.js';
import { pageLanguage, pick } from '../utils/lang.js';

const TEXTS = {
  ended: {
    ru: 'Сессия на сервере закончилась. Войдите снова, чтобы проекты синхронизировались; пока они хранятся в этом браузере.',
    en: 'The session on the server ended. Sign in again to sync the projects; for now they stay in this browser.',
  },
  offer: {
    ru: 'В этом браузере есть проекты и шаблоны гостя: {n}. Загрузить их в аккаунт на сервере? Копии останутся и в браузере.',
    en: 'This browser holds guest projects and templates: {n}. Upload them to your account on the server? The copies also stay in the browser.',
  },
  differs: {
    ru: 'Отличаются от копии на сервере: {names}. Ваш текст сохранён в этом браузере; откройте проект в редакторе и выберите, что оставить.',
    en: 'These differ from the copy on the server: {names}. Your text is kept in this browser; open the project in the editor and choose what stays.',
  },
  refused: {
    ru: 'Сервер не принял: {names}. Проект слишком большой или исчерпан лимит проектов; он остаётся только в этом браузере.',
    en: 'The server did not take: {names}. The project is too large or the project limit is reached; it stays only in this browser.',
  },
  upload: { ru: 'Загрузить в аккаунт', en: 'Upload to the account' },
  keep: { ru: 'Оставить только здесь', en: 'Keep only here' },
  skip: { ru: 'Спросить позже', en: 'Ask me later' },
  uploaded: { ru: 'Загружено проектов: {n}.', en: 'Projects uploaded: {n}.' },
  partial: {
    ru: 'Загружено {n:проект|проекта|проектов}, осталось {left}. Ничего не потеряно: повторите вход или откройте панель позже.',
    en: 'Uploaded {n:project|projects}, {left} left. Nothing is lost: sign in again or open the dashboard later.',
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
  const lang = pageLanguage(root);
  const sync = createSync({ api, store, storage, owner: user.id, now });
  const told = new Set();
  const once = (key, text, kind) => {
    if (told.has(key)) return;
    told.add(key);
    notify(root, text, kind);
  };
  // `openId` is the project on screen: its conflict is a dialog of the editor, not a message.
  const announce = (result, openId) => {
    if (result?.error === 'unauthorized') once('ended', pick(TEXTS.ended, lang), 'info');
    const report = (kind, ids) => {
      const names = ids.map((id) => `«${store.raw(id)?.title || id}»`).join(', ');
      if (ids.length > 0) once(`${kind}:${names}`, pick(TEXTS[kind], lang, { names }), 'error');
    };
    report(
      'differs',
      (result?.conflicts ?? []).map((item) => item.id).filter((id) => id !== openId),
    );
    report('refused', result?.rejected ?? []);
    return result;
  };
  // The editor passes the id of the open project to ask about it itself.
  const ready = async (openId) => {
    if (!(await api.available())) return { ok: false, error: 'offline' };
    const pulled = await sync.pull();
    if (!pulled.ok) return announce(pulled);
    const sent = await sync.flush();
    return announce({ ...sent, changed: pulled.changed }, openId);
  };
  const offerGuestWork = async (dialogs) => {
    const guest = createProjectStore({ storage, now, owner: null });
    const migration = createMigration({ guest, store, sync, storage, owner: user.id });
    const waiting = migration.pending();
    const kept = storage.get(`server.migrate.${user.id}`, null) === 'keep';
    const templatesWaiting = kept ? 0 : guestTemplatesWaiting({ storage, owner: user.id }).length;
    if (waiting.length + templatesWaiting === 0) return null;
    const answer = await dialogs.choose(pick(TEXTS.offer, lang, { n: waiting.length + templatesWaiting }), [
      { label: pick(TEXTS.upload, lang), value: 'upload' },
      { label: pick(TEXTS.keep, lang), value: 'keep' },
      { label: pick(TEXTS.skip, lang), value: 'skip' },
    ]);
    if (answer === 'keep') migration.keep();
    if (answer !== 'upload') return answer;
    copyGuestTemplates({ storage, owner: user.id });
    const result = await migration.upload();
    notify(root, pick(result.ok ? TEXTS.uploaded : TEXTS.partial, lang, { n: result.sent, left: result.left }), result.ok ? 'success' : 'error');
    return answer;
  };
  return { api, sync, ready, offerGuestWork, announce };
};
