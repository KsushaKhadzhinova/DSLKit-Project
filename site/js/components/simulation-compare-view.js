import { parseDiagram } from '../notations/index.js';
import { canSimulate } from '../simulation/engine.js';
import { compareModels } from '../simulation/compare.js';
import { pick } from '../utils/lang.js';

const TEXTS = {
  heading: { ru: 'Сравнение «что если»', en: 'Comparison "what if"' },
  hint: {
    ru: 'Справа копия кода: измените в ней время, ресурсы или связи, и числа обоих вариантов встанут рядом.',
    en: 'A copy of the code is on the right: change times, resources or links in it and the figures of both versions stand side by side.',
  },
  variant: { ru: 'Изменённый вариант (код)', en: 'Changed version (code)' },
  metric: { ru: 'Показатель', en: 'Figure' },
  before: { ru: 'Текущая', en: 'Current' },
  after: { ru: 'Изменённая', en: 'Changed' },
  delta: { ru: 'Разница', en: 'Difference' },
  percent: { ru: '%', en: '%' },
  cycleTime: { ru: 'Время цикла', en: 'Cycle time' },
  waitTime: { ru: 'Ожидание (сумма)', en: 'Waiting (total)' },
  cost: { ru: 'Стоимость прохода', en: 'Cost of a pass' },
  steps: { ru: 'Шагов', en: 'Steps' },
  load: { ru: 'Загрузка {name}', en: 'Load of {name}' },
  pp: { ru: 'п. п.', en: 'pp' },
  same: { ru: 'Варианты совпадают по всем показателям.', en: 'The versions are equal in every figure.' },
  invalid: { ru: 'Изменённый вариант нельзя проиграть: проверьте код.', en: 'The changed version cannot be played: check the code.' },
  incomplete: {
    ru: 'Прогон одного из вариантов остановлен по лимиту или тупику: числа неполные.',
    en: 'The run of one version stopped at the limit or a deadlock: the numbers are partial.',
  },
};

const sign = (value) => (value > 0 ? `+${value}` : String(value));
const shownLoad = (value) => `${Math.round(value * 100)}%`;

// The section "what if" of the tab "Model". The variant starts as a copy of the current code; nothing is drawn for a model that cannot be played.
export const renderCompare = ({ root, lang, code }) => {
  const base = parseDiagram(code);
  if (!canSimulate(base)) return null;
  const el = (tag, className, text) => {
    const node = root.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const section = el('section', 'model-panel__section simulation-compare');
  section.setAttribute('aria-labelledby', 'simulation-compare-heading');
  const heading = el('h3', 'model-panel__subheading', pick(TEXTS.heading, lang));
  heading.id = 'simulation-compare-heading';
  const area = el('textarea', 'simulation-compare__code');
  area.setAttribute('aria-label', pick(TEXTS.variant, lang));
  area.rows = 8;
  area.spellcheck = false;
  area.value = code;
  const result = el('div', 'simulation-compare__result');
  result.setAttribute('role', 'status');
  const table = (rows) => {
    const node = el('table', 'simulation-metrics__table');
    node.setAttribute('aria-label', pick(TEXTS.heading, lang));
    const line = (tag, cells) => {
      const tr = el('tr');
      cells.forEach((cell) => tr.append(el(tag, '', String(cell))));
      return tr;
    };
    node.append(
      line(
        'th',
        ['metric', 'before', 'after', 'delta', 'percent'].map((key) => pick(TEXTS[key], lang)),
      ),
      ...rows.map((cells) => line('td', cells)),
    );
    return node;
  };
  const draw = () => {
    const variant = parseDiagram(area.value);
    if (!canSimulate(variant)) return result.replaceChildren(el('p', 'model-panel__note', pick(TEXTS.invalid, lang)));
    const diff = compareModels(base, variant);
    const percent = (row) => (row.percent === null ? '—' : `${sign(row.percent)}%`);
    const rows = [
      ...diff.totals.map((row) => [pick(TEXTS[row.key], lang), row.before, row.after, sign(row.delta), percent(row)]),
      ...diff.resources.map((row) => [
        pick(TEXTS.load, lang, { name: row.name }),
        shownLoad(row.before),
        shownLoad(row.after),
        `${sign(Math.round(row.delta * 100))} ${pick(TEXTS.pp, lang)}`,
        percent(row),
      ]),
    ];
    const notes = [];
    if (diff.statuses.some((status) => status === 'limit' || status === 'deadlock')) notes.push(el('p', 'model-panel__note', pick(TEXTS.incomplete, lang)));
    if ([...diff.totals, ...diff.resources].every((row) => row.delta === 0)) notes.push(el('p', 'model-panel__note', pick(TEXTS.same, lang)));
    result.replaceChildren(table(rows), ...notes);
  };
  area.addEventListener('input', draw);
  section.append(heading, el('p', 'model-panel__note', pick(TEXTS.hint, lang)), area, result);
  draw();
  return section;
};
