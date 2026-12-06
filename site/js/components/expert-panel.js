import { expertStore } from '../expert/bases.js';
import { reviewDiagram } from '../expert/review.js';

const TEXTS = {
  ru: {
    intro: 'Эксперт читает код диаграммы и подсказывает, что в нём можно исправить. Он работает по понятным правилам, а не нейросеть.',
    run: 'Проверить диаграмму',
    open: 'Открыть подробно',
    summary: 'Найдено подсказок: {n}.',
    clean: 'Подсказок нет: диаграмма прошла проверку правил.',
    empty: 'Диаграмма пока пуста. Добавьте код в редактор и проверьте снова.',
    why: 'Почему так',
    where: 'Где в коде: {lines}',
    goto: 'Показать в коде: {lines}',
    high: 'Важно',
    medium: 'Средне',
    low: 'Мелочь',
    certainty: 'уверенность {cf} %',
    list: 'Подсказки эксперта',
  },
  en: {
    intro: 'The expert reads the code of the diagram and suggests what to fix. It works by clear rules and is not a neural network.',
    run: 'Check the diagram',
    open: 'Open in detail',
    summary: 'Tips found: {n}.',
    clean: 'No tips: the diagram passed the rules.',
    empty: 'The diagram is empty so far. Add code to the editor and check again.',
    why: 'Why',
    where: 'Where in the code: {lines}',
    goto: 'Show in the code: {lines}',
    high: 'Important',
    medium: 'Medium',
    low: 'Minor',
    certainty: 'certainty {cf} %',
    list: 'Tips of the expert',
  },
};

// The tab "Expert" under the code: the review of the diagram on the screen by the rules of the expert system, with the reasons.
// Every tip has a severity word (not colour alone), the lines it is about (a button that shows them in the code) and the reason.
export const createExpertPanel = ({ root, lang, storage, getCode, showLine }) => {
  const t = (key, params = {}) => TEXTS[lang][key].replace(/\{(\w+)\}/g, (_, name) => params[name]);
  const el = (tag, className, text) => {
    const node = root.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const store = expertStore(storage);
  const node = el('section', 'expert-panel problems__extra');
  const intro = el('p', 'expert-panel__intro', t('intro'));
  const actions = el('div', 'expert-panel__actions');
  const run = el('button', 'button button--primary', t('run'));
  run.type = 'button';
  const link = el('a', 'button', t('open'));
  link.href = 'expert.html';
  actions.append(run, link);
  const summary = el('p', 'expert-panel__summary');
  summary.setAttribute('role', 'status');
  const list = el('ul', 'expert-panel__list');
  list.setAttribute('aria-label', t('list'));
  node.append(intro, actions, summary, list);

  const card = (item) => {
    const row = el('li', `expert-panel__item expert-panel__item--${item.priority}`);
    row.append(el('span', 'expert-panel__badge', t(item.priority)), el('p', 'expert-panel__text', item.text));
    if (item.lines.length > 0) {
      const lines = item.lines.join(', ');
      const go = el('button', 'button button--ghost expert-panel__where', t('where', { lines }));
      go.type = 'button';
      go.setAttribute('aria-label', t('goto', { lines }));
      go.addEventListener('click', () => showLine(item.lines[0]));
      row.append(go);
    }
    const details = el('details', 'expert-panel__why');
    details.append(el('summary', '', t('why')), el('p', '', `${item.reason} (${t('certainty', { cf: Math.round(item.cf * 100) })})`));
    row.append(details);
    return row;
  };

  const refresh = () => {
    const code = getCode();
    if (code.trim() === '') {
      summary.textContent = t('empty');
      list.replaceChildren();
      return null;
    }
    const review = reviewDiagram(code, lang, store.rules('review'));
    summary.textContent = review.recommendations.length > 0 ? t('summary', { n: review.recommendations.length }) : t('clean');
    list.replaceChildren(...review.recommendations.map(card));
    return review;
  };
  run.addEventListener('click', refresh);
  return { node, refresh };
};
