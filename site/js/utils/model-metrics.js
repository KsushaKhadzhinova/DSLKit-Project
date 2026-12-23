import { parseDiagram } from '../notations/index.js';
import { pick } from './lang.js';

// The metrics of a diagram model: how many elements and links it has, how dense it is and how deep. Deterministic, no network.
// Every notation keeps its elements and links under its own names; the first collection found is the one counted.
const NODE_KEYS = ['nodes', 'entities', 'classes', 'participants', 'boxes', 'vertices', 'lifelines'];
const EDGE_KEYS = ['edges', 'relations', 'messages', 'arrows'];
const collection = (model, keys) => model[keys.find((key) => Array.isArray(model[key]))] ?? [];

// The elements and links of a model, whatever the notation calls them. Timing events sit on lifelines and link nothing.
export const modelParts = (model) => ({ nodes: collection(model, NODE_KEYS), links: collection(model, EDGE_KEYS) });

// The longest chain of links, counted in links; null when the links form a cycle.
const depthOf = (ids, links) => {
  const next = new Map(ids.map((id) => [id, []]));
  links.forEach(({ from, to }) => next.get(from).push(to));
  const memo = new Map();
  const visiting = new Set();
  const walk = (id) => {
    if (memo.has(id)) return memo.get(id);
    if (visiting.has(id)) return null;
    visiting.add(id);
    let best = 0;
    for (const target of next.get(id)) {
      const below = walk(target);
      if (below === null) return null;
      best = Math.max(best, below + 1);
    }
    visiting.delete(id);
    memo.set(id, best);
    return best;
  };
  let deepest = 0;
  for (const id of ids) {
    const value = walk(id);
    if (value === null) return null;
    deepest = Math.max(deepest, value);
  }
  return deepest;
};

export const modelMetrics = (model) => {
  const ids = [...new Set(collection(model, NODE_KEYS).map((node) => node.id))];
  const known = new Set(ids);
  const links = collection(model, EDGE_KEYS).filter((link) => known.has(link.from) && known.has(link.to));
  const degree = new Map(ids.map((id) => [id, 0]));
  links.forEach(({ from, to }) => {
    degree.set(from, degree.get(from) + 1);
    if (to !== from) degree.set(to, degree.get(to) + 1);
  });
  const depth = depthOf(ids, links);
  const problems = model.problems ?? [];
  return {
    nodes: ids.length,
    links: links.length,
    density: ids.length > 1 ? Math.round((links.length / (ids.length * (ids.length - 1))) * 1000) / 1000 : 0,
    depth: depth ?? 0,
    cyclic: depth === null,
    isolated: ids.filter((id) => degree.get(id) === 0).length,
    maxDegree: Math.max(0, ...degree.values()),
    errors: problems.filter((item) => item.severity === 'error').length,
    warnings: problems.filter((item) => item.severity === 'warning').length,
  };
};

export const codeMetrics = (code) => modelMetrics(parseDiagram(code));

const LABELS = {
  nodes: { ru: 'Элементов', en: 'Elements' },
  links: { ru: 'Связей', en: 'Links' },
  density: { ru: 'Плотность', en: 'Density' },
  depth: { ru: 'Глубина', en: 'Depth' },
  cyclic: { ru: 'Есть цикл', en: 'Has a cycle' },
  isolated: { ru: 'Без связей', en: 'Unlinked' },
  maxDegree: { ru: 'Макс. степень', en: 'Max degree' },
  errors: { ru: 'Ошибок', en: 'Errors' },
  warnings: { ru: 'Предупреждений', en: 'Warnings' },
};
const YES = { ru: 'да', en: 'yes' };
const NO = { ru: 'нет', en: 'no' };

// The metrics as rows [label, value] in the language of the page.
export const metricRows = (metrics, lang = 'ru') =>
  Object.keys(LABELS).map((key) => [pick(LABELS[key], lang), key === 'cyclic' ? pick(metrics[key] ? YES : NO, lang) : String(metrics[key])]);
