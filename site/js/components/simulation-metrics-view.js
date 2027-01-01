import { parseDiagram } from '../notations/index.js';
import { canSimulate } from '../simulation/engine.js';
import { calculate } from '../simulation/metrics.js';
import { monteCarlo, isRandom, VIEW_RUNS, DEFAULT_SEED } from '../simulation/montecarlo.js';
import { pick } from '../utils/lang.js';

const TEXTS = {
  heading: { ru: 'Расчёт: время, ожидание, ресурсы, стоимость', en: 'Calculation: time, waiting, resources, cost' },
  hint: {
    ru: 'Расчёт одного прохода по атрибутам элементов: duration (время), cost (стоимость), resource и capacity. Единицы выбирает автор.',
    en: 'The calculation of one pass over the attributes of the elements: duration (time), cost, resource and capacity. The author chooses the units.',
  },
  cycle: { ru: 'Время цикла', en: 'Cycle time' },
  wait: { ru: 'Ожидание (сумма)', en: 'Waiting (total)' },
  cost: { ru: 'Стоимость прохода', en: 'Cost of a pass' },
  steps: { ru: 'Шагов', en: 'Steps' },
  resources: { ru: 'Загрузка ресурсов', en: 'Resource load' },
  resource: { ru: 'Ресурс', en: 'Resource' },
  capacity: { ru: 'Мощность', en: 'Capacity' },
  busy: { ru: 'Занят', en: 'Busy' },
  load: { ru: 'Загрузка', en: 'Load' },
  elements: { ru: 'Элементы', en: 'Elements' },
  element: { ru: 'Элемент', en: 'Element' },
  count: { ru: 'Раз', en: 'Times' },
  duration: { ru: 'Время', en: 'Time' },
  elementWait: { ru: 'Ожидание', en: 'Waiting' },
  elementCost: { ru: 'Стоимость', en: 'Cost' },
  noResources: { ru: 'Ресурсы не заданы: добавьте resource=имя к задачам.', en: 'No resources: add resource=name to the tasks.' },
  limit: { ru: 'Прогон остановлен по лимиту шагов: числа неполные.', en: 'The run stopped at the step limit: the numbers are partial.' },
  deadlock: { ru: 'В прогоне тупик: числа посчитаны до него.', en: 'The run hit a deadlock: the numbers count up to it.' },
  mcHeading: { ru: 'Монте-Карло: распределение результатов', en: 'Monte Carlo: distribution of the results' },
  mcHint: {
    ru: 'Случайные времена (dist=uniform, triangular, normal, exp с min, max, sd) и выбор ветки у исключающего шлюза (weight). Прогонов: {runs}, зерно: {seed}: с одним зерном числа всегда те же.',
    en: 'Random times (dist=uniform, triangular, normal, exp with min, max, sd) and the branch of an exclusive gateway (weight). Runs: {runs}, seed: {seed}: the same seed always gives the same numbers.',
  },
  mcMetric: { ru: 'Показатель', en: 'Measure' },
  mcMean: { ru: 'Среднее', en: 'Mean' },
  mcOutcomes: { ru: 'Исходы прогонов', en: 'Outcomes of the runs' },
  mcOutcome: { ru: 'Исход', en: 'Outcome' },
  mcShare: { ru: 'Доля', en: 'Share' },
  done: { ru: 'Завершён', en: 'Finished' },
  mcDeadlock: { ru: 'Тупик', en: 'Deadlock' },
  mcLimit: { ru: 'Лимит шагов', en: 'Step limit' },
  mcProblems: { ru: 'Распределение не задано полностью, взят duration: {list}.', en: 'The distribution is incomplete, duration is used: {list}.' },
  ignored: { ru: 'Не число, принято 0: {list}.', en: 'Not a number, taken as 0: {list}.' },
};

// The section "Calculation" of the tab "Model": the figures of one pass over the process. Nothing is drawn for a model that cannot be played.
export const renderMetrics = ({ root, lang, code }) => {
  const model = parseDiagram(code);
  if (!canSimulate(model)) return null;
  const result = calculate(model);
  const el = (tag, className, text) => {
    const node = root.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const table = (label, head, rows) => {
    const node = el('table', 'simulation-metrics__table');
    node.setAttribute('aria-label', label);
    const row = (tag, cells) => {
      const line = el('tr');
      cells.forEach((cell) => line.append(el(tag, '', String(cell))));
      return line;
    };
    node.append(row('th', head), ...rows.map((cells) => row('td', cells)));
    return node;
  };
  const section = el('section', 'model-panel__section simulation-metrics');
  section.setAttribute('aria-labelledby', 'simulation-metrics-heading');
  const heading = el('h3', 'model-panel__subheading', pick(TEXTS.heading, lang));
  heading.id = 'simulation-metrics-heading';
  const totals = el('dl', 'model-panel__metrics');
  [
    ['cycle', result.cycleTime],
    ['wait', result.waitTime],
    ['cost', result.cost],
    ['steps', result.steps],
  ].forEach(([key, value]) => {
    const row = el('div', 'model-panel__metric');
    row.append(el('dt', 'model-panel__name', pick(TEXTS[key], lang)), el('dd', 'model-panel__value', String(value)));
    totals.append(row);
  });
  section.append(heading, el('p', 'model-panel__note', pick(TEXTS.hint, lang)), totals);
  if (result.status === 'limit' || result.status === 'deadlock') section.append(el('p', 'model-panel__note', pick(TEXTS[result.status], lang)));
  if (result.ignored.length > 0)
    section.append(el('p', 'model-panel__note', pick(TEXTS.ignored, lang, { list: result.ignored.map((item) => `${item.id}.${item.attr}`).join(', ') })));
  section.append(
    result.resources.length > 0
      ? table(
          pick(TEXTS.resources, lang),
          ['resource', 'capacity', 'busy', 'load'].map((key) => pick(TEXTS[key], lang)),
          result.resources.map((item) => [item.name, item.capacity, item.busy, `${Math.round(item.load * 100)}%`]),
        )
      : el('p', 'model-panel__note', pick(TEXTS.noResources, lang)),
    table(
      pick(TEXTS.elements, lang),
      ['element', 'count', 'duration', 'elementWait', 'elementCost'].map((key) => pick(TEXTS[key], lang)),
      result.elements.map((item) => [item.label, item.count, item.duration, item.wait, item.cost]),
    ),
  );
  const random = isRandom(model) ? monteCarlo(model, { runs: VIEW_RUNS, seed: DEFAULT_SEED }) : null;
  if (random) section.append(...monteSection({ random, lang, el, table }));
  return section;
};

const monteSection = ({ random, lang, el, table }) => {
  const head = el('h4', 'model-panel__subheading', pick(TEXTS.mcHeading, lang));
  const note = el('p', 'model-panel__note', pick(TEXTS.mcHint, lang, { runs: random.runs, seed: random.seed }));
  const percent = (value) => `${value}%`;
  const rows = [
    ['cycle', random.cycleTime],
    ['wait', random.waitTime],
    ['cost', random.cost],
  ].map(([key, item]) => [pick(TEXTS[key], lang), item.mean, ...item.quantiles.map((point) => point.value)]);
  const quantiles = random.cycleTime.quantiles.map((point) => `P${Math.round(point.q * 100)}`);
  const result = [
    note,
    table(pick(TEXTS.mcHeading, lang), [pick(TEXTS.mcMetric, lang), pick(TEXTS.mcMean, lang), ...quantiles], rows),
    table(
      pick(TEXTS.mcOutcomes, lang),
      [pick(TEXTS.mcOutcome, lang), pick(TEXTS.mcShare, lang)],
      [
        [pick(TEXTS.done, lang), percent(random.outcomes.done)],
        [pick(TEXTS.mcDeadlock, lang), percent(random.outcomes.deadlock)],
        [pick(TEXTS.mcLimit, lang), percent(random.outcomes.limit)],
      ],
    ),
  ];
  if (random.problems.length > 0) result.push(el('p', 'model-panel__note', pick(TEXTS.mcProblems, lang, { list: random.problems.join(', ') })));
  return [head, ...result];
};
