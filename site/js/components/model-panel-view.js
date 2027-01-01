import { codeMetrics, metricRows } from '../utils/model-metrics.js';
import { pick } from '../utils/lang.js';
import { renderSimulation } from './simulation-view.js';
import { renderMetrics } from './simulation-metrics-view.js';
import { renderCompare } from './simulation-compare-view.js';

const TEXTS = {
  metrics: { ru: 'Метрики модели', en: 'Model metrics' },
  summary: { ru: 'Элементов: {nodes}, связей: {links}, глубина: {depth}.', en: 'Elements: {nodes}, links: {links}, depth: {depth}.' },
  errors: { ru: 'В коде есть ошибки: числа посчитаны по тому, что удалось прочитать.', en: 'The code has errors: the numbers count what could be read.' },
  cyclic: { ru: 'В связях есть цикл, глубина не определена и показана как 0.', en: 'The links form a cycle, the depth is undefined and shown as 0.' },
};

// The content of the tab "Model" (a separate chunk, loaded on the first open): the metrics of the model that the code describes now.
export const render = ({ root, lang, body, code, highlight }) => {
  const el = (tag, className, text) => {
    const node = root.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const metrics = codeMetrics(code);
  const section = el('section', 'model-panel__section');
  section.setAttribute('aria-labelledby', 'model-metrics-heading');
  const heading = el('h3', 'model-panel__subheading', pick(TEXTS.metrics, lang));
  heading.id = 'model-metrics-heading';
  const summary = el('p', 'model-panel__summary', pick(TEXTS.summary, lang, metrics));
  summary.setAttribute('role', 'status');
  const list = el('dl', 'model-panel__metrics');
  metricRows(metrics, lang).forEach(([name, value]) => {
    const row = el('div', 'model-panel__metric');
    row.append(el('dt', 'model-panel__name', name), el('dd', 'model-panel__value', value));
    list.append(row);
  });
  section.append(heading, summary, list);
  [metrics.errors > 0 && 'errors', metrics.cyclic && 'cyclic']
    .filter(Boolean)
    .forEach((key) => section.append(el('p', 'model-panel__note', pick(TEXTS[key], lang))));
  body.replaceChildren(
    ...[section, renderSimulation({ root, lang, code, highlight }).section, renderMetrics({ root, lang, code }), renderCompare({ root, lang, code })].filter(
      Boolean,
    ),
  );
  return metrics;
};
