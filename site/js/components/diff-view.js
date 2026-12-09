import { changeStarts, countChanges, diffLines, inlineRows, sideRows } from '../utils/diff.js';
import { formatDateTime } from '../utils/lang.js';

const TEXTS = {
  region: { ru: 'Сравнение версий', en: 'Version comparison' },
  toolbar: { ru: 'Инструменты сравнения', en: 'Comparison tools' },
  base: { ru: 'Сравнить текущий код с версией', en: 'Compare the current code with the version' },
  prev: { ru: 'Предыдущее изменение', en: 'Previous change' },
  next: { ru: 'Следующее изменение', en: 'Next change' },
  side: { ru: 'Рядом', en: 'Side by side' },
  inline: { ru: 'В одну колонку', en: 'Inline' },
  close: { ru: 'Закрыть (Esc)', en: 'Close (Esc)' },
  revert: { ru: 'Вернуть эту версию', en: 'Revert to this version' },
  sure: { ru: 'Вернуть версию {id}? Текущий код будет заменён.', en: 'Revert to version {id}? The current code will be replaced.' },
  yes: { ru: 'Да, вернуть', en: 'Yes, revert' },
  no: { ru: 'Отмена', en: 'Cancel' },
  old: { ru: 'Версия {id}', en: 'Version {id}' },
  now: { ru: 'Текущий код', en: 'Current code' },
  position: { ru: 'Изменение {at} из {n}', en: 'Change {at} of {n}' },
  totals: { ru: 'Изменений: {n} (+{add} −{del})', en: 'Changes: {n} (+{add} −{del})' },
  same: { ru: 'Версия совпадает с текущим кодом.', en: 'The version equals the current code.' },
  none: { ru: 'Версий пока нет.', en: 'No versions yet.' },
};

const MARK = { add: '+', del: '−', same: ' ' };

// The diff view takes the place of the code while it is open: two columns with line numbers, added lines green, removed lines red.
export const createDiffView = ({ root, lang, versions, current, revert, onClose }) => {
  const t = (key, params = {}) => TEXTS[key][lang].replace(/\{(\w+)\}/g, (_, name) => params[name]);
  const el = (tag, className, text) => {
    const node = root.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const button = (text, className = 'button button--ghost') => {
    const node = el('button', className, text);
    node.type = 'button';
    return node;
  };

  const region = el('section', 'diff');
  region.hidden = true;
  region.setAttribute('role', 'region');
  region.setAttribute('aria-label', t('region'));
  const bar = el('div', 'diff__bar');
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', t('toolbar'));
  const select = el('select', 'settings-row__select diff__select');
  select.setAttribute('aria-label', t('base'));
  const prev = button('↑', 'button button--ghost diff__step');
  prev.setAttribute('aria-label', t('prev'));
  prev.title = t('prev');
  const next = button('↓', 'button button--ghost diff__step');
  next.setAttribute('aria-label', t('next'));
  next.title = t('next');
  const position = el('span', 'diff__position');
  position.setAttribute('role', 'status');
  position.setAttribute('aria-live', 'polite');
  const mode = button(t('inline'), 'button button--ghost diff__mode');
  mode.setAttribute('aria-pressed', 'false');
  const back = button(t('revert'), 'button button--primary diff__revert');
  const close = button('×', 'button button--icon diff__close');
  close.setAttribute('aria-label', t('close'));
  close.title = t('close');
  bar.append(select, prev, next, position, mode, back, close);

  const confirm = el('div', 'diff__confirm');
  confirm.hidden = true;
  confirm.setAttribute('role', 'alert');
  const question = el('span', 'diff__question');
  const yes = button(t('yes'), 'button button--primary');
  const no = button(t('no'));
  confirm.append(question, yes, no);

  const heads = el('div', 'diff__heads');
  const body = el('div', 'diff__body');
  body.tabIndex = 0;
  body.setAttribute('role', 'group');
  region.append(bar, confirm, heads, body);

  let inline = false;
  let rows = [];
  let starts = [];
  let at = -1;
  let opener = null;
  let base = null;

  const versionList = () => versions();
  const baseEntry = () => versionList().find((item) => item.id === select.value) ?? null;

  const fill = (cell, text, inner) => {
    if (!inner) {
      cell.textContent = text;
      return;
    }
    const mark = el('mark', 'diff__mark', text.slice(inner.start, inner.end));
    cell.append(text.slice(0, inner.start), mark, text.slice(inner.end));
  };
  const cell = (row, side) => {
    const line = row[side];
    const kind = !line ? 'empty' : row.type === 'same' ? 'same' : side === 'left' ? 'del' : 'add';
    const number = el('span', 'diff__no', line ? String(side === 'left' ? line.oldNo : line.newNo) : '');
    const code = el('code', `diff__cell diff__cell--${kind}`);
    code.dataset.sign = MARK[kind] ?? '';
    if (line) fill(code, line.text, row.inner && { start: row.inner.start, end: side === 'left' ? row.inner.beforeEnd : row.inner.afterEnd });
    return [number, code];
  };

  const mark = (index) => {
    at = index;
    body.querySelectorAll('.diff__row--current').forEach((node) => node.classList.remove('diff__row--current'));
    if (starts.length === 0) {
      position.textContent = t('same');
      prev.disabled = true;
      next.disabled = true;
      return;
    }
    prev.disabled = false;
    next.disabled = false;
    const row = body.children[starts[at]];
    row.classList.add('diff__row--current');
    row.scrollIntoView?.({ block: 'center' });
    position.textContent = t('position', { at: at + 1, n: starts.length });
  };

  const render = () => {
    const entry = baseEntry();
    base = entry;
    const id = entry?.id ?? '';
    const ops = diffLines(entry?.text ?? '', current());
    rows = inline ? inlineRows(ops) : sideRows(ops);
    starts = changeStarts(rows);
    const totals = countChanges(ops);
    heads.replaceChildren(
      ...(inline
        ? [el('span', 'diff__head', `${t('old', { id })} → ${t('now')}  ·  ${t('totals', { n: starts.length, ...totals })}`)]
        : [el('span', 'diff__head', t('old', { id })), el('span', 'diff__head', `${t('now')}  ·  ${t('totals', { n: starts.length, ...totals })}`)]),
    );
    body.classList.toggle('diff__body--inline', inline);
    body.replaceChildren(
      ...rows.map((row) => {
        const item = el('div', `diff__row diff__row--${row.type}`);
        item.append(...(inline ? cell(row, row.left ? 'left' : 'right') : [...cell(row, 'left'), ...cell(row, 'right')]));
        return item;
      }),
    );
    mark(Math.min(Math.max(at, 0), starts.length - 1));
    back.disabled = entry === null;
  };

  const step = (delta) => {
    if (starts.length === 0) return at;
    mark((at + delta + starts.length) % starts.length);
    return at;
  };
  prev.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  select.addEventListener('change', () => {
    at = -1;
    confirm.hidden = true;
    render();
  });
  mode.addEventListener('click', () => {
    inline = !inline;
    mode.textContent = t(inline ? 'side' : 'inline');
    mode.setAttribute('aria-pressed', String(inline));
    render();
  });

  const closeView = () => {
    if (region.hidden) return false;
    region.hidden = true;
    confirm.hidden = true;
    onClose();
    if (opener?.isConnected) opener.focus();
    opener = null;
    return true;
  };
  back.addEventListener('click', () => {
    question.textContent = t('sure', { id: base.id });
    confirm.hidden = false;
    no.focus();
  });
  no.addEventListener('click', () => {
    confirm.hidden = true;
    back.focus();
  });
  yes.addEventListener('click', () => {
    const entry = base;
    confirm.hidden = true;
    closeView();
    revert(entry);
  });
  close.addEventListener('click', closeView);
  region.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    if (!confirm.hidden) {
      confirm.hidden = true;
      back.focus();
    } else closeView();
  });

  // Opens the view against one version; the list of the versions lets the user pick another base.
  const open = (id, from = null) => {
    const list = versionList();
    select.replaceChildren(
      ...list.map((item) => {
        const option = el('option', '', `${item.id} ${item.message} · ${formatDateTime(item.at, lang)}`);
        option.value = item.id;
        return option;
      }),
    );
    if (list.length === 0) {
      select.disabled = true;
      select.replaceChildren(el('option', '', t('none')));
    } else select.disabled = false;
    select.value = list.some((item) => item.id === id) ? id : (list[0]?.id ?? '');
    opener = from;
    at = -1;
    region.hidden = false;
    confirm.hidden = true;
    render();
    (starts.length > 0 ? next : close).focus();
    return region;
  };

  return { node: region, open, close: closeView, refresh: () => (region.hidden ? null : render()), isOpen: () => !region.hidden, step, select };
};
