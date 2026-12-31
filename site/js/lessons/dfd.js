// The lesson on DFD (Yourdon / Gane-Sarson). `test` tells whether the diagram does the task; the rules of the notation (study mode) must also pass.
const src = (...rows) => rows.join(String.fromCharCode(10));
const count = (model, kind) => model.nodes.filter((node) => node.kind === kind).length;
const kindOf = (model, id) => model.nodes.find((node) => node.id === id)?.kind;
const hasFlow = (model, from, to) => model.edges.some((edge) => kindOf(model, edge.from) === from && kindOf(model, edge.to) === to);
const step = (id, ru, en, start, test) => ({
  id,
  title: { ru: ru[0], en: en[0] },
  text: { ru: ru[1], en: en[1] },
  task: { ru: ru[2], en: en[2] },
  hint: { ru: ru[3], en: en[3] },
  start,
  test,
});

export const DFD_LESSON = {
  id: 'dfd',
  notation: 'dfd',
  title: { ru: 'DFD: потоки данных', en: 'DFD: data flows' },
  steps: [
    step(
      'context',
      [
        'Контекстная диаграмма',
        'Система одним процессом 0 и внешние сущности вокруг него.',
        'Добавьте вторую сущность и потоки в систему и из неё.',
        'entity Bank, flow 0 -> Bank "payment request", flow Bank -> 0 "payment result"',
      ],
      [
        'Context diagram',
        'The system as one process 0 with external entities around it.',
        'Add a second entity and flows into the system and out of it.',
        'entity Bank, flow 0 -> Bank "payment request", flow Bank -> 0 "payment result"',
      ],
      src('diagram dfd "Online shop"', 'entity Customer', 'process 0 "Online shop"', 'flow Customer -> 0 "order"', 'flow 0 -> Customer "receipt"'),
      (model) => count(model, 'process') === 1 && count(model, 'entity') >= 2 && hasFlow(model, 'entity', 'process') && hasFlow(model, 'process', 'entity'),
    ),
    step(
      'decompose',
      [
        'Декомпозиция',
        'Процесс 0 раскрывают в процессы 1, 2, 3. У каждого потока есть название.',
        'Допишите процесс 2: вход от процесса 1, выход к Customer.',
        'flow 1 -> 2 "order to pay", flow 2 -> Customer "receipt"',
      ],
      [
        'Decomposition',
        'Process 0 opens into processes 1, 2, 3. Every flow has a label.',
        'Add process 2: an input from process 1, an output to Customer.',
        'flow 1 -> 2 "order to pay", flow 2 -> Customer "receipt"',
      ],
      src('diagram dfd "Online shop"', 'entity Customer', 'process 1 "Validate order"', 'flow Customer -> 1 "order"'),
      (model) => count(model, 'process') >= 2 && hasFlow(model, 'process', 'process') && hasFlow(model, 'process', 'entity'),
    ),
    step(
      'stores',
      [
        'Хранилища данных',
        'Хранилище D1, D2 держит данные: процесс пишет и читает.',
        'Добавьте D1: процесс 1 пишет, процесс 2 читает.',
        'store D1 "Orders", flow 1 -> D1 "order", flow D1 -> 2 "order"',
      ],
      [
        'Data stores',
        'A store D1, D2 keeps data: a process writes and reads.',
        'Add D1: process 1 writes, process 2 reads.',
        'store D1 "Orders", flow 1 -> D1 "order", flow D1 -> 2 "order"',
      ],
      src(
        'diagram dfd "Online shop"',
        'entity Customer',
        'process 1 "Validate order"',
        'process 2 "Take payment"',
        'flow Customer -> 1 "order"',
        'flow 2 -> Customer "receipt"',
      ),
      (model) => count(model, 'store') >= 1 && hasFlow(model, 'process', 'store') && hasFlow(model, 'store', 'process'),
    ),
    step(
      'errors',
      [
        'Найдите ошибки',
        'Ошибки: поток между хранилищами, поток без названия, «чудо» и «чёрная дыра».',
        'Исправьте диаграмму без нарушений правил.',
        'Проведите поток через процесс, подпишите потоки.',
      ],
      [
        'Find the errors',
        'Mistakes: a flow between stores, an unlabelled flow, a "miracle" and a "black hole".',
        'Fix the diagram so no rule is broken.',
        'Route the flow through a process, label the flows.',
      ],
      src(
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
      (model) => model.edges.length > 0,
    ),
  ],
};
