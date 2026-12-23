import { normalizeLanguage, pageLanguage } from '../utils/lang.js';

// The view of one reply of the AI chat: the short conclusion first, then the details, the question cards, what is done and not,
// and the chips of the next step. Every text goes in through textContent, so a reply can never add markup to the page.
const TEXT = {
  ru: {
    recommended: 'Рекомендуется',
    other: 'Другое',
    otherLabel: 'Свой вариант',
    send: 'Ответить',
    copy: 'Копировать',
    copied: 'Скопировано',
    done: 'Сделано',
    notDone: 'Не сделано',
    notChecked: 'Не проверено',
    assumptions: 'Принято по умолчанию',
    changes: 'Что изменится',
    apply: 'Применить',
    undo: 'Отменить',
    next: 'Дальше',
    pick: 'Выберите вариант',
  },
  en: {
    recommended: 'Recommended',
    other: 'Other',
    otherLabel: 'Your own answer',
    send: 'Answer',
    copy: 'Copy',
    copied: 'Copied',
    done: 'Done',
    notDone: 'Not done',
    notChecked: 'Not checked',
    assumptions: 'Assumed by default',
    changes: 'What changes',
    apply: 'Apply',
    undo: 'Undo',
    next: 'Next',
    pick: 'Pick an option',
  },
};

// The details come as Markdown-like text: a fenced block becomes a block of code with its language and a copy button, the rest paragraphs and lists.
export const splitDetails = (text) => {
  const parts = [];
  let rest = text;
  for (;;) {
    const open = rest.indexOf('```');
    const close = open === -1 ? -1 : rest.indexOf('```', open + 3);
    if (close === -1) break;
    if (open > 0) parts.push({ type: 'text', value: rest.slice(0, open) });
    const block = rest.slice(open + 3, close);
    const newline = block.indexOf('\n');
    const head = newline === -1 ? '' : block.slice(0, newline).trim();
    parts.push({
      type: 'code',
      lang: head.length <= 20 && !/\s/.test(head) ? head : '',
      value: head.length <= 20 && !/\s/.test(head) && newline !== -1 ? block.slice(newline + 1) : block,
    });
    rest = rest.slice(close + 3);
  }
  if (rest.trim() !== '') parts.push({ type: 'text', value: rest });
  return parts;
};

export const renderReply = (doc, reply, { lang = pageLanguage(doc), onAnswer = () => {}, onChip = () => {}, clipboard = null } = {}) => {
  const t = TEXT[normalizeLanguage(lang)];
  const make = (tag, text = '', className = '') => {
    const node = doc.createElement(tag);
    if (text !== '') node.textContent = text;
    if (className !== '') node.className = className;
    return node;
  };
  const root = make('article', '', 'chat-reply');
  root.append(make('p', reply.summary, 'chat-reply__summary'));

  splitDetails(reply.details).forEach((part) => {
    if (part.type === 'text') {
      part.value
        .split(/\n{2,}/)
        .filter((block) => block.trim() !== '')
        .forEach((block) => root.append(make('p', block.trim(), 'chat-reply__text')));
      return;
    }
    const figure = make('figure', '', 'chat-reply__code');
    const bar = make('figcaption', part.lang);
    const copy = make('button', t.copy);
    copy.type = 'button';
    copy.addEventListener('click', async () => {
      if (clipboard === null) return;
      await clipboard.writeText(part.value.replace(/\n$/, ''));
      copy.textContent = t.copied;
    });
    bar.append(copy);
    const pre = make('pre');
    pre.append(make('code', part.value.replace(/\n$/, '')));
    figure.append(bar, pre);
    root.append(figure);
  });

  const list = (title, items) => {
    if (items.length === 0) return;
    const section = make('section', '', 'chat-reply__list');
    section.append(make('h4', title));
    const ul = make('ul');
    items.forEach((item) => ul.append(make('li', item)));
    section.append(ul);
    root.append(section);
  };
  list(t.assumptions, reply.assumptions);
  list(t.done, reply.status.done);
  list(t.notDone, reply.status.notDone);
  list(t.notChecked, reply.status.notChecked);

  if (reply.diagram !== null) {
    list(t.changes, reply.diagram.changes);
    const row = make('div', '', 'chat-reply__actions');
    const apply = make('button', t.apply);
    const undo = make('button', t.undo);
    apply.type = 'button';
    undo.type = 'button';
    undo.disabled = true;
    apply.addEventListener('click', () => {
      apply.disabled = true;
      undo.disabled = false;
      root.dispatchEvent(new doc.defaultView.CustomEvent('chat-apply', { bubbles: true, detail: { source: reply.diagram.source } }));
    });
    undo.addEventListener('click', () => {
      apply.disabled = false;
      undo.disabled = true;
      root.dispatchEvent(new doc.defaultView.CustomEvent('chat-undo', { bubbles: true }));
    });
    row.append(apply, undo);
    root.append(row);
  }

  if (reply.questions.length > 0) {
    const form = make('form', '', 'chat-reply__questions');
    const readers = reply.questions.map((question, index) => {
      const set = make('fieldset', '', 'clarify__question');
      set.append(make('legend', question.question, 'clarify__text'));
      const kind = question.multiple ? 'checkbox' : 'radio';
      const name = `${question.id}-${index}`;
      const inputs = [];
      const option = (label, description, badge) => {
        const row = make('label', '', 'clarify__option');
        const input = make('input');
        input.type = kind;
        input.name = name;
        input.value = label;
        inputs.push(input);
        row.append(input, make('span', `${inputs.length}. ${label}`));
        if (badge) row.append(make('strong', t.recommended));
        if (description !== '') row.append(make('small', description));
        set.append(row);
        return input;
      };
      question.options.forEach((item) => option(item.label, item.description, item.recommended));
      const other = option(t.other, '', false);
      const free = make('input');
      free.type = 'text';
      free.setAttribute('aria-label', t.otherLabel);
      free.addEventListener('input', () => (other.checked = free.value.trim() !== ''));
      set.append(free);
      // The digit keys 1 to 4 pick the option of that number while the focus is in the card.
      set.addEventListener('keydown', (event) => {
        const at = Number(event.key) - 1;
        if (event.target === free || !(at >= 0 && at < question.options.length)) return;
        if (kind === 'radio') inputs[at].checked = true;
        else inputs[at].checked = !inputs[at].checked;
        event.preventDefault();
      });
      form.append(set);
      return () => {
        const chosen = inputs.filter((input) => input.checked && input !== other).map((input) => input.value);
        if (other.checked && free.value.trim() !== '') chosen.push(free.value.trim());
        return { id: question.id, question: question.question, answer: chosen.join('; ') };
      };
    });
    const send = make('button', t.send);
    send.type = 'submit';
    form.append(send);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      onAnswer(readers.map((read) => read()).filter((item) => item.answer !== ''));
    });
    root.append(form);
  }

  if (reply.nextSteps.length > 0) {
    const chips = make('div', '', 'chat-reply__chips');
    chips.setAttribute('role', 'group');
    chips.setAttribute('aria-label', t.next);
    reply.nextSteps.forEach((step) => {
      const chip = make('button', step);
      chip.type = 'button';
      chip.addEventListener('click', () => onChip(step));
      chips.append(chip);
    });
    root.append(chips);
  }
  return root;
};
