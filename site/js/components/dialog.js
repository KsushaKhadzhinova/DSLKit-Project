import { pageLanguage, pick } from '../utils/lang.js';

// Own dialogs instead of the system prompt() and confirm(): they do not block the page, speak the language of the page, look like the rest of the
// interface and work from the keyboard (Enter accepts, Escape or a press outside cancels, Tab stays inside, the focus returns to where it was).
const TEXTS = {
  ok: { ru: 'Подтвердить', en: 'Confirm' },
  save: { ru: 'Сохранить', en: 'Save' },
  cancel: { ru: 'Отмена', en: 'Cancel' },
  close: { ru: 'Закрыть окно', en: 'Close the window' },
};

const open = (root, { message, value = null, accept, choices = null, maxLength = 0, hint = '', multiline = false }) =>
  new Promise((resolve) => {
    const lang = pageLanguage(root);
    const opener = root.activeElement;
    const overlay = root.createElement('div');
    overlay.className = 'dialog';
    const box = root.createElement('div');
    box.className = 'dialog__box';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-labelledby', 'dialog-message');
    const text = root.createElement('p');
    text.className = 'dialog__message';
    text.id = 'dialog-message';
    text.textContent = message;
    const form = root.createElement('form');
    form.className = 'dialog__form';
    form.noValidate = true;
    let field = null;
    if (value !== null) {
      field = root.createElement(multiline ? 'textarea' : 'input');
      Object.assign(field, multiline ? { rows: 8 } : { type: 'text' });
      field.className = 'dialog__input';
      field.value = value;
      field.setAttribute('aria-labelledby', 'dialog-message');
      form.append(field);
      if (maxLength) field.maxLength = maxLength;
      if (hint) {
        const note = root.createElement('p');
        note.className = 'dialog__hint';
        note.id = 'dialog-hint';
        note.textContent = hint;
        field.setAttribute('aria-describedby', note.id);
        form.append(note);
      }
    }
    const actions = root.createElement('div');
    actions.className = 'dialog__actions';
    const cancel = root.createElement('button');
    cancel.type = 'button';
    cancel.className = 'button button--ghost';
    cancel.textContent = pick(TEXTS.cancel, lang);
    const ok = root.createElement('button');
    ok.type = 'submit';
    ok.className = 'button button--primary';
    ok.textContent = pick(field ? TEXTS.save : TEXTS.ok, lang);
    if (choices) {
      // A window with several answers: one button for each, the first is the default; Escape, the cross and a press outside give null.
      const buttons = choices.map(({ label, value: answer }, index) => {
        const button = root.createElement('button');
        button.type = 'button';
        button.className = `button ${index === 0 ? 'button--primary' : 'button--ghost'}`;
        button.textContent = label;
        button.addEventListener('click', () => finish(answer));
        return button;
      });
      actions.append(...buttons);
    } else actions.append(cancel, ok);
    form.append(actions);
    const head = root.createElement('div');
    head.className = 'dialog__head';
    const x = root.createElement('button');
    x.type = 'button';
    x.className = 'button button--icon dialog__close';
    x.setAttribute('aria-label', pick(TEXTS.close, lang));
    x.textContent = '×';
    head.append(text, x);
    box.append(head, form);
    overlay.append(box);

    const finish = (answer) => {
      root.removeEventListener('keydown', onKey, true);
      overlay.remove();
      opener?.focus?.();
      resolve(answer);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        finish(accept(null, false));
      } else if (event.key === 'Tab') {
        const stops = [...box.querySelectorAll('input, textarea, button')];
        const at = stops.indexOf(root.activeElement);
        const next = stops[(at + (event.shiftKey ? -1 : 1) + stops.length) % stops.length];
        event.preventDefault();
        next.focus();
      }
    };
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      finish(accept(field ? field.value : null, true));
    });
    cancel.addEventListener('click', () => finish(accept(null, false)));
    x.addEventListener('click', () => finish(accept(null, false)));
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) finish(accept(null, false));
    });
    root.addEventListener('keydown', onKey, true);
    root.body.append(overlay);
    (field ?? (choices ? actions.firstElementChild : ok)).focus();
    field?.select?.();
  });

// prompt(message, value, { maxLength, hint }) answers with the text or null, confirm(message) with true or false.
export const createDialogs = (root = document) => ({
  prompt: (message, value = '', limits = {}) => open(root, { ...limits, message, value, accept: (text, yes) => (yes ? text : null) }),
  confirm: (message) => open(root, { message, accept: (_, yes) => yes }),
  // choose(message, [{ label, value }, ...]) answers with the value of the pressed button, or null when the window is closed without a choice.
  choose: (message, choices) => open(root, { message, choices, accept: () => null }),
});
