import { codeMetrics, metricRows } from '../utils/model-metrics.js';
import { formatProblem, ui } from '../notations/messages.js';
import { precheck } from '../notations/precheck.js';
import { describeRule } from '../notations/rules.js';
import { pick } from '../utils/lang.js';

const TEXTS = {
  metrics: { ru: 'Метрики модели', en: 'Model metrics' },
  summary: { ru: 'Элементов: {nodes}, связей: {links}, глубина: {depth}.', en: 'Elements: {nodes}, links: {links}, depth: {depth}.' },
  errors: { ru: 'В коде есть ошибки: числа посчитаны по тому, что удалось прочитать.', en: 'The code has errors: the numbers count what could be read.' },
  precheck: { ru: 'Проверка перед запуском', en: 'Check before the run' },
  clean: { ru: 'Замечаний нет: модель можно запускать.', en: 'No remarks: the model is ready to run.' },
  unsupported: { ru: 'Проверка перед запуском есть для BPMN и сетей Петри.', en: 'The check before the run exists for BPMN and Petri nets.' },
  blocked: { ru: 'Запуск закрыт: исправьте ошибки ({n}).', en: 'The run is blocked: fix the errors ({n}).' },
  run: { ru: 'Запустить симуляцию', en: 'Run the simulation' },
  go: { ru: 'К строке {line}', en: 'Go to line {line}' },
  cyclic: { ru: 'В связях есть цикл, глубина не определена и показана как 0.', en: 'The links form a cycle, the depth is undefined and shown as 0.' },
};

// The check before a simulation: what the registry rules find in the model, then the button of the run (blocked while there are errors).
// The button only announces the request (the event "dslkit:simulate"); the runner of the simulation listens for it.
const checkSection = ({ el, root, lang, code, showLine }) => {
  const result = precheck(code);
  const section = el('section', 'model-panel__section model-panel__check');
  section.setAttribute('aria-labelledby', 'model-check-heading');
  const heading = el('h3', 'model-panel__subheading', pick(TEXTS.precheck, lang));
  heading.id = 'model-check-heading';
  section.append(heading);
  if (!result.supported) {
    section.append(el('p', 'model-panel__hint', pick(TEXTS.unsupported, lang)));
    return section;
  }
  if (result.problems.length === 0) section.append(el('p', 'model-panel__summary', pick(TEXTS.clean, lang)));
  const list = el('ul', 'model-panel__issues');
  result.problems.forEach((item) => {
    const row = el('li', `model-panel__issue model-panel__issue--${item.severity}`);
    const fix = describeRule(item.code, lang)?.fix;
    row.append(
      el('span', 'model-panel__level', ui(item.severity, {}, lang)),
      el('span', 'model-panel__text', [formatProblem(item, lang), fix].filter(Boolean).join('. ')),
    );
    const go = el('button', 'button button--small', pick(TEXTS.go, lang, { line: item.line }));
    go.type = 'button';
    go.addEventListener('click', () => showLine(item.line));
    row.append(go);
    list.append(row);
  });
  if (result.problems.length > 0) section.append(list);
  const run = el('button', 'button', pick(TEXTS.run, lang));
  run.type = 'button';
  run.disabled = result.errors > 0;
  run.addEventListener('click', () =>
    root.dispatchEvent(new root.defaultView.CustomEvent('dslkit:simulate', { bubbles: true, detail: { notation: result.notation } })),
  );
  section.append(run);
  if (result.errors > 0) {
    const note = el('p', 'model-panel__hint', pick(TEXTS.blocked, lang, { n: result.errors }));
    note.setAttribute('role', 'status');
    section.append(note);
  }
  return section;
};

// The content of the tab "Model" (a separate chunk, loaded on the first open): the metrics of the model that the code describes now.
export const render = ({ root, lang, body, code, showLine = () => false }) => {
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
  body.replaceChildren(checkSection({ el, root, lang, code, showLine }), section);
  return metrics;
};
