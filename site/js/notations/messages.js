import { fillText, normalizeLanguage } from '../utils/lang.js';
import { RULE_MESSAGES } from './rules.js';

// Problem texts in Russian (the source language of the site) and English. {name} is replaced from the problem parameters.
export const MESSAGES = {
  ...RULE_MESSAGES,
  // Lines that were not read are not rules of a notation: they have no source and no fix.
  syntax: { ru: 'Строка не распознана: «{text}»', en: 'Unrecognized line: "{text}"' },
  'did-you-mean': { ru: 'Строка не распознана. Возможно, «{word}»?', en: 'Unrecognized line. Did you mean "{word}"?' },
  'syntax-short': { ru: 'Строка не распознана', en: 'Unrecognized line' },
};

// Texts of the problems panel and the status bar.
export const UI = {
  status: { ru: 'Проблем: {n} (ошибки: {e}, предупреждения: {w})', en: 'Problems: {n} (errors: {e}, warnings: {w})' },
  clean: { ru: 'Проблем нет', en: 'No problems' },
  error: { ru: 'Ошибка', en: 'Error' },
  warning: { ru: 'Предупреждение', en: 'Warning' },
  info: { ru: 'Сведения', en: 'Info' },
  banner: { ru: 'Ошибок: {n}', en: 'Errors: {n}' },
  fallback: { ru: 'Выбранный движок не рисует эту нотацию, использован {label}.', en: 'The chosen engine cannot draw this notation, {label} was used.' },
  notation: { ru: 'Диаграмма: {name}', en: 'Diagram: {name}' },
  strictness: { ru: 'Строгость проверки', en: 'Check strictness' },
  strict: { ru: 'Строго: ошибки, предупреждения, советы', en: 'Strict: errors, warnings, hints' },
  relaxed: { ru: 'Мягко: ошибки как предупреждения', en: 'Relaxed: errors as warnings' },
  advice: { ru: 'Советы: всё как совет', en: 'Advice: everything as a hint' },
  modeStrict: { ru: 'Строгая нотация', en: 'Strict notation' },
  modeFree: { ru: 'Свободный режим', en: 'Free mode' },
  modeLabel: { ru: 'Режим диаграммы', en: 'Diagram mode' },
  modeFreeNote: {
    ru: 'Свободный режим: правила нотации не проверяются, диаграмма не соответствует стандарту.',
    en: 'Free mode: the rules of the notation are not checked, the diagram does not conform to the standard.',
  },
  modeBack: { ru: 'Строгая нотация: нарушений правил {n}, ничего не исправлено.', en: 'Strict notation: {n} rule violations, nothing was changed.' },
  softShow: { ru: 'Подсказки правил: {n}', en: 'Rule hints: {n}' },
  tab: { ru: 'Проблемы: {n}', en: 'Problems: {n}' },
  template: { ru: 'Шаблон диаграммы', en: 'Diagram template' },
  tooLarge: {
    ru: 'Код слишком большой ({kb} КБ): разбор отключён, чтобы вкладка не зависла. Предел — {max} КБ, разделите диаграмму на части.',
    en: 'The code is too large ({kb} KB): parsing is off so the tab does not freeze. The limit is {max} KB, split the diagram into parts.',
  },
  drawFailed: { ru: 'Не удалось построить изображение диаграммы.', en: 'The diagram image could not be built.' },
};

const fill = (template, params, lang) => fillText(template, params, lang);

// The graph analysis hands over "yes" and "no"; each language has its own words for them.
const FLAGS = { ru: { yes: 'да', no: 'нет' }, en: { yes: 'yes', no: 'no' } };
const GRAPH_FLAGS = new Set(['graph-summary', 'graph-structure']);
const localizeFlags = (item, language) =>
  GRAPH_FLAGS.has(item.code) ? Object.fromEntries(Object.entries(item.params).map(([key, value]) => [key, FLAGS[language][value] ?? value])) : item.params;

export const formatProblem = (item, lang) => {
  const language = normalizeLanguage(lang);
  return fill(MESSAGES[item.code][language], localizeFlags(item, language), language);
};

export const ui = (key, params, lang) => fill(UI[key][normalizeLanguage(lang)], params, lang);
