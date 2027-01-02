import { createServerApi, resolveBase } from '../storage/server-api.js';
import { currentUser, isServerUser, SERVER_PREFIX } from '../storage/accounts.js';
import { pageLanguage, pick } from '../utils/lang.js';

export const ROLES = ['editor', 'commenter', 'viewer'];
// A plain check without a regular expression; the server decides in the end.
const looksLikeEmail = (value) => {
  const at = value.indexOf('@');
  const domain = value.slice(at + 1);
  return at > 0 && at === value.lastIndexOf('@') && !/\s/.test(value) && domain.indexOf('.') > 0 && !domain.endsWith('.');
};

export const TEXTS = {
  title: { ru: 'Участники проекта', en: 'Project people' },
  close: { ru: 'Закрыть', en: 'Close' },
  members: { ru: 'Участники', en: 'People with access' },
  invitations: { ru: 'Приглашения', en: 'Invitations' },
  owner: { ru: 'Владелец', en: 'Owner' },
  editor: { ru: 'Редактор', en: 'Editor' },
  commenter: { ru: 'Комментатор', en: 'Commenter' },
  viewer: { ru: 'Читатель', en: 'Viewer' },
  role: { ru: 'Роль', en: 'Role' },
  email: { ru: 'Email приглашённого', en: 'Email to invite' },
  invite: { ru: 'Пригласить', en: 'Invite' },
  revoke: { ru: 'Отозвать', en: 'Revoke' },
  remove: { ru: 'Убрать', en: 'Remove' },
  leave: { ru: 'Покинуть проект', en: 'Leave the project' },
  accept: { ru: 'Принять', en: 'Accept' },
  decline: { ru: 'Отклонить', en: 'Decline' },
  empty: { ru: 'Пока никого, кроме вас.', en: 'Nobody yet but you.' },
  loading: { ru: 'Загрузка…', en: 'Loading…' },
  readOnly: { ru: 'Состав участников меняет владелец проекта.', en: 'Only the project owner changes the people.' },
  needAccount: {
    ru: 'Совместная работа доступна в аккаунте на сервере: войдите, чтобы приглашать участников.',
    en: 'Sharing works with an account on the server: sign in to invite people.',
  },
  notSynced: {
    ru: 'Проект ещё не на сервере. Дождитесь синхронизации и откройте окно снова.',
    en: 'The project is not on the server yet. Wait for the sync and open this window again.',
  },
  offline: { ru: 'Нет связи с сервером. Повторите позже.', en: 'The server is not reachable. Try again later.' },
  needEmail: { ru: 'Проверьте email.', en: 'Check the email.' },
  sent: { ru: 'Приглашение отправлено.', en: 'Invitation sent.' },
  members_limit: {
    ru: 'Достигнут лимит участников проекта. Отзовите приглашение или перейдите на Pro.',
    en: 'The limit of people in this project is reached. Revoke an invitation or move to Pro.',
  },
  already_member: { ru: 'Этот человек уже участник.', en: 'This person is already in the project.' },
  already_invited: { ru: 'Этот адрес уже приглашён.', en: 'This address is already invited.' },
  email_unconfirmed: { ru: 'Сначала подтвердите свою почту.', en: 'Confirm your own email first.' },
  failed: { ru: 'Не получилось. Повторите позже.', en: 'It did not work. Try again later.' },
  retry: { ru: 'Повторить', en: 'Try again' },
  from: { ru: 'приглашает {name}', en: 'invited by {name}' },
  joined: { ru: 'Вы в проекте «{title}».', en: 'You joined "{title}".' },
};

const el = (doc, tag, props = {}, ...children) => {
  const node = doc.createElement(tag);
  Object.entries(props).forEach(([key, value]) => (key === 'text' ? (node.textContent = value) : node.setAttribute(key, value)));
  node.append(...children);
  return node;
};

// The message for a failed call: a known code of the server, otherwise a general one.
export const messageFor = (result, t) => {
  if (result.error === 'offline') return t('offline');
  if (result.error === 'validation_failed') return t('needEmail');
  return ['members_limit', 'already_member', 'already_invited', 'email_unconfirmed'].includes(result.error) ? t(result.error) : t('failed');
};

const openApi = (root, storage) => {
  const user = currentUser(storage);
  if (!isServerUser(user)) return { user: null, api: null };
  const view = root.defaultView;
  const api = createServerApi({ storage, fetchImpl: view.fetch?.bind(view), base: resolveBase(view), expectedUserId: user.id.slice(SERVER_PREFIX.length) });
  return { user, api };
};

// The invitation form of the dialog: the address and the role of the person.
const roleSelect = (root, t, value, label) => {
  const select = el(root, 'select', { 'aria-label': label }, ...ROLES.map((role) => el(root, 'option', { value: role, text: t(role) })));
  select.value = value;
  return select;
};

const inviteForm = ({ root, t, lang, body }, api, id, status, again) => {
  const email = el(root, 'input', { type: 'email', id: 'share-email', autocomplete: 'off', maxlength: '254', required: '' });
  const role = roleSelect(root, t, 'viewer', t('role'));
  const submit = el(root, 'button', { type: 'submit', class: 'button button--primary', text: t('invite') });
  const form = el(root, 'form', { class: 'share__form', novalidate: '' }, el(root, 'label', { for: 'share-email', text: t('email') }), email, role, submit);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const address = email.value.trim();
    if (!looksLikeEmail(address)) {
      status.textContent = t('needEmail');
      return;
    }
    // The button shows the wait and ignores a second press, so a slow server does not get the same invitation twice.
    if (submit.disabled) return;
    submit.disabled = true;
    submit.setAttribute('aria-busy', 'true');
    const result = await api.invite(id, { email: address, role: role.value, language: lang });
    submit.disabled = false;
    submit.removeAttribute('aria-busy');
    if (!result.ok) {
      status.textContent = messageFor(result, t);
      return;
    }
    await again();
    body.querySelector('.share__status').textContent = t('sent');
  });
  return form;
};

/** @param {{ root?: Document, storage?: any, navigate?: (url: string) => void, connect?: typeof openApi }} [options] */
export const initShareDialog = ({ root = document, storage, navigate, connect = openApi } = {}) => {
  const opener = root.querySelector('[data-action="collab"]');
  if (!opener) return null;
  const lang = pageLanguage(root);
  const t = (key) => pick(TEXTS[key], lang);
  const go = navigate ?? ((url) => root.defaultView.location.assign(url));
  let dialog = null;
  let body = null;

  const build = () => {
    const close = el(root, 'button', { type: 'button', class: 'button button--ghost modal__close', 'aria-label': t('close'), text: '×' });
    body = el(root, 'div', { class: 'share__body' });
    dialog = el(
      root,
      'dialog',
      { class: 'modal share', 'aria-labelledby': 'share-title' },
      el(root, 'div', { class: 'modal__head' }, el(root, 'h2', { class: 'modal__title', id: 'share-title', text: t('title') }), close),
      body,
    );
    close.addEventListener('click', () => dialog.close());
    root.body.append(dialog);
  };

  const note = (text) => body.replaceChildren(el(root, 'p', { class: 'share__note', role: 'status', text }));
  // A failure of the whole window says what did not work and offers to try again; a network failure is told apart from a server one.
  const failure = (result, retry) => {
    const again = button(t('retry'), retry);
    again.classList.remove('button--ghost');
    body.replaceChildren(el(root, 'p', { class: 'share__note', role: 'alert', text: messageFor(result, t) }), again);
  };

  const row = (label, controls) => el(root, 'li', { class: 'share__row' }, el(root, 'span', { class: 'share__who', text: label }), ...controls);
  const button = (label, onClick) => {
    const node = el(root, 'button', { type: 'button', class: 'button button--ghost', text: label });
    node.addEventListener('click', onClick);
    return node;
  };

  // A member who is not the owner only sees their place and may leave.
  const showLeave = (api, user, id) => {
    const leave = el(root, 'button', { type: 'button', class: 'button', text: t('leave') });
    leave.addEventListener('click', async () => {
      const left = await api.removeMember(id, user.id.slice(SERVER_PREFIX.length));
      if (left.ok) go('dashboard.html');
      else failure(left, () => showLeave(api, user, id));
    });
    body.replaceChildren(el(root, 'p', { class: 'share__note', text: t('readOnly') }), leave);
  };

  const render = async (api, user, id) => {
    note(t('loading'));
    const members = await api.members(id);
    if (!members.ok && members.status === 403) return showLeave(api, user, id);
    const invitations = members.ok ? await api.invitations(id) : members;
    if (!invitations.ok) return failure(invitations, () => render(api, user, id));

    const status = el(root, 'p', { class: 'share__status', role: 'status', 'aria-live': 'polite' });
    const again = () => render(api, user, id);
    const act = async (promise) => {
      const result = await promise;
      if (result.ok) await again();
      else status.textContent = messageFor(result, t);
    };
    const people = el(root, 'ul', { class: 'share__list' }, row(`${t('owner')} (${user.name})`, []));
    for (const member of members.items) {
      const select = roleSelect(root, t, member.role, t('role'));
      select.addEventListener('change', () => act(api.setMemberRole(id, member.userId, select.value)));
      people.append(row(member.displayName, [select, button(t('remove'), () => act(api.removeMember(id, member.userId)))]));
    }
    const waiting = el(root, 'ul', { class: 'share__list' });
    for (const item of invitations.items)
      waiting.append(row(`${item.email} · ${t(item.role)}`, [button(t('revoke'), () => act(api.revokeInvitation(id, item.id)))]));
    return body.replaceChildren(
      el(root, 'h3', { text: t('members') }),
      people,
      ...(invitations.items.length > 0 ? [el(root, 'h3', { text: t('invitations') }), waiting] : []),
      inviteForm({ root, t, lang, body }, api, id, status, again),
      status,
    );
  };

  opener.addEventListener('click', async () => {
    if (!dialog) build();
    dialog.showModal();
    const { user, api } = connect(root, storage);
    if (!user) return note(t('needAccount'));
    const localId = new root.defaultView.URLSearchParams(root.defaultView.location.search).get('p');
    const id = storage.get(`server.map.${user.id}`, {})?.[localId]?.id;
    if (typeof id !== 'string') return note(t('notSynced'));
    return render(api, user, id);
  });
  return { opener };
};

// On the dashboard: invitations addressed to the signed-in account, to accept or decline.
/** @param {{ root?: Document, storage?: any, reload?: () => void, connect?: typeof openApi }} [options] */
export const initInvitations = ({ root = document, storage, reload, connect = openApi } = {}) => {
  const main = root.querySelector('main.dashboard');
  if (!main) return null;
  const { api } = connect(root, storage);
  if (!api) return null;
  const refresh = reload ?? (() => root.defaultView.location.reload());
  const lang = pageLanguage(root);
  const t = (key) => pick(TEXTS[key], lang);
  const show = async () => {
    const result = await api.myInvitations();
    if (!result.ok || result.items.length === 0) return null;
    const section = el(
      root,
      'section',
      { class: 'invitations', id: 'invitations', 'aria-labelledby': 'invitations-title' },
      el(root, 'h2', { id: 'invitations-title', text: t('invitations') }),
    );
    const list = el(root, 'ul', { class: 'share__list' });
    for (const item of result.items) {
      const answer = async (call, done) => {
        const reply = await call(item.id);
        if (!reply.ok) return list.append(el(root, 'li', { class: 'form__error', role: 'alert', text: messageFor(reply, t) }));
        row.remove();
        return done?.();
      };
      const accept = el(root, 'button', { type: 'button', class: 'button button--primary', text: t('accept') });
      const decline = el(root, 'button', { type: 'button', class: 'button button--ghost', text: t('decline') });
      const row = el(
        root,
        'li',
        { class: 'share__row' },
        el(root, 'span', { class: 'share__who', text: `«${item.project.title}» · ${t(item.role)} · ${pick(TEXTS.from, lang, { name: item.invitedBy })}` }),
        accept,
        decline,
      );
      accept.addEventListener('click', () => answer(api.acceptInvitation, refresh));
      decline.addEventListener('click', () => answer(api.declineInvitation));
      list.append(row);
    }
    section.append(list);
    main.prepend(section);
    return { section };
  };
  return show();
};
