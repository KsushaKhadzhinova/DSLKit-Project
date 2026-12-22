// @ts-nocheck -- type-check debt: remove this line when the file passes npm run typecheck
import { SAATY_SCALE, explainResult, problemErrors, reciprocal, sensitivity, solve, whyResult } from '../decision/methods.js';
import { methodName, toDsl, toMarkdown } from '../decision/report.js';
import { createDecisionStore } from '../decision/store.js';
import { TASK_KEYS, TASKS, taskProblem } from '../decision/tasks.js';
import { currentUser } from '../storage/accounts.js';
import { notify } from './toast.js';
import { pageLanguage } from '../utils/lang.js';

const TEXTS = {
  ru: {
    template: 'Шаблон задачи',
    method: 'Метод',
    criteria: 'Критерии и оценки',
    criterion: 'Критерий {n}: название',
    weight: 'Вес критерия {n}',
    direction: 'Что лучше для критерия {n}',
    more: 'больше',
    less: 'меньше',
    alternative: 'Альтернатива {n}: название',
    score: 'Оценка {a} по критерию {c}',
    removeCriterion: 'Убрать критерий {n}',
    removeAlternative: 'Убрать альтернативу {n}',
    addCriterion: 'Добавить критерий',
    addAlternative: 'Добавить альтернативу',
    alternatives: 'Альтернативы',
    pairs: 'Попарные сравнения критериев (шкала Саати)',
    pair: 'Насколько «{a}» важнее «{b}»',
    consistency: 'Отношение согласованности CR = {cr}, λmax = {lambda}.',
    inconsistent: 'CR больше 0,1: суждения противоречивы, пересмотрите сравнения.',
    consistent: 'Суждения согласованы (CR не больше 0,1).',
    result: 'Результат',
    ranking: 'Ранжирование',
    bars: 'Оценки альтернатив: {list}',
    sensitivity: 'Анализ чувствительности',
    sensitivityCriterion: 'Критерий',
    sensitivityNote: 'Вывод',
    sensitivityTable: 'Чувствительность: победитель при изменении веса критерия',
    sensitivityHint: 'Победитель при весе критерия 0, 0,1 … 1 (остальные веса сохраняют пропорции).',
    stable: 'победитель не меняется',
    changes: 'победитель меняется при весе {list}',
    export: 'Экспорт',
    copyMd: 'Скопировать Markdown',
    copyDsl: 'Скопировать диаграмму DSLKit',
    copied: 'Скопировано.',
    copyFailed: 'Не удалось скопировать.',
    open: 'Открыть диаграмму в редакторе',
    saveName: 'Название для сохранения',
    save: 'Сохранить задачу',
    saved: 'Задача «{name}» сохранена.',
    replaced: 'Шаблон заменил вашу правку таблицы.',
    restore: 'Вернуть прежнюю',
    volatile: 'Не сохранено в браузере: хранилище недоступно, задача «{name}» живёт только в этой вкладке. Скопируйте Markdown или диаграмму DSLKit.',
    evicted: 'Задач больше 30: самая старая «{name}» удалена.',
    saveFailed: 'Не удалось сохранить: введите название.',
    storage: 'Не удалось сохранить: нет места в браузере.',
    savedList: 'Сохранённые задачи',
    savedEmpty: 'Сохранённых задач пока нет.',
    load: 'Открыть',
    remove: 'Удалить',
    loaded: 'Задача «{name}» открыта.',
    removed: 'Задача удалена.',
    invalid: 'Задачу нельзя решить: нужны хотя бы один критерий с весом и две альтернативы с числовыми оценками.',
    place: 'место',
    tied: 'ничья',
    example: 'Загружен пример «Выбор нотации», метод «Взвешенная сумма». Результат ниже; поменяйте любое число и он пересчитается.',
    hint_wsm: 'Взвешенная сумма: оценки по каждому критерию приводятся к шкале 0…100 % (худшая 0, лучшая 100), умножаются на вес критерия и складываются.',
    hint_ahp:
      'AHP: важность критериев задаётся попарными сравнениями ниже (шкала Саати). Они подставляются из весов и пересчитываются при смене веса; можно выбрать свои, тогда проверьте согласованность CR.',
    hint_topsis: 'TOPSIS: побеждает вариант, который ближе всего к идеальному (лучшее по всем критериям) и дальше всего от худшего.',
    why_criteria: 'Добавьте хотя бы один критерий.',
    why_alternatives: 'Нужно минимум два варианта (альтернативы): сравнивать не с чем.',
    why_criterion: 'Вес критерия должен быть числом не меньше 0.',
    why_scores: 'Заполните все оценки числами.',
    why_weights: 'У хотя бы одного критерия вес должен быть больше 0.',
    noteOff: 'AHP: критерии с весом 0 отключены и не влияют на результат: {names}.',
    noteScaled:
      'AHP: в критерии «{names}» есть оценка 0 или меньше, а доля обратного значения для нуля не определена. Оценки этого критерия приведены к шкале от худшей к лучшей, чтобы ноль не давал бесконечного выигрыша.',
  },
  en: {
    template: 'Task template',
    method: 'Method',
    criteria: 'Criteria and scores',
    criterion: 'Criterion {n}: name',
    weight: 'Weight of criterion {n}',
    direction: 'What is better for criterion {n}',
    more: 'more',
    less: 'less',
    alternative: 'Alternative {n}: name',
    score: 'Score of {a} on {c}',
    removeCriterion: 'Remove criterion {n}',
    removeAlternative: 'Remove alternative {n}',
    addCriterion: 'Add a criterion',
    addAlternative: 'Add an alternative',
    alternatives: 'Alternatives',
    pairs: 'Pairwise comparison of criteria (Saaty scale)',
    pair: 'How much more important is "{a}" than "{b}"',
    consistency: 'Consistency ratio CR = {cr}, λmax = {lambda}.',
    inconsistent: 'CR is above 0.1: the judgements contradict each other, revise the comparisons.',
    consistent: 'The judgements are consistent (CR is at most 0.1).',
    result: 'Result',
    ranking: 'Ranking',
    bars: 'Scores of the alternatives: {list}',
    sensitivity: 'Sensitivity analysis',
    sensitivityCriterion: 'Criterion',
    sensitivityNote: 'Conclusion',
    sensitivityTable: 'Sensitivity: the winner when the weight of a criterion changes',
    sensitivityHint: 'The winner when the weight of a criterion is 0, 0.1 … 1 (the other weights keep their proportions).',
    stable: 'the winner does not change',
    changes: 'the winner changes at the weight {list}',
    export: 'Export',
    copyMd: 'Copy Markdown',
    copyDsl: 'Copy the DSLKit diagram',
    copied: 'Copied.',
    copyFailed: 'Could not copy.',
    open: 'Open the diagram in the editor',
    saveName: 'Name to save under',
    save: 'Save the task',
    saved: 'The task "{name}" is saved.',
    replaced: 'The template replaced your edits of the table.',
    restore: 'Bring them back',
    volatile: 'Not saved in the browser: storage is unavailable, the task "{name}" lives only in this tab. Copy the Markdown or the DSLKit diagram.',
    evicted: 'More than 30 tasks: the oldest "{name}" was removed.',
    saveFailed: 'Not saved: enter a name.',
    storage: 'Not saved: the browser has no room.',
    savedList: 'Saved tasks',
    savedEmpty: 'No saved tasks yet.',
    load: 'Open',
    remove: 'Delete',
    loaded: 'The task "{name}" is open.',
    removed: 'The task is deleted.',
    invalid: 'The task cannot be solved: it needs at least one criterion with a weight and two alternatives with numeric scores.',
    place: 'place',
    tied: 'tie',
    example: 'The example "Choice of a notation" with the weighted sum is loaded. The result is below; change any number and it is recalculated.',
    hint_wsm:
      'Weighted sum: the scores of every criterion are scaled to 0…100 % (the worst is 0, the best is 100), multiplied by the weight of the criterion and added up.',
    hint_ahp:
      'AHP: the importance of the criteria is set by the pairwise comparisons below (Saaty scale). They are filled in from the weights and recalculated when a weight changes; you can choose your own, then check the consistency CR.',
    hint_topsis: 'TOPSIS: the winner is the option closest to the ideal one (the best on every criterion) and farthest from the worst one.',
    why_criteria: 'Add at least one criterion.',
    why_alternatives: 'At least two options (alternatives) are needed: there is nothing to compare.',
    why_criterion: 'The weight of a criterion must be a number that is 0 or more.',
    why_scores: 'Fill in all the scores with numbers.',
    why_weights: 'At least one criterion must have a weight above 0.',
    noteOff: 'AHP: criteria with the weight 0 are switched off and do not affect the result: {names}.',
    noteScaled:
      'AHP: the criterion "{names}" has a score of 0 or below, and the share of an inverse of zero is undefined. Its scores are scaled from the worst to the best so that a zero does not win infinitely.',
  },
};
const SAATY_LABELS = SAATY_SCALE.map((value) => (value >= 1 ? String(value) : `1/${Math.round(1 / value)}`));
const SVG = 'http://www.w3.org/2000/svg';
const SHARE_KEY = 's=';

// The ratio of two weights as the nearest number of the Saaty scale (compared on the log scale).
export const nearestSaaty = (ratio) => {
  const target = Math.log(ratio > 0 && Number.isFinite(ratio) ? ratio : 1);
  return SAATY_SCALE.reduce((best, value) => (Math.abs(Math.log(value) - target) < Math.abs(Math.log(best) - target) ? value : best), 1);
};

const percent = (value) => `${Math.round(value * 1000) / 10} %`;

// The decision page: the table of criteria and alternatives, three methods, the pairwise comparisons of AHP with its consistency,
// the ranking with bars, the sensitivity of the winner, the export and the tasks kept in the browser.
export const initDecision = ({ root = document, storage, clipboard } = {}) => {
  const table = root.querySelector('[data-decision-table]');
  if (!table) return null;
  const view = root.defaultView;
  const lang = pageLanguage(root);
  const t = (key, params = {}) => TEXTS[lang][key].replace(/\{(\w+)\}/g, (_, name) => params[name]);
  const store = createDecisionStore({ storage });
  const q = (selector) => root.querySelector(selector);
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
  const templateBox = q('[data-decision-template]');
  const methodBox = q('[data-decision-method]');
  const nameBox = q('[data-decision-name]');
  const pairsBox = q('[data-decision-pairs]');
  const resultBox = q('[data-decision-result]');
  const sensitivityBox = q('[data-decision-sensitivity]');
  const savedList = q('[data-decision-saved]');
  const openLink = q('[data-decision-open]');
  const status = q('.decision__status');
  const methodHint = q('[data-decision-method-hint]');
  const writeClipboard = clipboard ?? { writeText: (text) => view.navigator.clipboard.writeText(text) };

  let problem = taskProblem('notation', lang);
  let method = 'wsm';
  let pairs = {};
  let last = null;

  const say = (text, kind) => {
    status.textContent = text;
    if (text !== '') notify(root, text, kind);
    return text;
  };

  TASK_KEYS.forEach((key) => templateBox.append(Object.assign(el('option', '', TASKS[key].title[lang]), { value: key })));
  ['wsm', 'ahp', 'topsis'].forEach((key) => methodBox.append(Object.assign(el('option', '', methodName(key, lang)), { value: key })));

  const defaultPairs = () => {
    pairs = {};
    problem.criteria.forEach((a, i) =>
      problem.criteria.forEach((b, j) => {
        if (i < j) pairs[`${i}-${j}`] = nearestSaaty(a.weight / b.weight);
      }),
    );
  };
  const matrix = () => {
    const n = problem.criteria.length;
    return reciprocal(Array.from({ length: n }, (_, i) => Array.from({ length: n }, (__, j) => (i < j ? pairs[`${i}-${j}`] : 0))));
  };

  // ----- the table
  const field = (value, label, type = 'text') => {
    const node = el('input', 'decision__input');
    node.type = type;
    node.value = String(value);
    node.setAttribute('aria-label', label);
    if (type === 'number') node.step = 'any';
    return node;
  };
  const renderTable = () => {
    const head = el('tr');
    head.append(el('th', 'decision__corner', t('alternatives')));
    problem.criteria.forEach((criterion, c) => {
      const cell = el('th', 'decision__head');
      const name = field(criterion.name, t('criterion', { n: c + 1 }));
      name.dataset.decisionCriterion = String(c);
      const weight = field(criterion.weight, t('weight', { n: c + 1 }), 'number');
      weight.min = '0';
      weight.dataset.decisionWeight = String(c);
      const direction = el('select', 'decision__select');
      direction.setAttribute('aria-label', t('direction', { n: c + 1 }));
      direction.dataset.decisionDirection = String(c);
      direction.append(Object.assign(el('option', '', t('more')), { value: 'max' }), Object.assign(el('option', '', t('less')), { value: 'min' }));
      direction.value = criterion.direction;
      const remove = button('×', 'button button--icon');
      remove.setAttribute('aria-label', t('removeCriterion', { n: c + 1 }));
      remove.dataset.decisionRemoveCriterion = String(c);
      const line = el('div', 'decision__name');
      line.append(name, remove);
      cell.append(line, weight, direction);
      head.append(cell);
    });
    const rows = problem.alternatives.map((alternative, a) => {
      const row = el('tr');
      const first = el('th', 'decision__row-head');
      const name = field(alternative.name, t('alternative', { n: a + 1 }));
      name.dataset.decisionAlternative = String(a);
      const remove = button('×', 'button button--icon');
      remove.setAttribute('aria-label', t('removeAlternative', { n: a + 1 }));
      remove.dataset.decisionRemoveAlternative = String(a);
      const line = el('div', 'decision__name');
      line.append(name, remove);
      first.append(line);
      row.append(first);
      alternative.scores.forEach((score, c) => {
        const cell = el('td');
        const input = field(score, t('score', { a: alternative.name, c: problem.criteria[c].name }), 'number');
        input.dataset.decisionScore = `${a}-${c}`;
        cell.append(input);
        row.append(cell);
      });
      return row;
    });
    table.replaceChildren(el('thead'), el('tbody'));
    table.tHead.append(head);
    table.tBodies[0].append(...rows);
  };

  // ----- AHP: the comparisons of criteria
  const renderPairs = () => {
    pairsBox.hidden = method !== 'ahp';
    if (method !== 'ahp') return;
    const rows = [];
    problem.criteria.forEach((a, i) =>
      problem.criteria.forEach((b, j) => {
        if (i >= j) return;
        const row = el('li', 'decision__pair');
        const label = el('label', 'decision__pair-label', t('pair', { a: a.name, b: b.name }));
        const select = el('select', 'decision__select');
        select.dataset.decisionPair = `${i}-${j}`;
        select.id = `decision-pair-${i}-${j}`;
        label.htmlFor = select.id;
        SAATY_SCALE.forEach((value, k) => select.append(Object.assign(el('option', '', SAATY_LABELS[k]), { value: String(value) })));
        select.value = String(pairs[`${i}-${j}`]);
        row.append(label, select);
        rows.push(row);
      }),
    );
    pairsBox.querySelector('[data-decision-pair-list]').replaceChildren(...rows);
  };

  // ----- reading the table back into the problem
  const readProblem = () => {
    const number = (node) => (node.value.trim() === '' ? Number.NaN : Number(node.value));
    problem = {
      title: problem.title,
      criteria: problem.criteria.map((criterion, c) => ({
        name: table.querySelector(`[data-decision-criterion="${c}"]`).value,
        weight: number(table.querySelector(`[data-decision-weight="${c}"]`)),
        direction: table.querySelector(`[data-decision-direction="${c}"]`).value,
      })),
      alternatives: problem.alternatives.map((alternative, a) => ({
        name: table.querySelector(`[data-decision-alternative="${a}"]`).value,
        scores: alternative.scores.map((_, c) => number(table.querySelector(`[data-decision-score="${a}-${c}"]`))),
      })),
    };
  };

  // ----- the result
  const bars = (result) => {
    const svg = root.createElementNS(SVG, 'svg');
    const height = 26;
    svg.setAttribute('viewBox', `0 0 320 ${result.ranking.length * height}`);
    svg.setAttribute('class', 'decision__chart');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', t('bars', { list: result.ranking.map((item) => `${item.name} ${percent(item.score)}`).join(', ') }));
    const top = Math.max(0.0001, ...result.ranking.map((item) => item.score));
    result.ranking.forEach((item, row) => {
      const rect = root.createElementNS(SVG, 'rect');
      rect.setAttribute('class', row === 0 ? 'decision__bar decision__bar--best' : 'decision__bar');
      rect.setAttribute('x', '0');
      rect.setAttribute('y', String(row * height + 4));
      rect.setAttribute('height', '16');
      rect.setAttribute('width', String(Math.max(2, (item.score / top) * 300)));
      svg.append(rect);
    });
    return svg;
  };

  const render = () => {
    const errors = problemErrors(problem);
    resultBox.replaceChildren();
    sensitivityBox.replaceChildren();
    last = null;
    if (errors.length > 0) {
      resultBox.append(el('p', 'decision__warning', `${t('invalid')} ${errors.map((code) => t(`why_${code}`)).join(' ')}`));
      return null;
    }
    const result = solve(problem, method, matrix());
    last = result;
    const list = el('ol', 'decision__ranking');
    list.append(...result.ranking.map((item) => el('li', '', `${item.name} — ${percent(item.score)}${item.tied ? ` (${t('tied')})` : ''}`)));
    resultBox.append(list, bars(result), el('p', 'decision__explain', `${explainResult(problem, result, lang)} ${whyResult(problem, result, lang)}`));
    if (method === 'ahp') {
      resultBox.append(el('p', 'decision__cr', t('consistency', { cr: result.cr, lambda: result.lambda })));
      resultBox.append(el('p', result.warning ? 'decision__warning' : 'decision__ok', t(result.warning ? 'inconsistent' : 'consistent')));
      if (result.notes.off.length > 0) resultBox.append(el('p', 'decision__warning', t('noteOff', { names: result.notes.off.join(', ') })));
      if (result.notes.scaled.length > 0) resultBox.append(el('p', 'decision__warning', t('noteScaled', { names: result.notes.scaled.join(', ') })));
    }
    const sens = sensitivity(problem, method, 10, matrix());
    const body = el('tbody');
    sens.forEach((item) => {
      const row = el('tr');
      row.append(el('th', '', item.criterion), ...item.points.map((point) => el('td', '', point.winner)));
      row.append(el('td', 'decision__note', item.stable ? t('stable') : t('changes', { list: item.changes.join(', ') })));
      body.append(row);
    });
    const header = el('tr');
    header.append(
      el('th', 'visually-hidden', t('sensitivityCriterion')),
      ...sens[0].points.map((point) => el('th', '', String(point.weight))),
      el('th', 'visually-hidden', t('sensitivityNote')),
    );
    const thead = el('thead');
    thead.append(header);
    const sensTable = el('table', 'decision__table decision__table--sensitivity');
    sensTable.append(thead, body);
    const scroll = el('div', 'decision__scroll');
    // A scrolling area must be reachable from the keyboard and named for a screen reader.
    scroll.setAttribute('tabindex', '0');
    scroll.setAttribute('role', 'region');
    scroll.setAttribute('aria-label', t('sensitivityTable'));
    scroll.append(sensTable);
    sensitivityBox.append(el('p', 'decision__hint', t('sensitivityHint')), scroll);
    openLink.href = `editor.html#${SHARE_KEY}${pack(toDsl(problem, result, lang))}`;
    return result;
  };
  const pack = (text) =>
    view
      .btoa(String.fromCharCode(...new TextEncoder().encode(text)))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replace(/=+$/, '');

  const showHint = () => {
    methodHint.textContent = t(`hint_${method}`);
  };
  const recalc = (event) => {
    readProblem();
    // In AHP the weights are the starting comparisons: a changed weight must change the result, so the comparisons follow it.
    if (event?.target.matches('[data-decision-weight]')) defaultPairs();
    renderPairs();
    return render();
  };
  const setProblem = (next) => {
    problem = next;
    defaultPairs();
    renderTable();
    renderPairs();
    return render();
  };

  // ----- saved tasks
  const renderSaved = () => {
    const items = store.list(currentUser(storage));
    savedList.replaceChildren(
      ...(items.length > 0
        ? items.map((entry) => {
            const row = el('li', 'decision__saved-item');
            const open = button(`${t('load')}: ${entry.name}`);
            open.dataset.decisionLoad = entry.id;
            const remove = button(t('remove'));
            remove.dataset.decisionDelete = entry.id;
            row.append(open, remove);
            return row;
          })
        : [el('li', 'decision__empty', t('savedEmpty'))]),
    );
  };

  // ----- wiring
  table.addEventListener('input', recalc);
  table.addEventListener('change', recalc);
  table.addEventListener('click', (event) => {
    const criterion = event.target.closest('[data-decision-remove-criterion]');
    const alternative = event.target.closest('[data-decision-remove-alternative]');
    if (!criterion && !alternative) return;
    readProblem();
    if (criterion) {
      const at = Number(criterion.dataset.decisionRemoveCriterion);
      problem.criteria.splice(at, 1);
      problem.alternatives.forEach((item) => item.scores.splice(at, 1));
    } else problem.alternatives.splice(Number(alternative.dataset.decisionRemoveAlternative), 1);
    setProblem(problem);
  });
  q('[data-decision-add-criterion]').addEventListener('click', () => {
    readProblem();
    problem.criteria.push({ name: `${t('criterion', { n: problem.criteria.length + 1 }).split(':')[0]}`, weight: 1, direction: 'max' });
    problem.alternatives.forEach((item) => item.scores.push(5));
    setProblem(problem);
  });
  q('[data-decision-add-alternative]').addEventListener('click', () => {
    readProblem();
    problem.alternatives.push({ name: `${t('alternative', { n: problem.alternatives.length + 1 }).split(':')[0]}`, scores: problem.criteria.map(() => 5) });
    setProblem(problem);
  });
  // A task that was edited is not thrown away by another template, the example or a saved task: the notice offers it back.
  let applied = null;
  const swap = (next) => {
    readProblem();
    const previous = problem;
    const edited = applied !== null && JSON.stringify(previous) !== applied;
    setProblem(next);
    applied = JSON.stringify(problem);
    if (edited) notify(root, t('replaced'), 'info', { label: t('restore'), run: () => swap(previous) });
  };
  templateBox.addEventListener('change', () => swap(taskProblem(templateBox.value, lang)));
  methodBox.addEventListener('change', () => {
    method = methodBox.value;
    showHint();
    renderPairs();
    render();
  });
  pairsBox.addEventListener('change', (event) => {
    const select = event.target;
    pairs[select.dataset.decisionPair] = Number(select.value);
    render();
  });
  q('[data-decision-example]').addEventListener('click', () => {
    templateBox.value = 'notation';
    method = 'wsm';
    methodBox.value = method;
    showHint();
    swap(taskProblem('notation', lang));
    say(t('example'), 'info');
    // Moves the reader to the result; focus scrolls the page there.
    resultBox.tabIndex = -1;
    resultBox.focus();
  });
  const copy = async (text) => {
    try {
      await writeClipboard.writeText(text);
      return say(t('copied'), 'success');
    } catch {
      return say(t('copyFailed'), 'error');
    }
  };
  q('[data-decision-copy-md]').addEventListener('click', () => (last ? copy(toMarkdown(problem, last, lang)) : say(t('invalid'), 'error')));
  q('[data-decision-copy-dsl]').addEventListener('click', () => (last ? copy(toDsl(problem, last, lang)) : say(t('invalid'), 'error')));
  q('[data-decision-save]').addEventListener('click', () => {
    const result = store.save(currentUser(storage), nameBox.value, { problem, method, pairs });
    if (!result.ok) return say(t(result.error === 'name' ? 'saveFailed' : 'storage'), 'error');
    renderSaved();
    if (storage.volatile) return say(t('volatile', { name: result.entry.name }), 'error');
    const gone = result.evicted === null ? '' : ` ${t('evicted', { name: result.evicted })}`;
    return say(`${t('saved', { name: result.entry.name })}${gone}`, 'success');
  });
  savedList.addEventListener('click', (event) => {
    const user = currentUser(storage);
    const load = event.target.closest('[data-decision-load]');
    const remove = event.target.closest('[data-decision-delete]');
    if (load) {
      const entry = store.list(user).find((item) => item.id === load.dataset.decisionLoad);
      method = entry.state.method;
      methodBox.value = method;
      showHint();
      nameBox.value = entry.name;
      swap(entry.state.problem);
      pairs = entry.state.pairs;
      renderPairs();
      render();
      say(t('loaded', { name: entry.name }), 'info');
    } else if (remove) {
      store.remove(user, remove.dataset.decisionDelete);
      renderSaved();
      say(t('removed'), 'info');
    }
  });

  showHint();
  setProblem(problem);
  applied = JSON.stringify(problem);
  renderSaved();
  return { setProblem, recalc, render, method: () => method, problem: () => problem, last: () => last };
};
