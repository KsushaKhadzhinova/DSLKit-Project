// @ts-nocheck -- type-check debt: remove this line when the file passes npm run typecheck
import { createServerApi, resolveBase } from '../storage/server-api.js';
import { isValidEmail } from '../utils/validation.js';
import { passwordIssues } from '../auth/password-policy.js';
import { attachPasswordMeter, issuesText } from './password-meter.js';
import { flash } from './toast.js';
import { pageLanguage, pick } from '../utils/lang.js';

const TEXTS = {
  sent: {
    ru: 'Если аккаунт с таким адресом есть на сервере, на него отправлено письмо со ссылкой для нового пароля. Ссылка действует 30 минут и работает один раз.',
    en: 'If an account with this address exists on the server, a letter with a link for a new password has been sent. The link is valid for 30 minutes and works once.',
  },
  unavailable: {
    ru: 'Сервер недоступен. Аккаунты, созданные только в этом браузере, письмом не восстанавливаются.',
    en: 'The server is not available. Accounts created only in this browser cannot be recovered by email.',
  },
  busy: { ru: 'Слишком много запросов. Подождите несколько минут и повторите.', en: 'Too many requests. Wait a few minutes and try again.' },
  mailDown: { ru: 'Письмо сейчас не отправить. Попробуйте через несколько минут.', en: 'The letter cannot be sent just now. Try again in a few minutes.' },
  server: { ru: 'Сервер не принял запрос. Попробуйте позже.', en: 'The server did not accept the request. Try again later.' },
  invalidLink: {
    ru: 'Ссылка недействительна: она устарела или уже использована. Запросите новое письмо.',
    en: 'The link is not valid: it has expired or was already used. Request a new letter.',
  },
  policy: { ru: 'Пароль не принят: {reasons}.', en: 'The password is not accepted: {reasons}.' },
  mismatch: { ru: 'Пароли не совпадают. Введите тот же пароль ещё раз.', en: 'The passwords do not match. Enter the same password again.' },
  done: {
    ru: 'Пароль изменён. Все сессии завершены, войдите с новым паролем.',
    en: 'The password is changed. All sessions are ended, sign in with the new password.',
  },
  email: { ru: 'Введите адрес электронной почты, например name@example.com.', en: 'Enter an email address, for example name@example.com.' },
};

const SERVER_ERRORS = { rate_limited: 'busy', mail_unavailable: 'mailDown', invalid_reset_token: 'invalidLink', offline: 'unavailable' };
const TOKEN_HASH = /^#token=([\w-]{20,200})$/;

export const initPasswordReset = ({ root = document, storage, navigate = (url) => root.defaultView.location.assign(url), fetchImpl } = {}) => {
  const requestForm = root.querySelector('#reset-request');
  const confirmForm = root.querySelector('#reset-confirm');
  if (!requestForm || !confirmForm) return null;

  const view = root.defaultView;
  const lang = pageLanguage(root);
  const text = (key, params) => pick(TEXTS[key], lang, params);
  const api = createServerApi({ storage, fetchImpl: fetchImpl ?? view.fetch?.bind(view), base: resolveBase(view) });
  const token = TOKEN_HASH.exec(view.location.hash)?.[1] ?? null;

  requestForm.hidden = token !== null;
  confirmForm.hidden = token === null;
  if (token !== null) view.history.replaceState(null, '', `${view.location.pathname}${view.location.search}`);

  // The field that caused the error is marked and tied to the message, so a screen reader reads the reason with the field.
  const mark = (form, input) => {
    const line = form.querySelector('[data-reset-message]');
    form.querySelectorAll('input').forEach((node) => {
      node.removeAttribute('aria-invalid');
      const rest = (node.getAttribute('aria-describedby') ?? '').split(/\s+/).filter((id) => id && id !== line.id);
      if (rest.length > 0) node.setAttribute('aria-describedby', rest.join(' '));
      else node.removeAttribute('aria-describedby');
    });
    if (input) {
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', [input.getAttribute('aria-describedby'), line.id].filter(Boolean).join(' '));
    }
  };
  const show = (form, message, kind = 'error', input = null) => {
    const line = form.querySelector('[data-reset-message]');
    mark(form, message === '' || kind !== 'error' ? null : input);
    line.textContent = message;
    line.hidden = message === '';
    line.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  };
  const guard = (form, work) => {
    let busy = false;
    form.noValidate = true;
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (busy) return;
      busy = true;
      form.querySelector('[type="submit"]').disabled = true;
      try {
        await work();
      } finally {
        busy = false;
        form.querySelector('[type="submit"]').disabled = false;
      }
    });
  };
  const failure = (result) => text(SERVER_ERRORS[result.error] ?? 'server');

  const email = requestForm.querySelector('#reset-email');
  const asked = async () => {
    show(requestForm, '');
    if (!isValidEmail(email.value)) {
      show(requestForm, text('email'), 'error', email);
      email.focus();
      return;
    }
    if (!(await api.available())) return show(requestForm, text('unavailable'));
    const result = await api.requestPasswordReset({ email: email.value.trim(), language: lang });
    if (result.ok) show(requestForm, text('sent'), 'status');
    else show(requestForm, failure(result));
  };
  guard(requestForm, asked);
  // Without a server no letter can come, so the page says it before the visitor types anything.
  const ready = token === null ? api.available().then((ok) => ok || show(requestForm, text('unavailable'))) : Promise.resolve(true);

  const password = confirmForm.querySelector('#reset-password');
  const again = confirmForm.querySelector('#reset-confirm-password');
  const meter = confirmForm.querySelector('[data-password-meter]');
  attachPasswordMeter({ input: password, bar: meter.querySelector('meter'), text: meter.querySelector('[data-meter-text]'), lang });
  const changed = async () => {
    show(confirmForm, '');
    const issues = passwordIssues(password.value, {});
    if (issues.length > 0) {
      show(confirmForm, text('policy', { reasons: issuesText(issues, lang) }), 'error', password);
      password.focus();
      return;
    }
    if (password.value !== again.value) {
      show(confirmForm, text('mismatch'), 'error', again);
      again.focus();
      return;
    }
    const result = await api.resetPassword({ token, password: password.value });
    password.value = '';
    again.value = '';
    if (!result.ok) return show(confirmForm, failure(result));
    flash(storage, text('done'), 'success');
    navigate('login.html');
  };
  guard(confirmForm, changed);

  return { token: () => token, ready };
};
