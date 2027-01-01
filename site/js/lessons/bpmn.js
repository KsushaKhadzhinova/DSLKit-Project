// The lesson on BPMN 2.0. A step is a short text, one task, a hint and a source to start from.
// `test` tells whether the diagram does the task; the rules of the notation (study mode) must also report no error and no warning.
const nl = String.fromCharCode(10);
const src = (...rows) => rows.join(nl);
const count = (model, kind) => model.nodes.filter((node) => node.kind === kind).length;
const labelled = (model, from) => model.edges.filter((edge) => edge.kind === 'flow' && edge.from === from && edge.label).length;

export const BPMN_LESSON = {
  id: 'bpmn',
  notation: 'bpmn',
  title: { ru: 'BPMN: бизнес-процесс', en: 'BPMN: a business process' },
  steps: [
    {
      id: 'events',
      title: { ru: 'Старт и конец', en: 'Start and end' },
      text: {
        ru: 'Процесс начинается событием start и заканчивается событием end. Из конца потоков нет, в старт потоки не входят.',
        en: 'A process begins with a start event and finishes with an end event. Nothing leaves the end, nothing enters the start.',
      },
      task: { ru: 'Добавьте событие end и поток к нему.', en: 'Add an end event and a flow to it.' },
      hint: { ru: 'end e "Done" и flow a -> e', en: 'end e "Done" and flow a -> e' },
      start: src('diagram bpmn "Order"', 'start s "Order received"', 'task a "Check order"', 'flow s -> a'),
      test: (model) => count(model, 'start') >= 1 && count(model, 'end') >= 1,
    },
    {
      id: 'gateways',
      title: { ru: 'Шлюзы', en: 'Gateways' },
      text: {
        ru: 'Исключающий шлюз выбирает одну ветку, у каждой ветки есть условие. Параллельный шлюз запускает все ветки сразу, условий у него нет.',
        en: 'An exclusive gateway picks one branch and every branch has a condition. A parallel gateway starts all branches at once and has no conditions.',
      },
      task: { ru: 'Подпишите обе ветки шлюза: yes и no.', en: 'Label both branches of the gateway: yes and no.' },
      hint: { ru: 'flow g -> b "yes"', en: 'flow g -> b "yes"' },
      start: src(
        'diagram bpmn "Order"',
        'start s "Order received"',
        'task a "Check order"',
        'exclusive g "Valid?"',
        'task b "Ship"',
        'end e "Done"',
        'end f "Rejected"',
        'flow s -> a',
        'flow a -> g',
        'flow g -> b',
        'flow g -> f',
        'flow b -> e',
      ),
      test: (model) => model.nodes.filter((node) => node.kind === 'exclusive').some((node) => labelled(model, node.id) >= 2),
    },
    {
      id: 'pools',
      title: { ru: 'Пулы и дорожки', en: 'Pools and lanes' },
      text: {
        ru: 'Пул — участник процесса, дорожка — часть пула (роль или отдел). Элемент сообщает свой дом атрибутом lane= или pool=.',
        en: 'A pool is a participant, a lane is a part of a pool (a role or a department). An element names its home with lane= or pool=.',
      },
      task: {
        ru: 'Заведите пул Shop с двумя дорожками и разместите задачи по дорожкам.',
        en: 'Create a pool Shop with two lanes and place the tasks in the lanes.',
      },
      hint: {
        ru: 'pool shop "Shop", lane l1 "Sales" pool=shop, у задачи lane=l1',
        en: 'pool shop "Shop", lane l1 "Sales" pool=shop, and lane=l1 on the task',
      },
      start: src(
        'diagram bpmn "Order"',
        'pool shop "Shop"',
        'start s "Order received" pool=shop',
        'task a "Check order" pool=shop',
        'task b "Ship" pool=shop',
        'end e "Done" pool=shop',
        'flow s -> a',
        'flow a -> b',
        'flow b -> e',
      ),
      test: (model) => count(model, 'pool') >= 1 && count(model, 'lane') >= 2,
    },
    {
      id: 'messages',
      title: { ru: 'Потоки сообщений', en: 'Message flows' },
      text: {
        ru: 'Пулы обмениваются сообщениями. Поток сообщений идёт между разными пулами, не соединяет шлюзы и не идёт в старт или из конца.',
        en: 'Pools exchange messages. A message flow joins different pools, never a gateway, and never enters a start or leaves an end.',
      },
      task: {
        ru: 'Проведите поток сообщений от задачи магазина к задаче клиента.',
        en: 'Draw a message flow from the task of the shop to the task of the client.',
      },
      hint: { ru: 'message a -> c "invoice"', en: 'message a -> c "invoice"' },
      start: src(
        'diagram bpmn "Order"',
        'pool shop "Shop"',
        'pool client "Client"',
        'start s "Order received" pool=shop',
        'task a "Send invoice" pool=shop',
        'end e "Done" pool=shop',
        'start cs "Need goods" pool=client',
        'task c "Pay" pool=client',
        'end ce "Paid" pool=client',
        'flow s -> a',
        'flow a -> e',
        'flow cs -> c',
        'flow c -> ce',
      ),
      test: (model) => model.edges.some((edge) => edge.kind === 'message'),
    },
    {
      id: 'errors',
      title: { ru: 'Найдите ошибки', en: 'Find the errors' },
      text: {
        ru: 'Частые ошибки: поток последовательности между пулами и сообщение внутри одного пула.',
        en: 'Common mistakes: a sequence flow between pools and a message flow inside one pool.',
      },
      task: { ru: 'Исправьте диаграмму, чтобы правил не нарушалось.', en: 'Fix the diagram so no rule is broken.' },
      hint: {
        ru: 'Связь между пулами должна быть message, а внутри пула — flow.',
        en: 'A link between pools must be a message, and inside a pool a flow.',
      },
      start: src(
        'diagram bpmn "Order"',
        'pool shop "Shop"',
        'pool client "Client"',
        'start s "Order received" pool=shop',
        'task a "Send invoice" pool=shop',
        'end e "Done" pool=shop',
        'start cs "Need goods" pool=client',
        'task c "Pay" pool=client',
        'end ce "Paid" pool=client',
        'flow s -> a',
        'message a -> e',
        'flow a -> c',
        'flow cs -> c',
        'flow c -> ce',
      ),
      test: (model) => model.nodes.length > 0,
    },
  ],
};
