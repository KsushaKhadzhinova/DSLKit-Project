import { toDot, toMermaid, toPlantUml } from '../utils/dataParser.js';
import { normalizeLanguage } from '../utils/lang.js';
import { generators as classGenerators, parseClassModel, render as renderClass } from './class.js';
import { parseHeader, problem, sourceLines } from './common.js';
import { conformanceProblems } from './conformance.js';
import { applyRegistry } from './rules.js';
import { erGenerators, erd, idef1, idef1x, renderEr } from './er.js';
import { dag, graphNotation, parseGraphTheory } from './graphs.js';
import { archimate } from './archimate.js';
import { parseIdef0 } from './idef0.js';
import { strictProblems } from './strict.js';
import { TEMPLATES } from './templates.js';
import { TEMPLATES_RU } from './templates.ru.js';
import { renderIdef0 } from './idef0-render.js';
import { generators as sequenceGenerators, parseSequence, render as renderSequence } from './sequence.js';
import { activity, bpmn, dfd, gostFlow, idef3, petri, state, usecase } from './specs.js';
import { dmn } from './specs-dmn.js';
import { gantt } from './specs-gantt.js';
import { pert } from './pert.js';
import { wbs } from './wbs.js';
import { raci } from './raci.js';
import { c4, decision, epc, mindmap, network, nodetree, orgchart } from './specs-more.js';
import { communication, component, composite, deployment, idef5, object, overview, packages, profile } from './specs-uml.js';
import { generators as timingGenerators, parseTiming, render as renderTiming } from './timing.js';

export { analyzeDag, analyzeGraph, dijkstra, topologicalOrder } from './graphs.js';
export { MESSAGES, formatProblem } from './messages.js';
export { enabledTransitions, fire, initialMarking, isDeadlock } from './specs.js';
export { KEYWORDS, TEMPLATES } from './templates.js';
export { TEMPLATES_RU } from './templates.ru.js';

// A template is offered in two languages; the language of the page is the default, the second one stays one choice away.
export const TEMPLATE_LANGS = ['ru', 'en'];
const BY_LANGUAGE = { ru: TEMPLATES_RU, en: TEMPLATES };
export const templateFor = (key, lang = 'en') => {
  // The default of the argument is English, an unknown code is the default language of the site (see normalizeLanguage).
  const table = BY_LANGUAGE[normalizeLanguage(lang)];
  return Object.hasOwn(table, key) ? table[key] : undefined;
};

// A graph notation also tells its node and edge keywords, the palette of the editor is built from them.
const fromSpec = (impl) => ({
  parse: impl.parse,
  generators: impl.generators,
  render: impl.render,
  nodes: impl.spec?.nodes,
  edges: impl.spec?.edges,
  colors: true,
});
const entry = (short, ru, en, impl) => ({ short, name: { ru, en }, ...impl });

const idef4 = (lines, header) => {
  const model = parseClassModel(lines, header, 'idef4');
  model.classes
    .filter((cls) => cls.stereotype === 'interface')
    .forEach((cls) => model.problems.push(problem(cls.line, 'warning', 'idef4-construct', { what: `interface ${cls.id}` })));
  model.relations
    .filter((relation) => relation.kind === 'realization')
    .forEach((relation) => model.problems.push(problem(relation.line, 'warning', 'idef4-construct', { what: 'realization' })));
  return model;
};

// Every notation of the editor. `generators` lists the text formats it can be exported to; `render` draws it in the browser.
export const NOTATIONS = {
  idef0: entry('IDEF0', 'IDEF0 — функциональное моделирование', 'IDEF0 — function modelling', {
    parse: (lines, header, source) => parseIdef0(source),
    generators: { graphviz: toDot, mermaid: toMermaid, plantuml: toPlantUml },
    render: renderIdef0,
  }),
  idef1: entry('IDEF1', 'IDEF1 — информационное моделирование', 'IDEF1 — information modelling', { parse: idef1, generators: erGenerators, render: renderEr }),
  idef1x: entry('IDEF1X', 'IDEF1X — моделирование данных', 'IDEF1X — data modelling', { parse: idef1x, generators: erGenerators, render: renderEr }),
  idef3: entry('IDEF3', 'IDEF3 — потоки работ', 'IDEF3 — process flows', fromSpec(idef3)),
  idef4: entry('IDEF4', 'IDEF4 — объектно-ориентированное проектирование', 'IDEF4 — object-oriented design', {
    parse: idef4,
    generators: classGenerators,
    render: renderClass,
  }),
  idef5: entry('IDEF5', 'IDEF5 — онтологическое описание', 'IDEF5 — ontology description', fromSpec(idef5)),
  dfd: entry('DFD', 'DFD — диаграмма потоков данных', 'DFD — data flow diagram', fromSpec(dfd)),
  erd: entry('ERD', 'ERD — диаграмма «сущность — связь»', 'ERD — entity-relationship diagram', { parse: erd, generators: erGenerators, render: renderEr }),
  archimate: entry('ArchiMate', 'ArchiMate 3.2 — архитектура предприятия (экспериментальная)', 'ArchiMate 3.2 — enterprise architecture (experimental)', {
    ...fromSpec(archimate),
    experimental: true,
  }),
  bpmn: entry('BPMN', 'BPMN — бизнес-процессы', 'BPMN — business processes', fromSpec(bpmn)),
  petri: entry('Petri', 'Сети Петри', 'Petri nets', fromSpec(petri)),
  gost: entry('GOST', 'Блок-схема по ГОСТ 19.701-90', 'Flowchart (GOST 19.701-90)', fromSpec(gostFlow)),
  graph: entry('Graph', 'Графы', 'Graphs', { parse: parseGraphTheory, ...graphNotation }),
  dag: entry('DAG', 'DAG — ориентированный ациклический граф', 'DAG — directed acyclic graph', fromSpec(dag)),
  'uml-class': entry('UML · Class', 'UML — диаграмма классов', 'UML — class diagram', {
    parse: (lines, header) => parseClassModel(lines, header, 'uml-class'),
    generators: classGenerators,
    render: renderClass,
  }),
  'uml-object': entry('UML · Object', 'UML — диаграмма объектов', 'UML — object diagram', fromSpec(object)),
  'uml-component': entry('UML · Component', 'UML — диаграмма компонентов', 'UML — component diagram', fromSpec(component)),
  'uml-composite': entry('UML · Composite', 'UML — составная структура', 'UML — composite structure diagram', fromSpec(composite)),
  'uml-deployment': entry('UML · Deployment', 'UML — диаграмма развёртывания', 'UML — deployment diagram', fromSpec(deployment)),
  'uml-package': entry('UML · Package', 'UML — диаграмма пакетов', 'UML — package diagram', fromSpec(packages)),
  'uml-profile': entry('UML · Profile', 'UML — диаграмма профилей', 'UML — profile diagram', fromSpec(profile)),
  'uml-usecase': entry('UML · Use case', 'UML — диаграмма вариантов использования', 'UML — use case diagram', fromSpec(usecase)),
  'uml-activity': entry('UML · Activity', 'UML — диаграмма деятельности', 'UML — activity diagram', fromSpec(activity)),
  'uml-state': entry('UML · State', 'UML — диаграмма состояний', 'UML — state machine diagram', fromSpec(state)),
  'uml-sequence': entry('UML · Sequence', 'UML — диаграмма последовательности', 'UML — sequence diagram', {
    parse: parseSequence,
    generators: sequenceGenerators,
    render: renderSequence,
  }),
  'uml-communication': entry('UML · Communication', 'UML — диаграмма коммуникации', 'UML — communication diagram', fromSpec(communication)),
  'uml-timing': entry('UML · Timing', 'UML — диаграмма синхронизации', 'UML — timing diagram', {
    parse: parseTiming,
    generators: timingGenerators,
    render: renderTiming,
  }),
  'uml-overview': entry('UML · Overview', 'UML — обзор взаимодействий', 'UML — interaction overview diagram', fromSpec(overview)),
  mindmap: entry('Mind map', 'Ментальная карта', 'Mind map', fromSpec(mindmap)),
  orgchart: entry('Org chart', 'Организационная структура', 'Organisation chart', fromSpec(orgchart)),
  nodetree: entry('Node tree', 'IDEF0 — дерево узлов', 'IDEF0 — node tree', fromSpec(nodetree)),
  dmn: entry('DMN', 'DMN — требования к решениям (DRD)', 'DMN — decision requirements diagram (DRD)', fromSpec(dmn)),
  c4: entry(
    'C4',
    'C4 — контекст, контейнеры, компоненты, код, динамика, развёртывание',
    'C4 — context, containers, components, code, dynamic, deployment',
    fromSpec(c4),
  ),
  network: entry('Network', 'Схема компьютерной сети', 'Network diagram', fromSpec(network)),
  decision: entry('Decision', 'Дерево решений', 'Decision tree', fromSpec(decision)),
  pert: entry('PERT', 'PERT — сетевой график', 'PERT — network chart', fromSpec(pert)),
  raci: entry('RACI', 'RACI — матрица ответственности', 'RACI — responsibility matrix', { ...fromSpec(raci), colors: false }),
  wbs: entry('WBS', 'WBS — иерархическая структура работ', 'WBS — work breakdown structure', fromSpec(wbs)),
  epc: entry('eEPC', 'eEPC — цепочка процессов по событиям', 'eEPC — event-driven process chain', fromSpec(epc)),
  gantt: entry('Gantt', 'Диаграмма Ганта', 'Gantt chart', gantt),
};

export const NOTATION_KEYS = Object.keys(NOTATIONS);
const UML_KINDS = NOTATION_KEYS.filter((key) => key.startsWith('uml-')).map((key) => key.slice(4));
const BASE_NAMES = [...new Set(NOTATION_KEYS.map((key) => key.split('-')[0]))];

// The problems come in the order of the lines; the severity of each rule comes from the registry.
const sortProblems = (model, mode) => {
  model.problems = applyRegistry(model.problems, keyOf(model), mode)
    .map((item, index) => ({ item, index }))
    .sort((a, b) => a.item.line - b.item.line || a.index - b.index)
    .map(({ item }) => item);
  return model;
};

// Reads a source with a `diagram <notation> ["Title"]` first line. UML diagrams add the kind: `diagram uml class "Title"`.
// The mode is 'study' (every rule, the default) or 'standard' (only what the standard requires, see rules.js).
export const parseDiagram = (source, mode) => {
  const lines = sourceLines(source);
  const header = lines.length > 0 ? parseHeader(lines[0].text) : null;
  if (header === null) {
    const model = parseIdef0(source);
    model.problems.push(...strictProblems('idef0', model), ...conformanceProblems('idef0', model));
    // A text that IDEF0 cannot read is most likely another notation without its header: one clear message instead of a page of IDEF0 errors.
    const unread = model.problems.some((item) => item.code === 'syntax-short' || item.code === 'did-you-mean');
    if (unread) return { ...model, problems: [problem(lines[0].n, 'error', 'no-header')] };
    if (lines.length > 0) model.problems.unshift(problem(lines[0].n, 'warning', 'no-header-guess'));
    return sortProblems(model, mode);
  }
  const failed = (code, params) => ({ notation: null, kind: '', title: header.title, empty: true, problems: [problem(lines[0].n, 'error', code, params)] });
  let key = header.notation;
  const extra = [];
  if (key === 'uml') {
    if (header.kind === '') return failed('header-kind', { list: UML_KINDS.join(', ') });
    key = `uml-${header.kind}`;
    if (!Object.hasOwn(NOTATIONS, key)) return failed('header-kind-unknown', { name: header.kind, list: UML_KINDS.join(', ') });
  } else if (!Object.hasOwn(NOTATIONS, key)) return failed('header-unknown', { name: key, list: BASE_NAMES.join(', ') });
  else if (header.kind !== '') extra.push(problem(lines[0].n, 'warning', 'header-extra', { name: key, kind: header.kind }));
  const model = NOTATIONS[key].parse(lines.slice(1), header, source);
  model.notation = key;
  model.problems.unshift(...extra);
  if (!model.free) model.problems.push(...strictProblems(key, model), ...conformanceProblems(key, model));
  return sortProblems(model, mode);
};

const FALLBACK = ['plantuml', 'mermaid', 'graphviz'];
const keyOf = (model) => model.notation ?? 'idef0';

// The text format a notation can really produce: the wanted one, or the first it supports.
export const pickFormat = (model, wanted) => {
  const formats = Object.keys(NOTATIONS[keyOf(model)].generators);
  return formats.includes(wanted) ? wanted : FALLBACK.find((format) => formats.includes(format));
};

export const generate = (model, format) => NOTATIONS[keyOf(model)].generators[pickFormat(model, format)](model);

// Parsed diagrams are drawn by the renderer of their notation; a bare legacy IDEF0 model keeps the original box renderer.
export const hasLocalRenderer = (model) => model.notation !== undefined;
export const renderNotation = (model) => NOTATIONS[keyOf(model)].render(model);

export const notationName = (model, lang) => NOTATIONS[keyOf(model)].name[normalizeLanguage(lang)];
export const notationShort = (model) => NOTATIONS[keyOf(model)].short;
