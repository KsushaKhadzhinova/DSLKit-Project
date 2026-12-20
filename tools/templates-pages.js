import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { TEMPLATES } from '../site/js/notations/templates.js';
import { TEMPLATES_RU } from '../site/js/notations/templates.ru.js';

export const GUIDES = [
  {
    slug: 'idef0',
    ru: {
      name: 'IDEF0',
      about: 'функциональная модель процесса: блоки с входами, управлением, выходами и механизмами',
      hint: 'У каждого блока строки input, control, output и mechanism; стрелка arrow соединяет выход одного блока со входом другого.',
    },
    en: {
      name: 'IDEF0',
      about: 'a functional model of a process: boxes with inputs, controls, outputs and mechanisms',
      hint: 'Each box has input, control, output and mechanism lines; an arrow joins the output of one box to the input of another.',
    },
  },
  {
    slug: 'dfd',
    ru: {
      name: 'DFD',
      about: 'диаграмма потоков данных: внешние сущности, процессы и потоки между ними',
      hint: 'Замените имена сущностей и процессов и опишите потоки строками flow.',
    },
    en: {
      name: 'DFD',
      about: 'a data flow diagram: external entities, processes and the flows between them',
      hint: 'Replace the names of the entities and processes and describe the flows with flow lines.',
    },
  },
  {
    slug: 'bpmn',
    ru: {
      name: 'BPMN',
      about: 'модель бизнес-процесса: события, задачи и переходы',
      hint: 'Замените названия задач и событий и поправьте переходы между ними.',
    },
    en: {
      name: 'BPMN',
      about: 'a business process model: events, tasks and the transitions between them',
      hint: 'Replace the names of the tasks and events and adjust the transitions between them.',
    },
  },
  {
    slug: 'erd',
    ru: { name: 'ERD', about: 'модель данных: сущности, поля и связи', hint: 'Замените сущности и поля и опишите связи между сущностями.' },
    en: {
      name: 'ERD',
      about: 'a data model: entities, fields and relations',
      hint: 'Replace the entities and fields and describe the relations between the entities.',
    },
  },
  {
    slug: 'petri',
    ru: {
      name: 'сети Петри',
      about: 'сеть Петри: позиции с метками, переходы и дуги',
      hint: 'Позиции place хранят метки tokens, переходы transition их перемещают, дуги arc соединяют позиции и переходы, weight задаёт число переносимых меток.',
    },
    en: {
      name: 'Petri nets',
      about: 'a Petri net: places with tokens, transitions and arcs',
      hint: 'Places hold tokens, transitions move them, arcs join places and transitions, and weight sets how many tokens move.',
    },
  },
  {
    slug: 'uml-class',
    ru: {
      name: 'UML-диаграмма классов',
      about: 'UML-диаграмма классов: классы, их поля и методы, связи',
      hint: 'Замените классы и их члены и опишите связи между классами.',
    },
    en: {
      name: 'UML class diagram',
      about: 'a UML class diagram: classes, their fields and methods, and the links between them',
      hint: 'Replace the classes and their members and describe the links between the classes.',
    },
  },
  {
    slug: 'uml-sequence',
    ru: {
      name: 'UML-диаграмма последовательности',
      about: 'UML-диаграмма последовательности: участники и порядок сообщений',
      hint: 'Замените участников и опишите сообщения в том порядке, в котором они идут.',
    },
    en: {
      name: 'UML sequence diagram',
      about: 'a UML sequence diagram: participants and the order of messages',
      hint: 'Replace the participants and describe the messages in the order they are sent.',
    },
  },
  {
    slug: 'uml-usecase',
    ru: {
      name: 'UML-диаграмма вариантов использования',
      about: 'UML-диаграмма вариантов использования: действующие лица и сценарии',
      hint: 'Замените действующих лиц и сценарии и свяжите их.',
    },
    en: { name: 'UML use case diagram', about: 'a UML use case diagram: actors and use cases', hint: 'Replace the actors and use cases and link them.' },
  },
  {
    slug: 'gost',
    ru: {
      name: 'блок-схема по ГОСТ 19.701-90',
      about: 'блок-схема алгоритма по ГОСТ 19.701-90',
      hint: 'Замените шаги алгоритма и условия и поправьте переходы.',
    },
    en: {
      name: 'Flowchart (GOST 19.701-90)',
      about: 'an algorithm flowchart by GOST 19.701-90',
      hint: 'Replace the steps of the algorithm and the conditions and adjust the transitions.',
    },
  },
];

const TEXT = {
  ru: {
    title: (name) => `${name} как код: шаблон DSLKit`,
    description: (name, about) => `Готовый шаблон DSLKit: ${about}. Код на DSL, как его изменить и как открыть в редакторе диаграмм как кода.`,
    h1: (name) => `${name} как код: шаблон DSLKit`,
    intro: (name, about) =>
      `${name} – ${about}. Ниже готовый шаблон на языке DSLKit (DSL Kit App): его можно открыть в редакторе одной кнопкой и изменить под свою схему.`,
    codeTitle: 'Код шаблона',
    stepsTitle: 'Как использовать',
    steps: (hint) => [
      'Откройте шаблон в редакторе по ссылке ниже или вставьте код в редактор вручную.',
      hint,
      'Нажмите «Запустить»: ошибки и предупреждения по правилам нотации появятся в панели проблем с номером строки. Диаграмму можно сохранить в SVG, PNG, JPEG, draw.io или HTML через меню «⋯».',
    ],
    open: 'Открыть шаблон в редакторе',
    docs: 'Документация',
    compare: 'Сравнение с PlantUML, Mermaid и draw.io',
    hub: 'Все шаблоны',
    hubTitle: 'Шаблоны диаграмм как кода: DSLKit',
    hubDescription:
      'Готовые шаблоны DSLKit (DSL Kit App) для IDEF0, DFD, BPMN, ERD, сетей Петри, UML и блок-схем по ГОСТ: код на DSL и открытие в редакторе одной кнопкой.',
    hubH1: 'Шаблоны диаграмм как кода',
    hubIntro: 'Выберите нотацию: у каждой есть готовый шаблон на DSL, который открывается в редакторе DSLKit.',
    base: '',
  },
  en: {
    title: (name) => `${name} as code: DSLKit template`,
    description: (name, about) => `A ready DSLKit template for ${about}. The DSL code, how to change it and how to open it in the diagram-as-code editor.`,
    h1: (name) => `${name} as code: DSLKit template`,
    intro: (name, about) =>
      `${name} is ${about}. Below is a ready template in the DSLKit (DSL Kit App) language: open it in the editor with one button and change it to fit your diagram.`,
    codeTitle: 'Template code',
    stepsTitle: 'How to use it',
    steps: (hint) => [
      'Open the template in the editor with the link below, or paste the code into the editor by hand.',
      hint,
      'Press Run: errors and warnings against the rules of the notation appear in the problems panel with the line number. Save the diagram as SVG, PNG, JPEG, draw.io or HTML from the "⋯" menu.',
    ],
    open: 'Open the template in the editor',
    docs: 'Documentation',
    compare: 'Compared with PlantUML, Mermaid and draw.io',
    hub: 'All templates',
    hubTitle: 'Diagram-as-code templates: DSLKit',
    hubDescription:
      'Ready DSLKit (DSL Kit App) templates for IDEF0, DFD, BPMN, ERD, Petri nets, UML and GOST flowcharts: DSL code and one button to open it in the editor.',
    hubH1: 'Diagram-as-code templates',
    hubIntro: 'Pick a notation: each has a ready DSL template that opens in the DSLKit editor.',
  },
};

const escapeHtml = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const prefix = (lang) => (lang === 'en' ? '/en' : '');

export const absolutize = (html, base) =>
  html.replace(/\b(href|src)="([^"]*)"/g, (whole, name, value) => {
    if (/^([a-z][a-z0-9+.-]*:|\/|#)/i.test(value)) return whole;
    const url = new URL(value, `https://site.test${base}`);
    return `${name}="${url.pathname}${url.search}${url.hash}"`;
  });

const articleOf = (lang, guide) => {
  const text = TEXT[lang];
  const { name, about, hint } = guide[lang];
  const code = (lang === 'ru' ? TEMPLATES_RU : TEMPLATES)[guide.slug];
  const links = [
    [`${prefix(lang)}/app/editor.html?template=${guide.slug}`, text.open],
    [`${prefix(lang)}/app/docs.html`, text.docs],
    [`${prefix(lang)}/compare.html`, text.compare],
    [`${prefix(lang)}/templates/`, text.hub],
  ];
  return `<article class="policy" aria-labelledby="policy-title">
        <h1 class="policy__title" id="policy-title">${escapeHtml(text.h1(name))}</h1>
        <p class="policy__text">${escapeHtml(text.intro(name, about))}</p>
        <section class="policy__section" aria-labelledby="template-code">
          <h2 class="policy__heading" id="template-code">${text.codeTitle}</h2>
          <div class="security-table-scroll" tabindex="0" role="group" aria-labelledby="template-code"><pre><code>${escapeHtml(code)}</code></pre></div>
        </section>
        <section class="policy__section" aria-labelledby="template-steps">
          <h2 class="policy__heading" id="template-steps">${text.stepsTitle}</h2>
          <ol>
${text
  .steps(hint)
  .map((step) => `            <li>${escapeHtml(step)}</li>`)
  .join('\n')}
          </ol>
        </section>
        <p class="policy__text">${links.map(([href, label]) => `<a class="form__link" href="${href}">${escapeHtml(label)}</a>`).join(' · ')}</p>
      </article>`;
};

const hubOf = (lang) => {
  const text = TEXT[lang];
  return `<article class="policy" aria-labelledby="policy-title">
        <h1 class="policy__title" id="policy-title">${text.hubH1}</h1>
        <p class="policy__text">${text.hubIntro}</p>
        <ul>
${GUIDES.map(
  (guide) => `          <li><a class="form__link" href="${prefix(lang)}/templates/${guide.slug}/">${escapeHtml(TEXT[lang].h1(guide[lang].name))}</a></li>`,
).join('\n')}
        </ul>
      </article>`;
};

export const pageFrom = (skeleton, { lang, title, description, article, path }) => {
  const other = lang === 'en' ? path.replace(/^\/en/, '') : `/en${path}`;
  return skeleton
    .replace(/<article class="policy".*?<\/article>/s, () => article)
    .replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(title)}</title>`)
    .replace(/(<meta\s+name="description"\s+content=")[^"]*"/s, (_, head) => `${head}${escapeHtml(description)}"`)
    .replace(/href="[^"]*privacy\.html"(\s+hreflang)/g, (_, tail) => `href="${other}"${tail}`);
};

export const templatePages = (skeletons) => {
  const pages = {};
  for (const lang of ['ru', 'en']) {
    const base = lang === 'en' ? '/en/' : '/';
    const skeleton = absolutize(skeletons[lang], base);
    const text = TEXT[lang];
    const folder = (slug) => `${lang === 'en' ? 'en/' : ''}templates/${slug}`;
    pages[`${lang === 'en' ? 'en/' : ''}templates/index.html`] = pageFrom(skeleton, {
      lang,
      title: text.hubTitle,
      description: text.hubDescription,
      article: hubOf(lang),
      path: `${prefix(lang)}/templates/`,
    });
    for (const guide of GUIDES) {
      const { name, about } = guide[lang];
      pages[`${folder(guide.slug)}/index.html`] = pageFrom(skeleton, {
        lang,
        title: text.title(name),
        description: text.description(name, about),
        article: articleOf(lang, guide),
        path: `${prefix(lang)}/templates/${guide.slug}/`,
      });
    }
  }
  return pages;
};

export const writeTemplatePages = (to) => {
  const pages = templatePages({ ru: readFileSync(join(to, 'privacy.html'), 'utf8'), en: readFileSync(join(to, 'en', 'privacy.html'), 'utf8') });
  for (const [path, html] of Object.entries(pages)) {
    mkdirSync(dirname(join(to, path)), { recursive: true });
    writeFileSync(join(to, path), html);
  }
  return Object.keys(pages);
};
