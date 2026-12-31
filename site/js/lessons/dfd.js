// The lesson on DFD (Yourdon / Gane-Sarson): external entities, processes, data stores, data flows.
// `test` tells whether the diagram does the task; the rules of the notation (study mode) must also report no error and no warning.
const nl = String.fromCharCode(10);
const src = (...rows) => rows.join(nl);
const count = (model, kind) => model.nodes.filter((node) => node.kind === kind).length;
const kindOf = (model, id) => model.nodes.find((node) => node.id === id)?.kind;
const hasFlow = (model, from, to) => model.edges.some((edge) => kindOf(model, edge.from) === from && kindOf(model, edge.to) === to);

export const DFD_LESSON = {
  id: 'dfd',
  notation: 'dfd',
  title: { ru: 'DFD: потоки данных', en: 'DFD: data flows' },
  steps: [
    {
      id: 'context',
      title: { ru: 'Контекстная диаграмма', en: 'Context diagram' },
      text: {
        ru: 'Контекстная диаграмма показывает систему одним процессом 0 и внешние сущности вокруг него: тех, кто даёт данные системе и берёт их из неё.',
        en: 'A context diagram shows the system as one process 0 with the external entities around it: those who give data to the system and take data from it.',
      },
      task: {
        ru: 'Добавьте вторую внешнюю сущность и потоки: в систему и из неё.',
        en: 'Add a second external entity and flows: into the system and out of it.',
      },
      hint: {
        ru: 'entity Bank и два потока с названиями: flow 0 -> Bank "payment request", flow Bank -> 0 "payment result"',
        en: 'entity Bank and two named flows: flow 0 -> Bank "payment request", flow Bank -> 0 "payment result"',
      },
      start: src('diagram dfd "Online shop"', 'entity Customer', 'process 0 "Online shop"', 'flow Customer -> 0 "order"', 'flow 0 -> Customer "receipt"'),
      test: (model) =>
        count(model, 'process') === 1 && count(model, 'entity') >= 2 && hasFlow(model, 'entity', 'process') && hasFlow(model, 'process', 'entity'),
    },
    {
      id: 'decompose',
      title: { ru: 'Декомпозиция', en: 'Decomposition' },
      text: {
        ru: 'Процесс 0 раскрывают в процессы 1, 2, 3. Поток идёт хотя бы одним концом в процесс: сущности друг с другом не связаны. Каждому потоку нужно название данных.',
        en: 'Process 0 is opened into processes 1, 2, 3. A flow has a process at one end at least: entities are not linked to each other. Every flow needs the name of its data.',
      },
      task: {
        ru: 'Допишите процесс 2 «Take payment»: вход от процесса 1 и выход к Customer.',
        en: 'Add process 2 "Take payment": an input from process 1 and an output to Customer.',
      },
      hint: { ru: 'flow 1 -> 2 "order to pay" и flow 2 -> Customer "receipt"', en: 'flow 1 -> 2 "order to pay" and flow 2 -> Customer "receipt"' },
      start: src('diagram dfd "Online shop"', 'entity Customer', 'process 1 "Validate order"', 'flow Customer -> 1 "order"'),
      test: (model) => count(model, 'process') >= 2 && hasFlow(model, 'process', 'process') && hasFlow(model, 'process', 'entity'),
    },
    {
      id: 'stores',
      title: { ru: 'Хранилища данных', en: 'Data stores' },
      text: {
        ru: 'Хранилище D1, D2 держит данные между процессами. Процесс пишет в него и читает из него; хранилище с одной записью без чтения или наоборот вызывает замечание.',
        en: 'A data store D1, D2 keeps data between processes. A process writes to it and reads from it; a store that is only written or only read raises a remark.',
      },
      task: { ru: 'Добавьте хранилище D1: процесс 1 пишет в него, процесс 2 читает.', en: 'Add store D1: process 1 writes to it, process 2 reads from it.' },
      hint: {
        ru: 'store D1 "Orders", flow 1 -> D1 "valid order", flow D1 -> 2 "order to pay"',
        en: 'store D1 "Orders", flow 1 -> D1 "valid order", flow D1 -> 2 "order to pay"',
      },
      start: src(
        'diagram dfd "Online shop"',
        'entity Customer',
        'process 1 "Validate order"',
        'process 2 "Take payment"',
        'flow Customer -> 1 "order"',
        'flow 2 -> Customer "receipt"',
      ),
      test: (model) => count(model, 'store') >= 1 && hasFlow(model, 'process', 'store') && hasFlow(model, 'store', 'process'),
    },
    {
      id: 'errors',
      title: { ru: 'Найдите ошибки', en: 'Find the errors' },
      text: {
        ru: 'Типичные ошибки: поток между хранилищами, поток без названия, «чудо» (процесс без входа) и «чёрная дыра» (процесс без выхода).',
        en: 'Common mistakes: a flow between stores, a flow with no label, a "miracle" (a process without input) and a "black hole" (a process without output).',
      },
      task: { ru: 'Исправьте диаграмму, чтобы правил не нарушалось.', en: 'Fix the diagram so no rule is broken.' },
      hint: {
        ru: 'Проведите поток между хранилищами через процесс, подпишите потоки, дайте процессам вход и выход.',
        en: 'Route the store-to-store flow through a process, label the flows, give each process an input and an output.',
      },
      start: src(
        'diagram dfd "Online shop"',
        'entity Customer',
        'process 1 "Validate order"',
        'process 2 "Archive order"',
        'store D1 "Orders"',
        'store D2 "Archive"',
        'flow Customer -> 1',
        'flow 1 -> D1 "valid order"',
        'flow D1 -> D2 "old orders"',
        'flow 2 -> D2 "archived order"',
      ),
      test: (model) => model.edges.length > 0,
    },
  ],
};
