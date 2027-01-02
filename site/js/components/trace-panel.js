import { createProjectStore } from '../storage/projects.js';
import { currentUser } from '../storage/accounts.js';
import { can } from '../auth/permissions.js';
import { download } from './export-menu.js';
import { matrixToCsv, traceMatrix } from '../utils/trace-matrix.js';
import { pageLanguage, pick } from '../utils/lang.js';

const TEXTS = {
  none: {
    ru: 'Общих элементов не найдено: имя элемента должно встречаться минимум в двух диаграммах.',
    en: 'No shared elements: a name has to be met in at least two diagrams.',
  },
  element: { ru: 'Элемент', en: 'Element' },
  declaration: { ru: 'объявлен', en: 'declared' },
  use: { ru: 'используется', en: 'used' },
  file: { ru: 'traceability-matrix.csv', en: 'traceability-matrix.csv' },
};

// The traceability matrix of the saved diagrams: elements by rows, diagrams by columns, built in the browser from the local store.
/** @param {{ root?: Document, storage?: any, now?: () => number, save?: (blob: Blob, name: string) => void }} [options] */
export const initTracePanel = ({ root = document, storage, now = () => Date.now(), save = download(root) } = {}) => {
  const panel = /** @type {HTMLDetailsElement | null} */ (root.querySelector('#trace-panel'));
  if (!panel) return null;
  const lang = pageLanguage(root);
  const user = currentUser(storage);
  const store = createProjectStore({ storage, now, owner: user?.id ?? null, unlimited: can(user, 'diagram.unlimited') });
  const body = panel.querySelector('[data-trace-body]');
  const exportButton = /** @type {HTMLButtonElement} */ (panel.querySelector('[data-trace-csv]'));
  let matrix = { diagrams: [], rows: [] };
  const el = (tag, text) => {
    const node = root.createElement(tag);
    node.textContent = text;
    return node;
  };
  const render = () => {
    matrix = traceMatrix(store.list());
    exportButton.disabled = matrix.rows.length === 0;
    if (matrix.rows.length === 0) {
      body.replaceChildren(el('p', pick(TEXTS.none, lang)));
      return;
    }
    const head = root.createElement('tr');
    head.append(el('th', pick(TEXTS.element, lang)), ...matrix.diagrams.map((item) => el('th', item.title)));
    const rows = matrix.rows.map((row) => {
      const line = root.createElement('tr');
      line.append(el('th', row.name), ...row.cells.map((mark) => el('td', mark === '' ? '' : pick(TEXTS[mark], lang))));
      return line;
    });
    const table = root.createElement('table');
    table.className = 'trace__table';
    const thead = root.createElement('thead');
    thead.append(head);
    const tbody = root.createElement('tbody');
    tbody.append(...rows);
    table.append(thead, tbody);
    const box = root.createElement('div');
    box.className = 'trace__scroll';
    box.append(table);
    body.replaceChildren(box);
  };
  panel.addEventListener('toggle', () => panel.open && render());
  exportButton.addEventListener('click', () => {
    const marks = { declaration: pick(TEXTS.declaration, lang), use: pick(TEXTS.use, lang) };
    const csv = matrixToCsv(matrix, pick(TEXTS.element, lang), marks);
    save(new root.defaultView.Blob([`\uFEFF${csv}`], { type: 'text/csv' }), pick(TEXTS.file, lang));
  });
  return { render };
};
