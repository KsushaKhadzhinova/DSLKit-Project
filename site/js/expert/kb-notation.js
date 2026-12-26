// Knowledge base 1: which notation to choose. The rules are data: a developer can change them on the expert page.
// Conclusions are facts named "notation:<key>" (keys of NOTATIONS). Texts are in Russian and English.
// Arguments after the conditions: notation, cf, ru, en.
const rule = (id, conditions, ...rest) => {
  const [notation, cf, ru, en] = rest;
  return {
    id,
    if: conditions.map((fact) => ({ fact })),
    then: { fact: `notation:${notation}`, cf },
    reason: { ru, en },
  };
};

export const KB_NOTATION = {
  id: 'notation',
  title: { ru: 'Какую нотацию выбрать', en: 'Which notation to choose' },
  questions: [
    {
      fact: 'task',
      ask: { ru: 'Что вы описываете?', en: 'What do you describe?' },
      options: [
        { id: 'process', ru: 'Процесс или алгоритм по шагам', en: 'A process or an algorithm step by step' },
        { id: 'data', ru: 'Данные: таблицы, сущности, потоки', en: 'Data: tables, entities, flows' },
        { id: 'interaction', ru: 'Обмен сообщениями между участниками', en: 'Messages between participants' },
        { id: 'structure', ru: 'Структуру системы или предметной области', en: 'The structure of a system or a domain' },
        { id: 'states', ru: 'Состояния объекта и переходы', en: 'States of an object and transitions' },
        { id: 'organization', ru: 'Организацию: подчинение, команда', en: 'An organisation: reporting lines, a team' },
        { id: 'network', ru: 'Компьютерную сеть', en: 'A computer network' },
        { id: 'decisions', ru: 'Выбор из вариантов с вопросами', en: 'A choice among options by questions' },
        { id: 'ideas', ru: 'Идеи и план без строгих правил', en: 'Ideas and a plan without strict rules' },
      ],
    },
    {
      fact: 'algorithm',
      when: { fact: 'task:process' },
      ask: { ru: 'Это алгоритм программы (ввод, вычисления, вывод)?', en: 'Is it an algorithm of a program (input, calculation, output)?' },
    },
    {
      fact: 'roles',
      when: { fact: 'task:process' },
      ask: { ru: 'В процессе участвуют несколько ролей или отделов?', en: 'Do several roles or departments take part in the process?' },
    },
    {
      fact: 'functions',
      when: { fact: 'task:process' },
      ask: { ru: 'Нужно показать функции с входами, управлением и механизмами?', en: 'Do you need functions with inputs, controls and mechanisms?' },
    },
    {
      fact: 'dataflow',
      when: { fact: 'task:data' },
      ask: { ru: 'Важно, как данные движутся между процессами и хранилищами?', en: 'Does it matter how data moves between processes and stores?' },
    },
    {
      fact: 'database',
      when: { fact: 'task:data' },
      ask: { ru: 'Вы проектируете базу данных (таблицы и связи)?', en: 'Are you designing a database (tables and relations)?' },
    },
    {
      fact: 'classes',
      when: { fact: 'task:structure' },
      ask: { ru: 'Это классы объектно-ориентированной программы?', en: 'Are these classes of an object-oriented program?' },
    },
  ],
  rules: [
    rule('n-process-bpmn', ['task:process'], 'bpmn', 0.55, 'Процесс по шагам хорошо описывает BPMN.', 'BPMN describes a step-by-step process well.'),
    rule(
      'n-process-gost',
      ['task:process'],
      'gost',
      0.3,
      'Шаги процесса можно нарисовать блок-схемой по ГОСТ.',
      'The steps of a process can be drawn as a GOST flowchart.',
    ),
    rule(
      'n-algorithm',
      ['task:process', 'algorithm'],
      'gost',
      0.7,
      'Алгоритм программы принято рисовать блок-схемой по ГОСТ 19.701-90.',
      'An algorithm of a program is usually drawn as a GOST 19.701-90 flowchart.',
    ),
    rule(
      'n-roles',
      ['task:process', 'roles'],
      'bpmn',
      0.5,
      'Несколько ролей: в BPMN участников и условия видно сразу.',
      'Several roles: BPMN shows the participants and the conditions at once.',
    ),
    rule(
      'n-functions',
      ['task:process', 'functions'],
      'idef0',
      0.75,
      'Функции с входами, управлением и механизмами описывает IDEF0.',
      'IDEF0 describes functions with inputs, controls and mechanisms.',
    ),
    rule('n-data', ['task:data'], 'erd', 0.45, 'Для данных подходит диаграмма «сущность — связь».', 'An entity-relationship diagram fits data.'),
    rule(
      'n-database',
      ['task:data', 'database'],
      'erd',
      0.7,
      'Таблицы и связи базы данных рисуют на ERD.',
      'The tables and relations of a database are drawn on an ERD.',
    ),
    rule(
      'n-dataflow',
      ['task:data', 'dataflow'],
      'dfd',
      0.8,
      'Движение данных между процессами и хранилищами показывает DFD.',
      'A DFD shows the movement of data between processes and stores.',
    ),
    rule(
      'n-interaction',
      ['task:interaction'],
      'uml-sequence',
      0.8,
      'Порядок сообщений во времени показывает диаграмма последовательности.',
      'A sequence diagram shows the order of messages in time.',
    ),
    rule('n-states', ['task:states'], 'uml-state', 0.85, 'Состояния и переходы — диаграмма состояний UML.', 'States and transitions are a UML state diagram.'),
    rule(
      'n-organization',
      ['task:organization'],
      'orgchart',
      0.85,
      'Подчинение и команду показывает организационная структура.',
      'An organisation chart shows reporting lines and a team.',
    ),
    rule(
      'n-node-tree',
      ['task:process', 'task:structure'],
      'nodetree',
      0.3,
      'Иерархию функций IDEF0 по уровням показывает дерево узлов.',
      'The hierarchy of IDEF0 functions by level is shown by a node tree.',
    ),
    rule('n-network', ['task:network'], 'network', 0.85, 'Для компьютерной сети есть схема сети.', 'There is a network diagram for a computer network.'),
    rule(
      'n-structure',
      ['task:structure'],
      'uml-class',
      0.4,
      'Структуру можно описать диаграммой классов.',
      'A structure can be described by a class diagram.',
    ),
    rule(
      'n-classes',
      ['task:structure', 'classes'],
      'uml-class',
      0.75,
      'Классы программы — диаграмма классов UML.',
      'Classes of a program are a UML class diagram.',
    ),
    rule(
      'n-structure-map',
      ['task:structure'],
      'mindmap',
      0.35,
      'Если строгие правила не нужны, подойдёт ментальная карта.',
      'If strict rules are not needed, a mind map fits.',
    ),
    rule('n-decisions', ['task:decisions'], 'decision', 0.85, 'Выбор по вопросам — дерево решений.', 'A choice by questions is a decision tree.'),
    rule(
      'n-ideas',
      ['task:ideas'],
      'mindmap',
      0.8,
      'Идеи и план без строгих правил удобно собирать в ментальную карту.',
      'Ideas and a plan without strict rules fit a mind map.',
    ),
  ],
  // Words of a description that show a task. A found word gives the fact "task:<id>"; the certainty grows with the number of words.
  keywords: {
    process: {
      ru: ['процесс', 'этап', 'шаг', 'сначала', 'затем', 'потом', 'алгоритм', 'если', 'проверя', 'утвержд'],
      en: ['process', 'step', 'first', 'then', 'workflow', 'algorithm', 'approve', 'if '],
    },
    data: {
      ru: ['таблиц', 'сущност', 'база данных', 'хранилищ', 'атрибут', 'поток данных', 'связь'],
      en: ['table', 'entity', 'database', 'storage', 'attribute', 'data flow', 'relation'],
    },
    interaction: {
      ru: ['отправляет', 'сообщен', 'запрос', 'ответ', 'вызыва', 'взаимодейств'],
      en: ['sends', 'message', 'request', 'response', 'calls', 'interaction'],
    },
    structure: { ru: ['структур', 'класс', 'модул', 'компонент', 'иерарх'], en: ['structure', 'class', 'module', 'component', 'hierarchy'] },
    states: { ru: ['состояни', 'переход', 'статус', 'автомат'], en: ['state', 'transition', 'status', 'automaton'] },
    organization: {
      ru: ['руковод', 'подчин', 'отдел', 'команд', 'директор', 'сотрудник'],
      en: ['manager', 'department', 'team', 'director', 'employee', 'reports to'],
    },
    network: { ru: ['сеть', 'маршрутизатор', 'сервер', 'коммутатор', 'роутер', 'файрвол'], en: ['network', 'router', 'server', 'switch', 'firewall', 'lan'] },
    decisions: { ru: ['выбор', 'выбрать', 'вариант', 'дерево решений'], en: ['choose', 'choice', 'option', 'decision tree'] },
    ideas: { ru: ['идея', 'план', 'мозговой', 'карта'], en: ['idea', 'plan', 'brainstorm', 'map'] },
  },
};
