import { createServerApi, resolveBase } from '../storage/server-api.js';
import { pageLanguage, pick } from '../utils/lang.js';

export const MESSAGE_MAX = 2000;
export const DIAGRAM_MAX = 20000;
const ADDRESS = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~.-]{1,64}@[A-Za-z0-9.-]+\.[A-Za-z]{2,63}$/;

// Short texts on purpose: the interface already has plenty of them.
export const TEXTS = {
  open: { ru: 'Сообщить о проблеме', en: 'Report a problem' },
  title: { ru: 'Сообщить о проблеме', en: 'Report a problem' },
  close: { ru: 'Закрыть', en: 'Close' },
  kind: { ru: 'Тип', en: 'Type' },
  bug: { ru: 'Ошибка', en: 'Bug' },
  idea: { ru: 'Предложение', en: 'Idea' },
  question: { ru: 'Вопрос', en: 'Question' },
  message: { ru: 'Описание', en: 'Description' },
  email: { ru: 'Email для ответа (необязательно)', en: 'Email for a reply (optional)' },
  tech: { ru: 'Приложить техническую информацию', en: 'Attach technical info' },
  diagram: { ru: 'Приложить мою диаграмму', en: 'Attach my diagram' },
  consent: { ru: 'Согласен на обработку этих данных', en: 'I agree to processing of this data' },
  send: { ru: 'Отправить', en: 'Send' },
  cancel: { ru: 'Отмена', en: 'Cancel' },
  needMessage: { ru: 'Опишите проблему словами: что сделали и что пошло не так.', en: 'Describe the problem: what you did and what went wrong.' },
  needEmail: { ru: 'Введите адрес вида name@example.com или оставьте поле пустым.', en: 'Enter an address like name@example.com or leave the field empty.' },
  needConsent: { ru: 'Отметьте согласие, иначе сообщение не отправить.', en: 'Tick the consent box, otherwise the report cannot be sent.' },
  failed: { ru: 'Не отправлено. Текст сохранён, повторите позже.', en: 'Not sent. Your text is kept, try again later.' },
  done: { ru: 'Спасибо, отправлено.', en: 'Thank you, sent.' },
};

const el = (doc, tag, props = {}, ...children) => {
  const node = doc.createElement(tag);
  Object.entries(props).forEach(([key, value]) => (key === 'text' ? (node.textContent = value) : node.setAttribute(key, value)));
  node.append(...children);
  return node;
};

// Only these facts leave the browser with "technical info"; the text of a diagram never does without its own checkbox.
export const collectTech = (root) => {
  const view = root.defaultView;
  const select = root.querySelector('[data-notation-select]');
  return {
    version: String(view?.DSLKIT_VERSION ?? 'web'),
    notation: select?.value || root.querySelector('.editor-status__type')?.textContent.trim() || '',
    language: pageLanguage(root),
    screen: `${view?.innerWidth ?? 0}x${view?.innerHeight ?? 0}`,
    browser: String(view?.navigator.userAgent ?? '').slice(0, 200),
  };
};

export const validateReport = ({ message, email, consent }) => {
  const invalid = [];
  if (message.trim().length === 0 || message.length > MESSAGE_MAX) invalid.push('message');
  if (email.trim() !== '' && (email.trim().length > 120 || !ADDRESS.test(email.trim()))) invalid.push('email');
  if (!consent) invalid.push('consent');
  return invalid;
};

/** @param {{ root?: Document, storage?: any }} [options] */
export const initReportIssue = ({ root = document, storage } = {}) => {
  const lang = pageLanguage(root);
  const t = (key) => pick(TEXTS[key], lang);
  const code = root.querySelector('.code__input');

  // The button lives in the footer list of the site, or in the status bar of the editor.
  const list = root.querySelector('.footer__list');
  const bar = root.querySelector('.editor-status');
  let opener = root.querySelector('[data-report-issue]');
  if (!opener && (list || bar)) {
    opener = el(root, 'button', {
      type: 'button',
      class: list ? 'footer__link report-issue__open' : 'report-issue__open',
      'data-report-issue': '',
      text: t('open'),
    });
    if (list) list.append(el(root, 'li', { class: 'footer__item' }, opener));
    else bar.append(opener);
  }
  if (!opener) return null;

  let dialog = null;
  const build = () => {
    const field = (id, label, control, extra = []) =>
      el(root, 'div', { class: 'report-issue__field' }, el(root, 'label', { for: id, text: label }), control, ...extra);
    const error = (id) => el(root, 'p', { class: 'form__error', id: `ri-${id}-error`, role: 'alert', hidden: '' });
    const kind = el(root, 'select', { id: 'ri-kind', name: 'kind' }, ...['bug', 'idea', 'question'].map((k) => el(root, 'option', { value: k, text: t(k) })));
    const message = el(root, 'textarea', {
      id: 'ri-message',
      name: 'message',
      rows: '5',
      maxlength: String(MESSAGE_MAX),
      required: '',
      'aria-describedby': 'ri-message-error',
    });
    const email = el(root, 'input', {
      id: 'ri-email',
      name: 'email',
      type: 'email',
      autocomplete: 'email',
      maxlength: '120',
      'aria-describedby': 'ri-email-error',
    });
    const check = (id, label, checked) => {
      const box = el(root, 'input', { id, type: 'checkbox' });
      box.checked = checked;
      return { box, row: el(root, 'div', { class: 'report-issue__check' }, box, el(root, 'label', { for: id, text: label })) };
    };
    const tech = check('ri-tech', t('tech'), true);
    const diagram = check('ri-diagram', t('diagram'), false);
    const consent = check('ri-consent', t('consent'), false);
    consent.box.setAttribute('aria-describedby', 'ri-consent-error');
    const trap = el(root, 'input', { id: 'ri-website', name: 'website', type: 'text', tabindex: '-1', autocomplete: 'off', 'aria-hidden': 'true' });
    const status = el(root, 'p', { class: 'report-issue__status', role: 'status', 'aria-live': 'polite' });
    const send = el(root, 'button', { type: 'submit', class: 'button button--primary', text: t('send') });
    const cancel = el(root, 'button', { type: 'button', class: 'button', text: t('cancel') });
    const close = el(root, 'button', { type: 'button', class: 'button button--ghost modal__close', 'aria-label': t('close'), text: '×' });
    const form = el(
      root,
      'form',
      { class: 'report-issue__form', novalidate: '' },
      field('ri-kind', t('kind'), kind),
      field('ri-message', t('message'), message, [error('message')]),
      field('ri-email', t('email'), email, [error('email')]),
      tech.row,
      ...(code ? [diagram.row] : []),
      el(root, 'div', { class: 'report-issue__field' }, consent.row, error('consent')),
      el(root, 'div', { class: 'visually-hidden', 'aria-hidden': 'true' }, trap),
      status,
      el(root, 'div', { class: 'modal__actions' }, cancel, send),
    );
    dialog = el(
      root,
      'dialog',
      { class: 'modal report-issue', 'aria-labelledby': 'ri-title' },
      el(root, 'div', { class: 'modal__head' }, el(root, 'h2', { class: 'modal__title', id: 'ri-title', text: t('title') }), close),
      form,
    );
    root.body.append(dialog);

    const show = (id, text) => {
      const node = form.querySelector(`#ri-${id}-error`);
      const control = form.querySelector(`#ri-${id}`);
      node.hidden = !text;
      node.textContent = text;
      if (text) control.setAttribute('aria-invalid', 'true');
      else control.removeAttribute('aria-invalid');
    };
    const hide = () => dialog.close();
    close.addEventListener('click', hide);
    cancel.addEventListener('click', hide);
    dialog.addEventListener('close', () => /** @type {HTMLElement} */ (opener).focus());
    let sending = false;
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (sending) return;
      const values = { message: message.value, email: email.value, consent: consent.box.checked };
      const invalid = validateReport(values);
      show('message', invalid.includes('message') ? t('needMessage') : '');
      show('email', invalid.includes('email') ? t('needEmail') : '');
      show('consent', invalid.includes('consent') ? t('needConsent') : '');
      if (invalid.length > 0) return form.querySelector(`#ri-${invalid[0]}`).focus();
      sending = true;
      send.disabled = true;
      status.textContent = '';
      const body = { kind: kind.value, message: values.message.trim(), email: values.email.trim(), consent: true, language: lang, website: trap.value };
      if (tech.box.checked) body.tech = collectTech(root);
      if (code && diagram.box.checked) body.diagram = /** @type {HTMLTextAreaElement} */ (code).value.slice(0, DIAGRAM_MAX);
      const view = root.defaultView;
      const api = createServerApi({ storage, fetchImpl: view.fetch?.bind(view), base: resolveBase(view) });
      const token = await api.accessToken();
      const result = await api.sendFeedback(body, token);
      sending = false;
      send.disabled = false;
      if (result.ok) {
        status.textContent = t('done');
        message.value = '';
        setTimeout(() => dialog.open && dialog.close(), 1200);
      } else status.textContent = t('failed');
    });
  };

  opener.addEventListener('click', () => {
    if (!dialog) build();
    dialog.showModal();
    dialog.querySelector('#ri-message').focus();
  });
  return { opener };
};
