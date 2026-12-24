// @ts-nocheck -- type-check debt: remove this line when the file passes npm run typecheck
import { createAccountStore } from '../storage/accounts.js';
import { createServerApi, resolveBase } from '../storage/server-api.js';
import { isValidEmail } from '../utils/validation.js';
import { flash } from './toast.js';
import { pageLanguage, pick } from '../utils/lang.js';

const TEXTS = {
  checking: { ru: 'Проверяем ссылку из письма…', en: 'Checking the link from the letter…' },
  done: { ru: 'Почта подтверждена, аккаунт активен.', en: 'The email is confirmed, the account is active.' },
  invalidLink: {
    ru: 'Ссылка недействительна: она устарела или уже использована. Запросите новое письмо.',
    en: 'The link is not valid: it has expired or was already used. Request a new letter.',
  },
  noLink: { ru: 'Откройте ссылку из письма или запросите новое письмо.', en: 'Open the link from the letter or request a new letter.' },
  sent: {
    ru: 'Если адрес ждёт подтверждения, на него отправлено новое письмо. Ссылка действует 24 часа и работает один раз.',
    en: 'If the address waits for confirmation, a new letter has been sent. The link is valid for 24 hours and works once.',
  },
  unavailable: { ru: 'Сервер недоступен. Попробуйте позже.', en: 'The server is not available. Try again later.' },
  mailDown: { ru: 'Письмо сейчас не отправить. Попробуйте через несколько минут.', en: 'The letter cannot be sent just now. Try again in a few minutes.' },
  busy: { ru: 'Слишком много запросов. Подождите несколько минут и повторите.', en: 'Too many requests. Wait a few minutes and try again.' },
  server: { ru: 'Сервер не принял запрос. Попробуйте позже.', en: 'The server did not accept the request. Try again later.' },
  email: { ru: 'Введите адрес электронной почты, например name@example.com.', en: 'Enter an email address, for example name@example.com.' },
};

const SERVER_ERRORS = { rate_limited: 'busy', invalid_confirm_token: 'invalidLink', offline: 'unavailable', mail_unavailable: 'mailDown' };
const TOKEN_HASH = /^#token=([\w-]{20,200})$/;

// The page of the link in the registration letter: the token in the fragment is sent once, the account becomes active and signed in.
export const initEmailConfirm = ({ root = document, storage, crypto, navigate = (url) => root.defaultView.location.assign(url), fetchImpl } = {}) => {
  const line = root.querySelector('#confirm-message');
  const resendForm = root.querySelector('#confirm-resend');
  if (!line || !resendForm) return null;

  const view = root.defaultView;
  const lang = pageLanguage(root);
  const text = (key) => pick(TEXTS[key], lang);
  const api = createServerApi({ storage, fetchImpl: fetchImpl ?? view.fetch?.bind(view), base: resolveBase(view) });
  const token = TOKEN_HASH.exec(view.location.hash)?.[1] ?? null;
  if (token !== null) view.history.replaceState(null, '', `${view.location.pathname}${view.location.search}`);

  const say = (key) => {
    line.textContent = text(key);
  };
  const failure = (result) => SERVER_ERRORS[result.error] ?? 'server';

  const confirm = async () => {
    if (token === null) {
      say('noLink');
      resendForm.hidden = false;
      return false;
    }
    say('checking');
    const result = await api.confirmEmail({ token });
    const store = createAccountStore({ storage, crypto });
    if (result.ok && store.adoptServerUser({ user: result.user }).ok) {
      flash(storage, text('done'), 'success');
      navigate('welcome.html');
      return true;
    }
    say(result.ok ? 'server' : failure(result));
    resendForm.hidden = false;
    return false;
  };

  const message = resendForm.querySelector('[data-confirm-message]');
  const show = (key) => {
    message.textContent = key === null ? '' : text(key);
    message.hidden = key === null;
  };
  const email = resendForm.querySelector('#confirm-email');
  resendForm.noValidate = true;
  let busy = false;
  resendForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    show(null);
    if (!isValidEmail(email.value)) {
      show('email');
      email.focus();
      return;
    }
    busy = true;
    const result = await api.resendConfirmation({ email: email.value.trim(), language: lang });
    busy = false;
    if (result.ok) {
      message.textContent = text('sent');
      message.hidden = false;
      message.setAttribute('role', 'status');
    } else {
      message.setAttribute('role', 'alert');
      show(failure(result));
    }
  });

  return { token: () => token, ready: confirm() };
};
