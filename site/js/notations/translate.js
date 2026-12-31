import { checkAiCode } from '../utils/ai-check.js';
import { pick } from '../utils/lang.js';
import { parseDiagram } from './index.js';

// A translation of a diagram from one notation to another. The routes below are made by rules, without AI: the same source always
// gives the same result. Everything the target notation cannot hold is listed as a loss, and the result is read again by the
// parser of the target notation, so the registry rules (the same as in the editor) decide whether it is a correct diagram.

const LOSS_TEXT = {
  'pools-dropped': { ru: 'Пулы и дорожки не переносятся: {items}', en: 'Pools and lanes are not carried over: {items}' },
  'messages-dropped': { ru: 'Потоки сообщений не переносятся: {items}', en: 'Message flows are not carried over: {items}' },
  'merge-removed': {
    ru: 'Слияние ветвей убрано: в блок-схеме линии просто сходятся в следующем блоке: {items}',
    en: 'A merge was removed: in a flowchart the lines simply meet at the next block: {items}',
  },
  'inclusive-gateway': { ru: 'Включающий шлюз стал обычным решением: {items}', en: 'An inclusive gateway became a plain decision: {items}' },
  'event-type': { ru: 'Промежуточное событие стало соединителем: {items}', en: 'An intermediate event became a connector: {items}' },
  'shape-lost': { ru: 'Специальная форма блока заменена задачей: {items}', en: 'A special block shape was replaced by a task: {items}' },
  'comments-dropped': { ru: 'Комментарии и соединители не переносятся: {items}', en: 'Comments and connectors are not carried over: {items}' },
  'connector-event': { ru: 'Соединитель стал промежуточным событием: {items}', en: 'A connector became an intermediate event: {items}' },
  'entity-keys': {
    ru: 'Ключи и ограничения (pk, fk, unique, notnull) не имеют записи в классах: {items}',
    en: 'Keys and constraints (pk, fk, unique, notnull) have no place in classes: {items}',
  },
  'many-to-many': {
    ru: 'Связь «многие ко многим» осталась ассоциацией, таблица связи не создана: {items}',
    en: 'A many-to-many link stayed one association, no junction table was made: {items}',
  },
  'methods-dropped': { ru: 'Операции классов не переносятся: {items}', en: 'Operations of classes are not carried over: {items}' },
  'modifiers-dropped': {
    ru: 'Видимость, static, abstract и производность не переносятся: {items}',
    en: 'Visibility, static, abstract and derived marks are not carried over: {items}',
  },
  'class-kind': { ru: 'Интерфейсы не имеют таблиц и пропущены: {items}', en: 'Interfaces have no tables and were skipped: {items}' },
  'relations-dropped': { ru: 'Связи без аналога в ERD пропущены: {items}', en: 'Relations without an ERD counterpart were skipped: {items}' },
  'key-added': { ru: 'Добавлен ключ id, потому что ERD требует первичный ключ: {items}', en: 'A key id was added because ERD needs a primary key: {items}' },
  'type-rewritten': { ru: 'Тип изменён под запись ERD: {items}', en: 'The type was rewritten to fit ERD: {items}' },
  'type-missing': { ru: 'У атрибута не было типа, взят string: {items}', en: 'The attribute had no type, string was taken: {items}' },
  'mult-guessed': { ru: 'Кратность не указана, принято «один»: {items}', en: 'No multiplicity was given, "one" was taken: {items}' },
  'ai-unlisted': {
    ru: 'Перевод сделан ИИ: полный список потерь не гарантирован, сверьте результат с исходной диаграммой',
    en: 'The translation was made by AI: a full list of losses is not guaranteed, compare the result with the source',
  },
  'ai-count': { ru: 'Число элементов изменилось: было {from}, стало {to}', en: 'The number of elements changed: was {from}, now {to}' },
};

const REASON_TEXT = {
  'source-unreadable': { ru: 'Исходный текст не удалось прочитать как диаграмму', en: 'The source could not be read as a diagram' },
  'source-errors': {
    ru: 'В исходной диаграмме есть ошибки, исправьте их перед переводом',
    en: 'The source diagram has errors, fix them before the translation',
  },
  'no-route': { ru: 'Перевод {from} в {to} без ИИ не поддерживается', en: 'A translation from {from} to {to} without AI is not supported' },
  'same-notation': { ru: 'Диаграмма уже в этой нотации', en: 'The diagram is already in this notation' },
  'target-unknown': { ru: 'Нотация результата неизвестна', en: 'The target notation is unknown' },
  'ai-off': { ru: 'ИИ недоступен для этого перевода', en: 'AI is not available for this translation' },
  'ai-bad-answer': { ru: 'ИИ вернул не диаграмму нужной нотации', en: 'The AI did not return a diagram of the target notation' },
};

export const lossText = (loss, lang) => pick(LOSS_TEXT[loss.code], lang, loss.params);
export const reasonText = (reason, lang, params = {}) => pick(REASON_TEXT[reason], lang, params);

const loss = (code, items) => ({ code, params: { items: items.join(', ') } });
// Only the losses that really happened are listed.
const gather = (table) => table.filter(([, items]) => items.length > 0).map(([code, items]) => loss(code, items));

const quote = (text) => `"${String(text).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, '\\n')}"`;
const headerOf = (key, title) => `diagram ${key.replace('-', ' ')} ${quote(title)}`;
const labelled = (text) => (text === '' ? '' : ` ${quote(text)}`);
const flowLine = (edge) => `flow ${edge.from} -> ${edge.to}${labelled(edge.label)}`;

// ---------- BPMN <-> flowchart (GOST 19.701-90) ----------
const BPMN_TO_GOST = {
  start: 'start',
  end: 'end',
  task: 'process',
  exclusive: 'decision',
  inclusive: 'decision',
  parallel: 'concurrent',
  intermediate: 'connector',
};

// A flowchart has no symbol for a merge of branches: the lines meet at the next block. A decision that only joins (several inputs, one output) is removed
// and the lines that came to it go to the block after it.
const withoutMerges = (nodes, edges) => {
  const flows = edges.filter((edge) => edge.kind === 'flow');
  const merges = new Map(
    nodes
      .filter((node) => node.kind === 'exclusive' || node.kind === 'inclusive')
      .filter((node) => flows.filter((edge) => edge.to === node.id).length > 1 && flows.filter((edge) => edge.from === node.id).length === 1)
      .map((node) => [node.id, flows.find((edge) => edge.from === node.id)]),
  );
  const settle = (id, seen = new Set()) => (merges.has(id) && !seen.has(id) ? settle(merges.get(id).to, seen.add(id)) : id);
  const joined = (edge) => (merges.has(edge.to) ? { ...edge, to: settle(edge.to), label: edge.label || merges.get(edge.to).label } : edge);
  return {
    removed: [...merges.keys()],
    nodes: nodes.filter((node) => !merges.has(node.id)),
    edges: edges.filter((edge) => !merges.has(edge.from)).map(joined),
  };
};

const bpmnToGost = (model) => {
  const containers = model.nodes.filter((node) => node.kind === 'pool' || node.kind === 'lane');
  const messages = model.edges.filter((edge) => edge.kind === 'message');
  const plain = withoutMerges(
    model.nodes.filter((node) => !containers.includes(node)),
    model.edges,
  );
  const kept = plain.nodes;
  const ids = new Set(kept.map((node) => node.id));
  const flows = plain.edges.filter((edge) => edge.kind === 'flow' && ids.has(edge.from) && ids.has(edge.to));
  const lines = [headerOf('gost', model.title), ...kept.map((node) => `${BPMN_TO_GOST[node.kind]} ${node.id}${labelled(node.label)}`), ...flows.map(flowLine)];
  const losses = gather([
    ['pools-dropped', containers.map((node) => node.id)],
    ['messages-dropped', messages.map((edge) => `${edge.from} -> ${edge.to}`)],
    ['merge-removed', plain.removed],
    ['inclusive-gateway', kept.filter((node) => node.kind === 'inclusive').map((node) => node.id)],
    ['event-type', kept.filter((node) => node.kind === 'intermediate').map((node) => node.id)],
  ]);
  return { code: lines.join('\n'), losses };
};

const GOST_TO_BPMN = {
  start: 'start',
  end: 'end',
  process: 'task',
  decision: 'exclusive',
  concurrent: 'parallel',
  connector: 'intermediate',
  offpage: 'intermediate',
};
const GOST_PLAIN = ['start', 'end', 'process', 'decision', 'concurrent'];

const gostToBpmn = (model) => {
  const dropped = model.nodes.filter((node) => node.kind === 'comment');
  const kept = model.nodes.filter((node) => node.kind !== 'comment');
  const ids = new Set(kept.map((node) => node.id));
  const flows = model.edges.filter((edge) => edge.kind === 'flow' && ids.has(edge.from) && ids.has(edge.to));
  const lines = [
    headerOf('bpmn', model.title),
    ...kept.map((node) => `${GOST_TO_BPMN[node.kind] ?? 'task'} ${node.id}${labelled(node.label)}`),
    ...flows.map(flowLine),
  ];
  const losses = gather([
    ['comments-dropped', dropped.map((node) => node.id)],
    ['connector-event', kept.filter((node) => node.kind === 'connector' || node.kind === 'offpage').map((node) => node.id)],
    [
      'shape-lost',
      kept.filter((node) => !GOST_PLAIN.includes(node.kind) && !Object.hasOwn(GOST_TO_BPMN, node.kind)).map((node) => `${node.id} (${node.kind})`),
    ],
  ]);
  return { code: lines.join('\n'), losses };
};

// ---------- ERD <-> UML class diagram ----------
const ENDS = { one: '1', many: '*' };

const erdToClass = (model) => {
  const lines = [headerOf('uml-class', model.title)];
  model.entities.forEach((entity) => {
    lines.push(`class ${entity.id}${entity.label === entity.id ? '' : ` ${quote(entity.label)}`} {`);
    entity.attrs.forEach((attr) => lines.push(`  + ${attr.name}: ${attr.type}`));
    lines.push('}');
  });
  model.relations.forEach((relation) =>
    lines.push(
      `${relation.from} "${ENDS[relation.fromEnd]}" -- "${ENDS[relation.toEnd]}" ${relation.to}${relation.label === '' ? '' : ` : ${relation.label}`}`,
    ),
  );
  const flagged = model.entities.flatMap((entity) =>
    entity.attrs
      .filter((attr) => attr.pk || attr.fk || attr.unique || attr.notnull || attr.ak.length > 0)
      .map(
        (attr) =>
          `${entity.id}.${attr.name} (${[attr.pk && 'pk', attr.fk && 'fk', attr.unique && 'unique', attr.notnull && 'notnull', ...attr.ak].filter(Boolean).join(' ')})`,
      ),
  );
  const losses = gather([
    ['entity-keys', flagged],
    ['many-to-many', model.relations.filter((relation) => relation.card === 'N:M').map((relation) => `${relation.from} - ${relation.to}`)],
  ]);
  return { code: lines.join('\n'), losses };
};

// The type of an attribute in ERD is a word with brackets and commas only.
const erType = (type) => type.replace(/[^\w()[\],.\u00C0-\u024F\u0400-\u04FF]+/g, '_');
const upperBound = (mult) => {
  const last = mult.split(',').pop().split('..').pop().trim();
  return last === '1' || last === '0' ? 'one' : 'many';
};

const classToErd = (model) => {
  const interfaces = new Set(model.classes.filter((cls) => cls.stereotype === 'interface').map((cls) => cls.id));
  const classes = model.classes.filter((cls) => !interfaces.has(cls.id));
  const kept = new Set(classes.map((cls) => cls.id));
  const lines = [headerOf('erd', model.title)];
  const added = [];
  const rewritten = [];
  const untyped = [];
  classes.forEach((cls) => {
    const attrs = cls.members.filter((member) => !member.method);
    lines.push(`entity ${cls.id}${cls.label === cls.id ? '' : ` ${quote(cls.label)}`} {`);
    if (!attrs.some((attr) => attr.name === 'id')) {
      lines.push('  id: int pk');
      added.push(cls.id);
    }
    attrs.forEach((attr) => {
      const type = erType(attr.type === '' ? 'string' : attr.type);
      if (attr.type === '') untyped.push(`${cls.id}.${attr.name}`);
      else if (type !== attr.type) rewritten.push(`${cls.id}.${attr.name}`);
      lines.push(`  ${attr.name}: ${type}${attr.name === 'id' ? ' pk' : ''}`);
    });
    lines.push('}');
  });
  const links = model.relations.filter(
    (relation) => ['association', 'aggregation', 'composition'].includes(relation.kind) && kept.has(relation.from) && kept.has(relation.to),
  );
  const guessed = [];
  links.forEach((relation) => {
    if (relation.fromMult === '' || relation.toMult === '') guessed.push(`${relation.from} - ${relation.to}`);
    const a = relation.fromMult === '' ? 'one' : upperBound(relation.fromMult);
    const b = relation.toMult === '' ? 'one' : upperBound(relation.toMult);
    const card = `${a === 'one' ? '1' : 'N'}:${b === 'one' ? '1' : a === 'one' ? 'N' : 'M'}`;
    lines.push(`relationship ${relation.from} ${card} ${relation.to}${relation.label === '' ? '' : ` ${quote(relation.label)}`}`);
  });
  const skipped = model.relations.filter((relation) => !links.includes(relation)).map((relation) => `${relation.from} ${relation.kind} ${relation.to}`);
  const classMarks = classes.flatMap((cls) =>
    cls.members
      .filter((member) => !member.method && (member.vis !== '+' || member.derived || member.isStatic || member.isAbstract))
      .map((member) => `${cls.id}.${member.name}`),
  );
  const losses = gather([
    ['class-kind', [...interfaces]],
    ['methods-dropped', classes.filter((cls) => cls.members.some((member) => member.method)).map((cls) => cls.id)],
    ['modifiers-dropped', classMarks],
    ['relations-dropped', skipped],
    ['key-added', added],
    ['type-rewritten', rewritten],
    ['type-missing', untyped],
    ['mult-guessed', guessed],
  ]);
  return { code: lines.join('\n'), losses };
};

export const ROUTES = { 'bpmn>gost': bpmnToGost, 'gost>bpmn': gostToBpmn, 'erd>uml-class': erdToClass, 'uml-class>erd': classToErd };

// The notations a diagram of the given one can be translated to without AI.
export const translationTargets = (from) =>
  Object.keys(ROUTES)
    .filter((route) => route.startsWith(`${from}>`))
    .map((route) => route.slice(from.length + 1));

const refused = (reason, lang, params) => ({ ok: false, reason, message: reasonText(reason, lang, params), problems: [] });

// What the parser of the target notation says about the result: the same check as for the code that AI returns.
const verified = (code, target, lang, losses) => {
  const check = checkAiCode(code, lang);
  return { ok: true, code, notation: check.notation, losses, problems: check.list, valid: check.errors.length === 0 && check.notation === target };
};

export const translateDiagram = (source, target, lang = 'en') => {
  const model = parseDiagram(String(source));
  if (model.notation === null || model.notation === undefined || model.empty === true) return refused('source-unreadable', lang);
  if (model.problems.some((item) => item.severity === 'error')) return refused('source-errors', lang);
  if (model.notation === target) return refused('same-notation', lang);
  const route = ROUTES[`${model.notation}>${target}`];
  if (route === undefined) return refused('no-route', lang, { from: model.notation, to: target });
  const { code, losses } = route(model);
  return verified(code, target, lang, losses);
};

const sizeOf = (model) => (model.nodes ?? model.entities ?? model.classes ?? []).length;

// The way for the pairs that have no rules: AI gets only the diagram code and must answer with the diagram code of the target notation.
// `ask` is the call to AI (it gets the text of the request and gives the text of the answer); it is passed in, so the translation
// does not depend on a network and the tests use a stub. The answer is accepted only when it is a diagram of the target notation.
export const translateWithAi = async (source, target, lang, ask) => {
  const model = parseDiagram(String(source));
  if (model.notation === null || model.notation === undefined || model.empty === true) return refused('source-unreadable', lang);
  if (model.problems.some((item) => item.severity === 'error')) return refused('source-errors', lang);
  if (model.notation === target) return refused('same-notation', lang);
  if (typeof ask !== 'function') return refused('ai-off', lang);
  const prompt = [
    `Translate this DSLKit diagram from notation ${model.notation} to notation ${target}.`,
    'Answer with the code of the diagram only, the first line is its header. Keep the names and the labels. Do not add anything that is not in the source.',
    '',
    String(source),
  ].join('\n');
  const answer = String(await ask(prompt)).trim();
  const result = parseDiagram(answer);
  if (result.notation !== target) return refused('ai-bad-answer', lang);
  const losses = [{ code: 'ai-unlisted', params: {} }];
  if (sizeOf(result) !== sizeOf(model)) losses.push({ code: 'ai-count', params: { from: sizeOf(model), to: sizeOf(result) } });
  return verified(answer, target, lang, losses);
};
