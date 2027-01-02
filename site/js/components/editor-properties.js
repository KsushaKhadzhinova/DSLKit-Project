import { readCode, showCode } from './code-lines.js';
import { notify } from './toast.js';
import { gate, kindName } from '../utils/palette.js';
import { isColor, normalizeColor } from '../utils/color.js';
import { propertiesOf, setBody, setColor, setKind, setLabel } from '../utils/node-properties.js';
import { parseDiagram } from '../notations/index.js';
import { pageLanguage } from '../utils/lang.js';
import { whereUsed } from '../utils/where-used.js';
import { idef0Links, usedInProjects } from '../utils/project-links.js';
import { createProjectStore } from '../storage/projects.js';
import { currentUser } from '../storage/accounts.js';
import { linksOf, reverseLink, setLinkLabel } from '../utils/link-properties.js';

const TEXTS = {
  heading: { ru: 'Свойства блока', en: 'Block properties' },
  id: { ru: 'Идентификатор', en: 'Identifier' },
  label: { ru: 'Подпись', en: 'Label' },
  kind: { ru: 'Вид блока', en: 'Block kind' },
  position: { ru: 'Положение', en: 'Position' },
  color: { ru: 'Цвет', en: 'Colour' },
  clear: { ru: 'Сбросить цвет', en: 'Clear colour' },
  colorChanged: { ru: 'Цвет блока {id} изменён: {color}.', en: 'The colour of {id} is changed: {color}.' },
  colorCleared: { ru: 'Цвет блока {id} сброшен.', en: 'The colour of {id} is cleared.' },
  notColor: { ru: 'Это не цвет: нужен вид #ff8800 или #f80.', en: 'This is not a colour: the form is #ff8800 or #f80.' },
  noColors: { ru: 'У блоков этой нотации нет цвета.', en: 'Blocks of this notation are not coloured.' },
  used: { ru: 'Где используется', en: 'Where used' },
  usedLine: { ru: 'Строка {n}: {text}', en: 'Line {n}: {text}' },
  usedIn: { ru: 'В других проектах', en: 'In other projects' },
  usedInLine: { ru: '{title}: строка {n}, {text}', en: '{title}: line {n}, {text}' },
  decomposition: { ru: 'Детализация (A1 по имени)', en: 'Decomposition (A1 by name)' },
  parentBox: { ru: 'Родитель (A0 по имени): {title}, блок {box}', en: 'Parent (A0 by name): {title}, box {box}' },
  links: { ru: 'Связи блока', en: 'Links of the block' },
  linkLabel: { ru: 'Подпись связи {from} → {to}', en: 'Label of the link {from} → {to}' },
  linkLine: { ru: 'Строка {n}, {kind}', en: 'Line {n}, {kind}' },
  reverse: { ru: 'Развернуть', en: 'Reverse' },
  reverseTitle: { ru: 'Развернуть связь {from} → {to}', en: 'Reverse the link {from} → {to}' },
  linkChanged: { ru: 'Подпись связи {from} → {to} изменена.', en: 'The label of the link {from} → {to} is changed.' },
  linkReversed: { ru: 'Связь {from} → {to} развёрнута.', en: 'The link {from} → {to} is reversed.' },
  body: { ru: 'Содержимое', en: 'Content' },
  bodyChanged: { ru: 'Содержимое блока {id} изменено.', en: 'The content of {id} is changed.' },
  hint: { ru: 'Изменение сразу записывается в код; «Отменить» возвращает его.', en: 'A change is written into the code at once; Undo takes it back.' },
  labelChanged: { ru: 'Подпись блока {id} изменена.', en: 'The label of {id} is changed.' },
  kindChanged: { ru: 'Вид блока {id} изменён: {kind}.', en: 'The kind of {id} is changed: {kind}.' },
  emptyLabel: { ru: 'Подпись не может быть пустой.', en: 'The label cannot be empty.' },
  refused: { ru: 'Не изменено: {reason}', en: 'Not changed: {reason}' },
  notRead: { ru: 'Не изменено: нотация не читает блок как «{kind}».', en: 'Not changed: the notation does not read the block as "{kind}".' },
};

// The properties panel: the block that is selected on the board shows its properties as fields. Writing a field rewrites the line
// of the code that declares the block, through the same strict gate as the palette; the code stays the one source of truth,
// and undo and redo of the editor work because the lines are rewritten like for any other change.
export const initEditorProperties = ({ root = document, storage = null } = {}) => {
  const page = root.querySelector('.app-page--editor');
  const canvas = page?.querySelector('.canvas');
  const codeLines = page?.querySelector('.code__lines');
  if (!canvas || !codeLines) return null;
  const view = root.defaultView;
  const lang = pageLanguage(root);
  const t = (key, params = {}) => TEXTS[key][lang].replace(/\{(\w+)\}/g, (_, name) => params[name]);
  const el = (tag, className, text) => {
    const node = root.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const field = (name, control) => {
    const wrap = el('div', 'props__field');
    const label = el('label', 'props__label', t(name));
    control.id = `props-${name}`;
    label.htmlFor = control.id;
    wrap.append(label, control);
    return wrap;
  };

  const panel = el('section', 'props');
  panel.setAttribute('aria-labelledby', 'props-heading');
  panel.hidden = true;
  const heading = el('h2', 'props__heading', t('heading'));
  heading.id = 'props-heading';
  const idOutput = el('output', 'props__id');
  idOutput.id = 'props-id';
  const idRow = el('div', 'props__field');
  const idLabel = el('span', 'props__label', t('id'));
  idRow.append(idLabel, idOutput);
  const positionOutput = el('output', 'props__id');
  positionOutput.id = 'props-position';
  const positionField = el('div', 'props__field');
  positionField.append(el('span', 'props__label', t('position')), positionOutput);
  const labelInput = el('input', 'props__input');
  labelInput.type = 'text';
  labelInput.autocomplete = 'off';
  const kindSelect = el('select', 'props__input');
  const labelField = field('label', labelInput);
  const kindField = field('kind', kindSelect);
  const bodyArea = el('textarea', 'props__input props__body');
  bodyArea.rows = 5;
  bodyArea.spellcheck = false;
  const bodyField = field('body', bodyArea);
  const bodyLabel = bodyField.querySelector('label');
  const colorInput = el('input', 'props__input props__color');
  colorInput.type = 'color';
  const clearButton = el('button', 'button button--ghost props__clear', t('clear'));
  clearButton.type = 'button';
  const colorField = field('color', colorInput);
  colorField.append(clearButton);
  const colorNote = el('p', 'props__hint props__colornote', t('noColors'));
  const hint = el('p', 'props__hint', t('hint'));
  const message = el('p', 'props__message');
  message.setAttribute('role', 'status');
  message.setAttribute('aria-live', 'polite');
  const usedHeading = el('h3', 'props__subheading', t('used'));
  usedHeading.id = 'props-used-heading';
  const usedList = el('ul', 'props__used');
  usedList.setAttribute('aria-labelledby', 'props-used-heading');
  const otherHeading = el('h3', 'props__subheading', t('usedIn'));
  otherHeading.id = 'props-other-heading';
  const otherList = el('ul', 'props__used props__other');
  otherList.setAttribute('aria-labelledby', 'props-other-heading');
  const linksHeading = el('h3', 'props__subheading', t('links'));
  linksHeading.id = 'props-links-heading';
  const linksList = el('ul', 'props__links');
  linksList.setAttribute('aria-labelledby', 'props-links-heading');
  panel.append(
    heading,
    idRow,
    positionField,
    labelField,
    kindField,
    bodyField,
    colorField,
    colorNote,
    linksHeading,
    linksList,
    usedHeading,
    usedList,
    otherHeading,
    otherList,
    hint,
    message,
  );
  canvas.append(panel);

  let current = null;
  const code = () => readCode(codeLines);
  const say = (text) => {
    message.textContent = text;
    notify(root, text);
    return text;
  };
  const write = (text) => {
    showCode(root, codeLines, text);
    page.dispatchEvent(new view.CustomEvent('dslkit:run', { bubbles: true }));
  };

  // The panel shows what the code says about the block now; with no block, or with nothing to edit, it is hidden.
  const show = (id) => {
    const properties = id === null ? null : propertiesOf(code(), id);
    current = properties ? id : null;
    panel.hidden = properties === null;
    if (properties === null) return null;
    idOutput.textContent = id;
    positionField.hidden = properties.position === null;
    positionOutput.textContent = properties.position ?? '';
    labelField.hidden = properties.label === null;
    labelInput.value = properties.label === null ? '' : properties.label.replace(/\n/g, ' ');
    bodyField.hidden = properties.body === null;
    if (properties.body !== null) {
      bodyLabel.textContent = properties.body.title[lang];
      bodyArea.value = properties.body.lines.join('\n');
    }
    kindField.hidden = properties.kinds.length === 0;
    kindSelect.replaceChildren(
      ...properties.kinds.map((keyword) => {
        const option = el('option', '', kindName(keyword, lang));
        option.value = keyword;
        option.selected = keyword === properties.keyword;
        return option;
      }),
    );
    // The block is declared in the code (the panel is shown only then), so the list is never empty.
    usedList.replaceChildren(
      ...whereUsed(code(), id).map((use) => {
        const item = el('li', 'props__used-item');
        const link = el('a', 'props__used-link', t('usedLine', { n: use.line, text: use.text }));
        link.href = `#line-${use.line}`;
        item.append(link);
        return item;
      }),
    );
    // The same block in the other diagrams of the list, and for IDEF0 the diagrams joined by the name (A0 and A1).
    /* node:coverage ignore next 2 */
    const owner = storage ? (currentUser(storage)?.id ?? null) : null;
    const fresh = storage ? createProjectStore({ storage, owner, unlimited: true }).list() : [];
    const here = new view.URLSearchParams(view.location.search).get('p');
    const projectLink = (project, text) => {
      const item = el('li', 'props__used-item');
      const link = el('a', 'props__used-link', text);
      link.href = `?p=${encodeURIComponent(project.id)}`;
      item.append(link);
      return item;
    };
    const parsed = parseDiagram(code());
    const joined = parsed.notation === 'idef0' ? idef0Links(fresh, here, code(), id) : { children: [], parents: [] };
    const elsewhere = [
      ...usedInProjects(fresh, here, parsed.notation, id).flatMap((project) =>
        project.uses.map((use) => projectLink(project, t('usedInLine', { title: project.title, n: use.line, text: use.text }))),
      ),
      ...joined.children.map((project) => projectLink(project, `${t('decomposition')}: ${project.title}`)),
      ...joined.parents.map((project) => projectLink(project, t('parentBox', { title: project.title, box: project.box }))),
    ];
    otherHeading.hidden = elsewhere.length === 0;
    otherList.hidden = elsewhere.length === 0;
    otherList.replaceChildren(...elsewhere);
    // Every link of the block: a label field and, for a link with a direction, a button that turns it round. Each one rewrites its own line.
    const links = linksOf(code(), id);
    linksHeading.hidden = links.length === 0;
    linksList.hidden = links.length === 0;
    linksList.replaceChildren(
      ...links.map((link) => {
        const names = { from: link.from, to: link.to };
        const item = el('li', 'props__link');
        const input = el('input', 'props__input');
        input.type = 'text';
        input.autocomplete = 'off';
        input.value = link.label;
        input.setAttribute('aria-label', t('linkLabel', names));
        input.title = t('linkLine', { n: link.line, kind: link.kind || '→' });
        input.addEventListener('change', () => apply(setLinkLabel(code(), link.line, input.value), t('linkChanged', names)));
        item.append(input);
        if (link.directed) {
          const turn = el('button', 'button button--ghost props__reverse', t('reverse'));
          turn.type = 'button';
          turn.setAttribute('aria-label', t('reverseTitle', names));
          turn.addEventListener('click', () => apply(reverseLink(code(), link.line), t('linkReversed', names)));
          item.append(turn);
        }
        return item;
      }),
    );
    colorField.hidden = !properties.colorSupported;
    colorNote.hidden = properties.colorSupported;
    // A colour field only takes #rrggbb; a short or upper-case colour of the code is shown in that form, an invalid one as white.
    colorInput.value = isColor(properties.color) ? normalizeColor(properties.color) : '#ffffff';
    return properties;
  };

  const apply = (next, done) => {
    if (next === null) return false;
    const before = code();
    const verdict = gate(before, next, lang);
    if (!verdict.ok) {
      say(t('refused', { reason: verdict.message }));
      show(current);
      return false;
    }
    write(next);
    say(done);
    return true;
  };

  const changeLabel = () => {
    if (current === null) return false;
    const value = labelInput.value.trim();
    const known = propertiesOf(code(), current)?.label;
    if (value === '') {
      say(t('emptyLabel'));
      show(current);
      return false;
    }
    if (value === known?.replace(/\n/g, ' ')) return false;
    return apply(setLabel(code(), current, value), t('labelChanged', { id: current }));
  };
  const changeKind = () => {
    if (current === null) return false;
    const keyword = kindSelect.value;
    const next = setKind(code(), current, keyword);
    if (next === null) {
      say(t('notRead', { kind: keyword }));
      show(current);
      return false;
    }
    return apply(next, t('kindChanged', { id: current, kind: keyword }));
  };
  // The colour comes from a field or from a caller; only a valid #rgb or #rrggbb is ever written into the code.
  const changeColor = (value = colorInput.value) => {
    if (current === null) return false;
    if (!isColor(value)) {
      say(t('notColor'));
      show(current);
      return false;
    }
    const color = normalizeColor(value);
    return apply(setColor(code(), current, color), t('colorChanged', { id: current, color }));
  };
  const clearColor = () => {
    if (current === null || propertiesOf(code(), current)?.color === null) return false;
    return apply(setColor(code(), current, null), t('colorCleared', { id: current }));
  };
  const changeBody = () => {
    if (current === null) return false;
    const known = propertiesOf(code(), current)?.body;
    const lines = bodyArea.value.split('\n');
    if (
      known &&
      lines
        .map((line) => line.trim())
        .filter(Boolean)
        .join('\n') === known.lines.join('\n')
    )
      return false;
    return apply(setBody(code(), current, lines), t('bodyChanged', { id: current }));
  };
  bodyArea.addEventListener('change', changeBody);
  colorInput.addEventListener('change', () => changeColor());
  clearButton.addEventListener('click', clearColor);
  labelInput.addEventListener('change', changeLabel);
  kindSelect.addEventListener('change', changeKind);
  // Escape in a field gives the focus back to the board, so the keyboard never stays trapped in the panel.
  panel.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    /** @type {HTMLElement | null} */ (page.querySelector('.canvas__remote .notation__node--picked'))?.focus({ preventScroll: true });
  });

  // The palette announces the block that is selected; a run rewrites the lines, so the fields are read again.
  page.addEventListener('dslkit:pick', (event) => show(/** @type {CustomEvent} */ (event).detail?.id ?? null));
  page.addEventListener('dslkit:run', () => current !== null && show(current));
  return { show, changeBody, changeLabel, changeKind, changeColor, clearColor, current: () => current };
};
