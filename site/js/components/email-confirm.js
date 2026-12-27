// @ts-nocheck -- type-check debt: remove this line when the file passes npm run typecheck
import { createAccountStore } from '../storage/accounts.js';
import { createServerApi, resolveBase } from '../storage/server-api.js';
import { isValidEmail } from '../utils/validation.js';
import { passwordIssues } from '../auth/password-policy.js';
import { attachPasswordMeter, issuesText } from './password-meter.js';
import { flash } from './toast.js';
import { pageLanguage, pick } from '../utils/lang.js';

const TEXTS = {
  choose: {
    ru: 'Почта подтверждена этой ссылкой. Задайте пароль: после этого аккаунт станет активным и вы войдёте.',
    en: 'This link confirms the email. Choose a password: then the account becomes active and you are signed in.',
  },
  done: { ru: 'Почта подтверждена, аккаунт активен.', en: 'The email is confirmed, the account is active.' },
  invalidLink: {
    ru: 'Ссылка недействительна: она устарела или уже использована. Запросите новое письмо.',
    en: 'The link is not valid: it has expired or was already used. Request a new letter.',
  },
  noLink: { ru: 'Откройте ссылку из письма или запросите новое письмо.', en: 'Open the link from the letter or request a new letter.' },
  policy: { ru: 'Пароль не принят: {reasons}.', en: 'The password is not accepted: {reasons}.' },
  mismatch: { ru: 'Пароли не совпадают. Введите тот же пароль ещё раз.', en: 'The passwords do not match. Enter the same password again.' },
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

// The request of a new letter: the same answer for every address.
const bindResend = ({ resendForm, api, lang, text, failure, show, guarded }) => {
  const email = resendForm.querySelector('#confirm-email');
  const resend = () =>
    guarded(async () => {
      show(resendForm, '');
      if (!isValidEmail(email.value)) {
        show(resendForm, text('email'));
        email.focus();
        return false;
      }
      const result = await api.resendConfirmation({ email: email.value.trim(), language: lang });
      if (result.ok) show(resendForm, text('sent'), 'status');
      else show(resendForm, text(failure(result)));
      return result.ok;
    });
  resendForm.addEventListener('submit', (event) => {
    event.preventDefault();
    resend();
  });
  return resend;
};

// The page of the link in the registration letter: the visitor chooses the password here, so only the owner of the mailbox can set it.
// The token in the fragment is sent once with the password; the account becomes active and signed in.
export const initEmailConfirm = ({ root = document, storage, crypto, navigate = (url) => root.defaultView.location.assign(url), fetchImpl } = {}) => {
  const line = root.querySelector('#confirm-message');
  const resendForm = root.querySelector('#confirm-resend');
  const setForm = root.querySelector('#confirm-set');
  if (!line || !resendForm || !setForm) return null;

  const view = root.defaultView;
  const lang = pageLanguage(root);
  const text = (key, params) => pick(TEXTS[key], lang, params);
  const api = createServerApi({ storage, fetchImpl: fetchImpl ?? view.fetch?.bind(view), base: resolveBase(view) });
  const token = TOKEN_HASH.exec(view.location.hash)?.[1] ?? null;
  if (token !== null) view.history.replaceState(null, '', `${view.location.pathname}${view.location.search}`);
  const failure = (result) => SERVER_ERRORS[result.error] ?? 'server';

  const say = (key) => {
    line.textContent = text(key);
  };
  const lineOf = (form) => form.querySelector('[data-confirm-message]');
  const show = (form, message, role = 'alert') => {
    const target = lineOf(form);
    target.textContent = message;
    target.hidden = message === '';
    target.setAttribute('role', role);
  };

  const password = setForm.querySelector('#confirm-password');
  const again = setForm.querySelector('#confirm-password-again');
  const meter = setForm.querySelector('[data-password-meter]');
  attachPasswordMeter({ input: password, bar: meter.querySelector('meter'), text: meter.querySelector('[data-meter-text]'), lang });
  setForm.noValidate = true;
  resendForm.noValidate = true;

  if (token === null) {
    say('noLink');
    resendForm.hidden = false;
  } else {
    say('choose');
    setForm.hidden = false;
  }

  let busy = false;
  const guarded = async (work) => {
    if (busy) return false;
    busy = true;
    try {
      return await work();
    } finally {
      busy = false;
    }
  };

  const choose = () =>
    guarded(async () => {
      show(setForm, '');
      const issues = passwordIssues(password.value, {});
      if (issues.length > 0) {
        show(setForm, text('policy', { reasons: issuesText(issues, lang) }));
        password.focus();
        return false;
      }
      if (password.value !== again.value) {
        show(setForm, text('mismatch'));
        again.focus();
        return false;
      }
      const result = await api.confirmEmail({ token, password: password.value });
      password.value = '';
      again.value = '';
      const store = createAccountStore({ storage, crypto });
      if (result.ok && store.adoptServerUser({ user: result.user }).ok) {
        flash(storage, text('done'), 'success');
        navigate('welcome.html');
        return true;
      }
      if (result.error === 'validation_failed') show(setForm, text('server'));
      else {
        // A used or expired link cannot be tried again: the form gives way to the request of a new letter.
        const key = result.ok ? 'server' : failure(result);
        show(setForm, text(key));
        if (key === 'invalidLink') {
          setForm.hidden = true;
          resendForm.hidden = false;
          say('invalidLink');
        }
      }
      return false;
    });
  setForm.addEventListener('submit', (event) => {
    event.preventDefault();
    choose();
  });

  const resend = bindResend({ resendForm, api, lang, text, failure, show, guarded });

  return { token: () => token, choose, resend };
};
