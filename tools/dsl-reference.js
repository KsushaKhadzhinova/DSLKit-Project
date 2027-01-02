import { writeFileSync } from 'node:fs';
import { GRAMMAR, listNotations } from './render-api.js';
import { TEMPLATES, TEMPLATES_RU } from '../site/js/notations/index.js';

const TEXT = {
  ru: {
    title: 'Справочник языка DSLKit',
    intro:
      'DSLKit описывает диаграмму текстом: первая строка называет нотацию, остальные строки объявляют элементы и связи. Одна строка, один элемент или одна связь. Строки с «//» это комментарии, пустые строки игнорируются. Подписи пишутся в двойных кавычках, внутри кавычек «\\"» и «\n» работают как обычно. Положение блока на доске задаётся необязательным атрибутом pos=XxY. Цвет блока графовых нотаций (DFD, BPMN, ГОСТ, состояния и других, где блоки рисуются из фигур) задаётся необязательным атрибутом color=#rrggbb или color=#rgb, например process 2 "Оплата" color=#ffcc00. Допустим только такой вид: названия цветов и функции вроде rgb() отклоняются ошибкой. Цвет текста выбирается автоматически (чёрный или белый, контраст не ниже 4,5). В PlantUML и Mermaid цвет попадает у блок-схем (стиль узла); у остальных нотаций он не переносится, и редактор сообщает об этом.',
    grammar: 'Грамматика',
    pipeline: 'Как это работает',
    steps: [
      'Разбор: parseDiagram читает текст и строит модель с номерами строк и списком проблем.',
      'Проверка: каждая нотация и общие строгие правила (strict.js) сообщают об ошибках и предупреждениях на русском и английском.',
      'Отрисовка: собственный движок рисует SVG в браузере (site/js/notations), тот же код отдаёт сервер по POST /api/render.',
      'Экспорт: из той же модели получаются Graphviz, Mermaid и PlantUML; через /api/external/<язык> текст на другом языке рисует внешний сервис.',
    ],
    api: 'API',
    notations: 'Нотации',
    header: 'Заголовок',
    nodes: 'Элементы',
    edges: 'Связи',
    formats: 'Экспорт',
    example: 'Пример',
    exampleOther: 'Тот же пример на английском',
    none: 'пишутся в коде, см. пример',
    notes: {
      c4: [
        'Уровни C4 это отдельные диаграммы одной нотации (экспериментально, сверка с первоисточником не закончена). Контекст: `person`, `system`, `external`. Контейнеры, компоненты, код: `container`, `component`, `database`, `code`; `boundary id "Система"` рисуется рамкой вокруг элементов с `in=id`. Динамическая: связь `step a -> b "текст" n=1`, номера по порядку вызовов, каждый один раз. Развёртывание: `deploy id "Узел"` и связь `runs узел -> контейнер`. Уровни не смешивайте: система рядом с контейнерами, компонентами или кодом даёт предупреждение.',
      ],
      wbs: [
        '`project id "Название"` задаёт корень, `deliverable` результат, `work` пакет работ (лист дерева). `contains a -> b`: блок a состоит из b. Коды вида 1, 1.1, 1.1.1 продолжают друг друга. Необязательное `effort=12` задаёт трудоёмкость блока.',
        'Ошибки с номером строки: не один корень, несколько родителей, блок вне дерева, цикл, effort не число. Предупреждения: части у пакета работ, деление на одну часть, результат без пакетов работ, правило 100 % (части не дают целого), код не продолжает код родителя.',
      ],
      raci: [
        'Строки матрицы это задачи (`task`), столбцы это роли (`role`). Роль связывается с задачей по виду участия: `responsible` (R, выполняет), `accountable` (A, отвечает за результат), `consulted` (C, консультирует), `informed` (I, получает сведения). Одна роль может иметь несколько букв в одной задаче: `accountable pm -> plan` и `responsible pm -> plan` дают в клетке R/A.',
        'Ошибки с номером строки: у задачи больше одного A, связь идёт не от роли к задаче. Предупреждения: у задачи нет A или нет R (пока матрица пишется), повторная связь, роль без задач.',
      ],
      pert: [
        '`activity id "Название"` задаёт работу. Время: `duration=4` или три оценки PERT `o=2 m=4 p=6` (оптимистичная, вероятная, пессимистичная). Ожидаемое время te = (o + 4m + p) / 6 печатается под названием. `event id "Название"` это точка плана без длительности. `precedes a -> b`: b начинается после a.',
        'Ошибки с номером строки: время не число, не хватает оценок, нарушен порядок o ≤ m ≤ p, цикл зависимостей. Предупреждения: нет времени, несколько начал или концов, работа без связей. Совет называет критический путь и его длину.',
      ],
      bpmn: [
        '`pool id "Название"` задаёт пул (участника), `lane id "Название" pool=p` дорожку пула. Элемент называет свой дом атрибутом: `lane=l` (пул берётся из дорожки) или `pool=p` (пул без дорожек). Пул рисуется рамкой с названием слева, дорожки внутри. Поток не заканчивается на пуле и дорожке и не пересекает границу пула. В текстовые экспорты (Graphviz, Mermaid, PlantUML) попадают только элементы процесса.',
        '`message a -> b "Название"` задаёт поток сообщений: пунктирная линия между пулами. Концом может быть пул целиком («чёрный ящик»), но не дорожка и не шлюз. Поток сообщений не идёт внутри одного пула, из начального события и в конечное, и не входит в проверки потока управления.',
        '`dataobject id "Название"` задаёт объект данных, `association d -> t` связывает его с задачей пунктирной линией без стрелки; объект данных не входит в поток управления. `subprocess id "Название"` задаёт подпроцесс (рамка с маркером). `boundary id "Название" on=t type=timer` задаёт граничное событие на задаче или подпроцессе; типы: timer, error, message, signal, escalation, cancel, compensation, conditional. Поток из граничного события задаёт обработчик; в него поток не входит. Пункты не сверены с текстом OMG (`verified: false`).',
      ],
      archimate: [
        'Экспериментальная нотация: правила названы по ArchiMate 3.2 (The Open Group), пункты стандарта не подтверждены. Слои: бизнес (`business-actor`, `business-role`, `business-process`, `business-service`, `business-object`), приложение (`application-component`, `application-service`, `application-interface`, `data-object`), технология (`node`, `system-software`, `technology-service`, `artifact`). Слой задаёт цвет по умолчанию, `color=#rrggbb` его меняет.',
        'Связи: `composition`, `aggregation`, `assignment`, `realization`, `serving`, `access`, `influence`, `triggering`, `flow`, `specialization`, `association`. Предупреждения: состав, агрегация и специализация между слоями, serving снизу вверх нарушен, триггер и поток не между процессами и услугами. Ошибка: access не к пассивному элементу (бизнес-объект, объект данных, артефакт).',
      ],
      gantt: [
        '`task id "Название"` задаёт задачу. Начало: `start=3` (номер дня) или `start=2026-03-02`. Длительность: `days=5`; вместо неё можно задать конец `end=`. Дата в `end` это последний день работы, число это точка на оси, где задача заканчивается. Без `start` задача начинается после самой поздней задачи, от которой зависит.',
        '`done=40` показывает готовность в процентах, `color=#rrggbb` задаёт цвет, `milestone id` это веха без длительности.',
        '`group id "Название"` задаёт заголовок группы, задача входит в неё через `group=id`. `depends a -> b`: b выполняется после a.',
        'Ошибки с номером строки: цикл зависимостей, конец раньше начала, неизвестная задача или группа, зависимость от группы.',
        'Шкала показывает дни, а если в коде есть даты, то даты. Критический путь выделен цветом. В тёмной теме холст подбирает цвета, как у остальных нотаций; в экспорте лист белый.',
      ],
    },
    imports: 'Импорт файлов и картинок',
    importsIntro:
      'Мастер «Автоматическое построение» принимает файлы до 10 МБ. Формат определяется по содержимому, затем по расширению. Структурные форматы читает детерминированный импортёр без ключа ИИ (site/js/utils/diagram-file-import.js), картинки и PDF читает только ИИ сервера. Связи Mermaid всех видов (`--o`, `--x`, `<-->`, `==>`, `-.->`) становятся обычными связями: вид наконечника и двусторонность не переносятся. CSV читается по RFC 4180. Обрезанные до 80 знаков подписи, узлы с повторным id и незакрытая кавычка CSV перечисляются в замечаниях.',
    importsRows: [
      ['draw.io (.drawio, .dio, сжатое и несжатое), SVG (экспорт draw.io, Graphviz, Mermaid)', 'блок-схема ГОСТ, BPMN или граф, положения pos=XxY сохраняются'],
      ['JSON (nodes и edges, Cytoscape, Excalidraw, Lucid)', 'граф или блок-схема ГОСТ'],
      ['BPMN 2.0 XML (.bpmn)', 'BPMN с положениями из BPMNShape'],
      ['XMI (.xmi, .uml)', 'UML, диаграмма классов'],
      ['GraphML, GEXF, DOT (.dot, .gv), CSV и TSV со связями', 'граф'],
      ['Visio (.vdx, .vsdx)', 'блок-схема ГОСТ или граф'],
      ['Mermaid (.mmd, .md), PlantUML (.puml, .plantuml, .pu, .wsd), DSLKit (.dsl), текст', 'существующий импорт блок-схем, последовательностей и состояний'],
      ['png, jpeg, webp, gif, pdf', 'только ИИ с ключом на сервере; BMP не принимается'],
    ],
    importsHead: ['Формат', 'Результат'],
  },
  en: {
    title: 'DSLKit language reference',
    intro:
      'DSLKit describes a diagram as text: the first line names the notation, the other lines declare elements and links. One line is one element or one link. Lines starting with "//" are comments, blank lines are ignored. Labels go in double quotes; inside quotes backslash-quote and backslash-n work as usual. The place of a block on the board is the optional attribute pos=XxY. The colour of a block in graph notations (DFD, BPMN, GOST, state machines and others whose blocks are drawn from shapes) is the optional attribute color=#rrggbb or color=#rgb, for example process 2 "Pay" color=#ffcc00. Only this form is accepted: colour names and functions such as rgb() are rejected with an error. The text colour is chosen automatically (black or white, contrast at least 4.5). In PlantUML and Mermaid the colour is carried for flowcharts (a node style); other notations do not carry it, and the editor says so.',
    grammar: 'Grammar',
    pipeline: 'How it works',
    steps: [
      'Parsing: parseDiagram reads the text and builds a model with line numbers and a list of problems.',
      'Checking: every notation and the shared strict rules (strict.js) report errors and warnings in Russian and English.',
      'Drawing: the own engine draws SVG in the browser (site/js/notations), and the server returns the same drawing for POST /api/render.',
      'Export: the same model gives Graphviz, Mermaid and PlantUML; text in another language is drawn by an external service through /api/external/<language>.',
    ],
    api: 'API',
    notations: 'Notations',
    header: 'Header',
    nodes: 'Elements',
    edges: 'Links',
    formats: 'Export',
    example: 'Example',
    exampleOther: 'The same example in Russian',
    none: 'written in the code, see the example',
    notes: {
      c4: [
        'The C4 levels are separate diagrams of one notation (experimental, not yet checked against the source). Context: `person`, `system`, `external`. Containers, components, code: `container`, `component`, `database`, `code`; `boundary id "System"` is drawn as a frame round the elements with `in=id`. Dynamic: the link `step a -> b "text" n=1`, numbers in the order of the calls, each once. Deployment: `deploy id "Node"` and the link `runs node -> container`. Do not mix the levels: a system next to containers, components or code gives a warning.',
      ],
      wbs: [
        '`project id "Name"` is the root, `deliverable` a result, `work` a work package (a leaf of the tree). `contains a -> b`: the block a consists of b. Codes such as 1, 1.1, 1.1.1 continue each other. The optional `effort=12` gives the effort of a block.',
        'Errors with line numbers: not one root, several parents, a block outside the tree, a loop, effort that is not a number. Warnings: parts of a work package, a cut into one part, a deliverable without work packages, the 100% rule (the parts do not give the whole), a code that does not continue the code of its parent.',
      ],
      raci: [
        'The rows of the matrix are tasks (`task`), the columns are roles (`role`). A role is linked to a task by the kind of its part: `responsible` (R, does the work), `accountable` (A, answers for the result), `consulted` (C, advises), `informed` (I, is told). One role may hold several letters in a task: `accountable pm -> plan` and `responsible pm -> plan` give R/A in the cell.',
        'Errors with line numbers: a task with more than one A, a link that does not go from a role to a task. Warnings: a task with no A or no R (while the matrix is being written), a repeated link, a role without tasks.',
      ],
      pert: [
        '`activity id "Name"` declares a piece of work. Its time is `duration=4` or the three estimates of PERT `o=2 m=4 p=6` (optimistic, most likely, pessimistic). The expected time te = (o + 4m + p) / 6 is printed under the name. `event id "Name"` is a point of the plan with no length. `precedes a -> b`: b starts after a.',
        'Errors with line numbers: a time that is not a number, missing estimates, the order o ≤ m ≤ p broken, a loop of dependencies. Warnings: no time, several starts or ends, an isolated work. A hint tells the critical path and its length.',
      ],
      bpmn: [
        '`pool id "Name"` declares a pool (a participant), `lane id "Name" pool=p` a lane of a pool. An element names its home with an attribute: `lane=l` (the pool is taken from the lane) or `pool=p` (a pool without lanes). A pool is drawn as a frame with its name on the left, the lanes inside. A flow does not end at a pool or a lane and does not cross the boundary of a pool. The text exports (Graphviz, Mermaid, PlantUML) carry only the elements of the process.',
        '`message a -> b "Name"` declares a message flow: a dashed line between pools. An end may be a whole pool (a black box) but not a lane or a gateway. A message flow does not run inside one pool, out of a start event or into an end event, and it takes no part in the sequence flow checks.',
        '`dataobject id "Name"` declares a data object, `association d -> t` joins it to a task with a dotted line without an arrow; a data object takes no part in the sequence flow. `subprocess id "Name"` declares a sub-process (a box with a marker). `boundary id "Name" on=t type=timer` declares a boundary event on a task or a sub-process; types: timer, error, message, signal, escalation, cancel, compensation, conditional. The flow that leaves a boundary event is its handler; nothing flows into it. The items are not checked against the OMG text (`verified: false`).',
      ],
      archimate: [
        'An experimental notation: the rules are named after ArchiMate 3.2 (The Open Group), the clauses are not confirmed. Layers: business (`business-actor`, `business-role`, `business-process`, `business-service`, `business-object`), application (`application-component`, `application-service`, `application-interface`, `data-object`), technology (`node`, `system-software`, `technology-service`, `artifact`). The layer sets the default colour, `color=#rrggbb` changes it.',
        'Relationships: `composition`, `aggregation`, `assignment`, `realization`, `serving`, `access`, `influence`, `triggering`, `flow`, `specialization`, `association`. Warnings: composition, aggregation and specialization across layers, serving that points up the stack, triggering or flow not between processes and services. Error: access that does not end at a passive element (business object, data object, artifact).',
      ],
      gantt: [
        '`task id "Name"` declares a task. Its start is `start=3` (a day number) or `start=2026-03-02`. Its length is `days=5`, or give the end with `end=`. A date in `end` is the last day of work, a number is the point on the axis where the task stops. Without `start` a task follows the latest task it depends on.',
        '`done=40` shows progress in percent, `color=#rrggbb` sets the colour, `milestone id` is a point without length.',
        '`group id "Name"` is a group heading, a task joins it with `group=id`. `depends a -> b`: b comes after a.',
        'Errors with line numbers: a loop of dependencies, an end before the start, an unknown task or group, a dependency on a group.',
        'The axis shows days, or dates when the code has dates. The critical path is highlighted. In the dark theme the canvas adapts the colours, as for the other notations; an export has white paper.',
      ],
    },
    imports: 'Importing files and pictures',
    importsIntro:
      'The wizard "Automatic build" takes files up to 10 MB. The format is found by the content first, then by the extension. Structured formats are read by the deterministic importer without an AI key (site/js/utils/diagram-file-import.js); pictures and PDF are read only by the AI of the server. Mermaid links of every form (`--o`, `--x`, `<-->`, `==>`, `-.->`) become plain links: the arrowhead and the double direction are not carried over. CSV is read by RFC 4180. Labels cut to 80 characters, nodes with a repeated id and an unclosed CSV quote are listed in the notes.',
    importsRows: [
      ['draw.io (.drawio, .dio, compressed or not), SVG (export of draw.io, Graphviz, Mermaid)', 'GOST flowchart, BPMN or graph, positions pos=XxY are kept'],
      ['JSON (nodes and edges, Cytoscape, Excalidraw, Lucid)', 'graph or GOST flowchart'],
      ['BPMN 2.0 XML (.bpmn)', 'BPMN with the positions of BPMNShape'],
      ['XMI (.xmi, .uml)', 'UML class diagram'],
      ['GraphML, GEXF, DOT (.dot, .gv), CSV and TSV with links', 'graph'],
      ['Visio (.vdx, .vsdx)', 'GOST flowchart or graph'],
      ['Mermaid (.mmd, .md), PlantUML (.puml, .plantuml, .pu, .wsd), DSLKit (.dsl), text', 'the existing import of flowcharts, sequence and state diagrams'],
      ['png, jpeg, webp, gif, pdf', 'only the AI with a key on the server; BMP is not accepted'],
    ],
    importsHead: ['Format', 'Result'],
  },
};

const API_ROWS = [
  ['GET', '/api/notations', '{ notations: [{ id, short, name, header, formats, nodes, edges }] }'],
  ['GET', '/api/grammar', '{ grammar, header }'],
  ['GET', '/api/engines', '{ own, external: [{ id, endpoint }] }'],
  ['POST', '/api/validate', '{ source, lang } -> { notation, valid, problems: [{ line, severity, code, message }] }'],
  ['POST', '/api/parse', '{ source, lang } -> { notation, valid, problems, model }'],
  ['POST', '/api/generate', '{ source, format, lang } -> { notation, format, text }'],
  ['POST', '/api/render', '{ source, lang } -> { notation, valid, problems, svg } (Accept: image/svg+xml gives the bare SVG)'],
  ['POST', '/api/external/<language>', '{ source } -> SVG of the external service (Kroki-compatible, KROKI_URL)'],
];

// The reference of the language, built from the notations themselves, so it never differs from the code.
export const buildReference = (lang = 'ru') => {
  const t = TEXT[lang === 'en' ? 'en' : 'ru'];
  const lines = [
    `# ${t.title}`,
    '',
    t.intro,
    '',
    `## ${t.pipeline}`,
    '',
    ...t.steps.map((step, index) => `${index + 1}. ${step}`),
    '',
    `## ${t.grammar}`,
    '',
    '```',
    GRAMMAR,
    '```',
    '',
    `## ${t.api}`,
    '',
  ];
  lines.push(
    '| Method | Path | Body and answer |',
    '| --- | --- | --- |',
    ...API_ROWS.map(([method, path, body]) => `| ${method} | \`${path}\` | ${body.replaceAll('|', '\\|')} |`),
    '',
    `## ${t.imports}`,
    '',
    t.importsIntro,
    '',
    `| ${t.importsHead[0]} | ${t.importsHead[1]} |`,
    '| --- | --- |',
    ...t.importsRows.map(([format, result]) => `| ${format} | ${result} |`),
    '',
    `## ${t.notations}`,
    '',
  );
  listNotations(lang).forEach((item) => {
    const words = (map) =>
      map
        ? Object.keys(map)
            .map((word) => `\`${word}\``)
            .join(', ')
        : t.none;
    lines.push(
      `### ${item.name}`,
      '',
      `- ${t.header}: \`${item.header}\``,
      `- ${t.nodes}: ${words(item.nodes)}`,
      `- ${t.edges}: ${words(item.edges)}`,
      `- ${t.formats}: ${item.formats.join(', ')}`,
      '',
    );
    if (Object.hasOwn(t.notes, item.id)) lines.push(...t.notes[item.id].flatMap((note) => [note, '']));
    const key = item.id;
    const [own, other] = lang === 'en' ? [TEMPLATES, TEMPLATES_RU] : [TEMPLATES_RU, TEMPLATES];
    if (own[key]) lines.push(`${t.example}:`, '', '```', own[key], '```', '', `${t.exampleOther}:`, '', '```', other[key], '```', '');
  });
  return `${lines.join('\n').trimEnd()}\n`;
};

export const writeReference = (dir) => {
  writeFileSync(`${dir}/DSL-REFERENCE.md`, buildReference('ru'));
  writeFileSync(`${dir}/DSL-REFERENCE.en.md`, buildReference('en'));
};
