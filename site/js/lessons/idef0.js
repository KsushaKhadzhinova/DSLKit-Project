// The lesson on IDEF0 (FIPS PUB 183). A step is a short text, one task, a hint and a source to start from.
// `test` tells whether the diagram does the task; the rules of the notation (study mode) must also report no error and no warning.
const nl = String.fromCharCode(10);
const src = (...rows) => rows.join(nl);
const ports = (box) => Object.values(box.ports).every((list) => list.length > 0);
const ids = (model) => model.boxes.map((box) => box.id);

export const IDEF0_LESSON = {
  id: 'idef0',
  notation: 'idef0',
  title: { ru: 'IDEF0: функциональная модель', en: 'IDEF0: a function model' },
  steps: [
    {
      id: 'context',
      title: { ru: 'Контекст A-0', en: 'Context A-0' },
      text: {
        ru: 'Модель начинается с одного блока A-0: вся система как одна функция.',
        en: 'A model starts with one box, A-0: the whole system as one function.',
      },
      task: {
        ru: 'Дайте блоку все четыре стрелки: input, control, output, mechanism.',
        en: 'Give the box all four arrows: input, control, output, mechanism.',
      },
      hint: {
        ru: 'Вход слева, управление сверху, выход справа, механизм снизу.',
        en: 'Input on the left, control on top, output on the right, mechanism below.',
      },
      start: src('diagram idef0 "Orders"', 'box A-0 "Handle orders" {', ' input: Request', '}'),
      test: (model) => model.boxes.length === 1 && model.boxes[0].id.startsWith('A-0') && ports(model.boxes[0]),
    },
    {
      id: 'decompose',
      title: { ru: 'Декомпозиция A1…A6', en: 'Decomposition A1…A6' },
      text: { ru: 'Функцию делят на 3–6 блоков. Нумерация идёт с A1.', en: 'A function splits into 3–6 boxes. Numbering starts at A1.' },
      task: { ru: 'Допишите блоки A2 и A3, у каждого есть управление и выход.', en: 'Add boxes A2 and A3, each with a control and an output.' },
      hint: { ru: 'Скопируйте блок A1 и смените номер и названия.', en: 'Copy box A1 and change the number and the names.' },
      start: src('diagram idef0 "Orders"', 'box A1 "Receive order" {', ' input: Request', ' control: Policy', ' output: Order', '}'),
      test: (model) => ['A1', 'A2', 'A3'].every((id) => ids(model).includes(id)),
    },
    {
      id: 'icom',
      title: { ru: 'Стрелки ICOM', en: 'ICOM arrows' },
      text: {
        ru: 'ICOM: input, control, output, mechanism. Выход одного блока становится входом или управлением другого.',
        en: 'ICOM: input, control, output, mechanism. An output of one box becomes an input or a control of another.',
      },
      task: { ru: 'Соедините блоки: одна стрелка в input, одна в control.', en: 'Link the boxes: one arrow into an input, one into a control.' },
      hint: { ru: 'arrow A1.output -> A2.input', en: 'arrow A1.output -> A2.input' },
      start: src(
        'diagram idef0 "Orders"',
        'box A1 "Receive order" {',
        ' input: Request',
        ' control: Policy',
        ' output: Order',
        '}',
        'box A2 "Check stock" {',
        ' input: Order',
        ' control: Stock rules',
        ' output: Reserved goods',
        '}',
        'box A3 "Ship goods" {',
        ' input: Reserved goods',
        ' control: Order',
        ' output: Shipment',
        '}',
      ),
      test: (model) => model.arrows.some((arrow) => arrow.toPort === 'input') && model.arrows.some((arrow) => arrow.toPort === 'control'),
    },
    {
      id: 'errors',
      title: { ru: 'Найдите ошибки', en: 'Find the errors' },
      text: {
        ru: 'Частые ошибки: нумерация не с A1 и названия «Process», «Function».',
        en: 'Common mistakes: numbering not from A1, and names like "Process" or "Function".',
      },
      task: { ru: 'Исправьте диаграмму, чтобы правил не нарушалось.', en: 'Fix the diagram so no rule is broken.' },
      hint: { ru: 'Блок с A2 по A4 стал A1…A3; название дайте по смыслу.', en: 'Boxes A2…A4 become A1…A3; name by meaning.' },
      start: src(
        'diagram idef0 "Orders"',
        'box A2 "Process" {',
        ' control: Policy',
        ' output: Order',
        '}',
        'box A3 "Check stock" {',
        ' control: Stock rules',
        ' output: Goods',
        '}',
        'box A4 "Ship goods" {',
        ' control: Rules',
        ' output: Shipment',
        '}',
      ),
      test: (model) => model.boxes.length > 0,
    },
  ],
};
