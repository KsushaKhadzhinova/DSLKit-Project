import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { basename, join, relative, sep } from 'node:path';
import { NOTATION_KEYS } from '../site/js/notations/index.js';

const NOTATIONS_COUNT = NOTATION_KEYS.length;
export const ORIGIN = 'https://dslkit.app';
export const CONFIG = JSON.parse(readFileSync(new URL('./seo.config.json', import.meta.url), 'utf8'));
const VERIFICATION_NAMES = { google: 'google-site-verification', bing: 'msvalidate.01', yandex: 'yandex-verification' };
export const SITEMAP_LIMIT = 5000;
const REPOSITORY = 'https://github.com/KsushaKhadzhinova/DSLKit-Project';
const IMAGE = `${ORIGIN}/images/og-image.png`;
const OLD_ORIGIN = /https:\/\/dslkit\.io/g;

const INDEXED = new Set([
  'index.html',
  'pricing.html',
  'compare.html',
  'privacy.html',
  'terms.html',
  'offer.html',
  'refund.html',
  'app/docs.html',
  'app/editor.html',
  'app/welcome.html',
]);

const COPY = {
  'index.html': {
    ru: {
      title: 'DSLKit (DSL Kit App): диаграммы как код онлайн – UML, BPMN, IDEF0',
      description:
        'DSLKit, он же DSL Kit App – онлайн-редактор диаграмм как кода: UML, BPMN, ER-диаграммы, IDEF0, DFD, сети Петри и блок-схемы по ГОСТ 19.701-90. Схема пишется текстом.',
    },
    en: {
      title: 'DSLKit (DSL Kit App): diagram as code editor online – UML, BPMN, ERD',
      description: `DSLKit, also written DSL Kit App, is a free online diagram as code editor with ${NOTATIONS_COUNT} notations: UML, BPMN, ERD, IDEF0, DFD and Petri nets. Write text, see the diagram, no sign-up needed.`,
    },
  },
  'app/welcome.html': {
    ru: {
      title: 'Начало работы с DSLKit: первая диаграмма за минуту',
      description: 'Первые шаги в DSLKit: выберите шаблон UML, BPMN, ERD, DFD, IDEF0 или сети Петри и откройте его в редакторе диаграмм как кода.',
    },
    en: {
      title: 'Getting started with DSLKit: your first diagram as code in a minute',
      description: 'First steps in DSLKit: pick a ready UML, BPMN, ERD, DFD, IDEF0 or Petri net template and open it in the online diagram as code editor.',
    },
  },
  'app/editor.html': {
    ru: {
      title: 'Онлайн-редактор диаграмм: UML, BPMN, ER, IDEF0 – DSLKit',
      description:
        'Онлайн-редактор диаграмм DSLKit: слева текст на DSL, справа диаграмма. UML, BPMN, ER-диаграммы, DFD, IDEF0, сети Петри, экспорт в SVG и PNG, работа без сети.',
    },
    en: {
      title: 'Online UML and BPMN diagram editor, diagram as code – DSLKit',
      description:
        'The DSLKit online editor: DSL text on the left, the diagram on the right. UML, BPMN, ERD, DFD, IDEF0 and Petri nets, export to SVG and PNG, works offline.',
    },
  },
  'compare.html': {
    ru: {
      title: 'DSLKit, PlantUML, Mermaid и draw.io: сравнение редакторов',
      description:
        'Честное сравнение редакторов диаграмм: DSLKit, PlantUML, Mermaid и draw.io. Текст или мышь, нотации (UML, BPMN, IDEF0, DFD), проверка правил, цена и ограничения.',
    },
    en: {
      title: 'DSLKit vs PlantUML vs Mermaid vs draw.io: diagram as code compared',
      description:
        'DSLKit compared with PlantUML, Mermaid and draw.io: notations, checks against the rules of the notation, and price. Facts about the others come from their official sites.',
    },
  },
};

// Russian copy for pages whose own title and description are generic.
Object.assign(COPY, {
  'pricing.html': {
    en: {
      title: 'DSLKit plans and prices: free diagram as code editor',
      description:
        'DSLKit plans: the diagram as code editor is free in the beta. Paid plans are a prototype and cannot be bought yet. Prices in USD, no online payment.',
    },
    ru: {
      title: 'Тарифы DSLKit: бесплатный редактор диаграмм и платные планы',
      description:
        'Тарифы DSLKit (DSL Kit App): Free, Pro, Team и Enterprise. В бете редактор диаграмм как кода бесплатен; платные планы пока прототип, купить их нельзя.',
    },
  },
  'app/docs.html': {
    en: {
      title: 'DSLKit documentation: DSL syntax, notations and guides',
      description:
        'DSLKit documentation: DSL syntax, the rules of each notation (UML, BPMN, ERD, IDEF0, DFD, Petri nets), export and step-by-step diagram as code guides.',
    },
    ru: {
      title: 'Справка DSLKit: язык DSL, нотации и гайды по диаграммам',
      description:
        'Справка DSLKit: синтаксис DSL, правила нотаций (UML, BPMN, ER, IDEF0, DFD, сети Петри, ГОСТ 19.701-90), экспорт и пошаговые гайды по диаграммам как коду.',
    },
  },
});

// Questions answered on the page itself; the FAQPage markup repeats them in the same words.
export const FAQ = {
  'compare.html': {
    ru: [
      {
        q: 'Чем DSLKit отличается от PlantUML и Mermaid?',
        a: `Все три описывают схему текстом. В DSLKit ${NOTATIONS_COUNT} нотаций, среди них IDEF0, DFD, сети Петри и блок-схемы по ГОСТ 19.701-90, а ошибки по правилам нотации показываются с номером строки. На сайте PlantUML IDEF0, DFD и сети Петри не заявлены.`,
      },
      {
        q: 'Можно ли рисовать BPMN и UML онлайн без установки?',
        a: 'Да. Редактор DSLKit работает в браузере: слева текст на DSL, справа диаграмма. Для пробы регистрация не нужна, в бете редактор бесплатен.',
      },
      {
        q: 'Чем DSLKit отличается от draw.io?',
        a: 'draw.io рисуется мышью, фигура за фигурой, и правил нотации не проверяет. DSLKit строит диаграмму из текста и проверяет её по правилам выбранной нотации. Результат можно сохранить в файл draw.io.',
      },
    ],
    en: [
      {
        q: 'How does DSLKit differ from PlantUML and Mermaid?',
        a: `All three describe a diagram as text. DSLKit has ${NOTATIONS_COUNT} notations, among them IDEF0, DFD, Petri nets and GOST 19.701-90 flowcharts, and it shows errors against the rules of the notation with the line number. IDEF0, DFD and Petri nets are not stated on the PlantUML site.`,
      },
      {
        q: 'Can I draw BPMN and UML online without installing anything?',
        a: 'Yes. The DSLKit editor runs in the browser: DSL text on the left, the diagram on the right. No sign-up is needed to try it, and the editor is free in the beta.',
      },
      {
        q: 'How does DSLKit differ from draw.io?',
        a: 'draw.io is drawn with the mouse, shape by shape, and does not check the rules of a notation. DSLKit builds the diagram from text and checks it against the rules of the chosen notation. The result can be saved as a draw.io file.',
      },
    ],
  },
};

const FEATURES_RU = [
  'Диаграммы как код: схема описывается текстом на DSL',
  'UML, BPMN, ER-диаграммы, IDEF0, DFD, сети Петри и блок-схемы по ГОСТ 19.701-90',
  'Проверка схемы по правилам нотации с номером строки',
  'Экспорт в SVG, PNG, JPEG, draw.io и HTML',
  'Работа без сети',
];

const FEATURES = {
  en: [
    'Diagram as code: write DSL text, get the diagram',
    `${NOTATIONS_COUNT} notations including UML, BPMN, ERD, DFD, IDEF0 and Petri nets`,
    'Checks against the rules of the notation with line numbers',
    'Export to SVG, PNG, JPEG and draw.io',
    'Works offline as a web application',
  ],
  ru: FEATURES_RU,
};
const IMAGE_ALT = { ru: 'DSLKit: диаграммы как код', en: 'DSLKit: diagrams as code' };
const HOME_NAME = { ru: 'Главная', en: 'Home' };

const listHtml = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'errors' ? [] : listHtml(path);
    return entry.name.endsWith('.html') ? [path] : [];
  });

export const urlOf = (path) => {
  const clean = path.replace(/(^|\/)index\.html$/, '$1');
  return `${ORIGIN}/${clean}`;
};
export const langOf = (path) => (path.startsWith('en/') ? 'en' : 'ru');
export const pairOf = (path) => (path.startsWith('en/') ? path.slice(3) : `en/${path}`);
export const isIndexed = (path) => {
  const plain = path.startsWith('en/') ? path.slice(3) : path;
  return INDEXED.has(plain) || plain.startsWith('templates/');
};

const escapeAttr = (text) => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
const unescapeAttr = (text) => text.replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&amp;', '&');
const jsonLd = (data) => `<script type="application/ld+json">${JSON.stringify(data).replaceAll('<', '\\u003c')}</script>`;

const read = (html) => {
  const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '';
  const description = /<meta\s+name="description"\s+content="([^"]*)"/.exec(html)?.[1] ?? '';
  return { title: unescapeAttr(title.trim()), description: unescapeAttr(description.trim()) };
};

const STRIPPED = [
  /[ \t]*<link\s+rel="canonical"[^>]*>\n?/g,
  /[ \t]*<link\s+rel="alternate"\s+hreflang="[^"]*"[^>]*>\n?/g,
  /[ \t]*<meta\s+(?:name|property)="(?:og|twitter):[^"]*"\s+content="[^"]*"\s*\/?>\n?/g,
  /[ \t]*<meta\s+name="robots"[^>]*>\n?/g,
  /[ \t]*<script type="application\/ld\+json">[\s\S]*?<\/script>\n?/g,
];

const breadcrumbs = (path, lang, name) => ({
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: HOME_NAME[lang], item: urlOf(lang === 'en' ? 'en/index.html' : 'index.html') },
    { '@type': 'ListItem', position: 2, name, item: urlOf(path) },
  ],
});

const structuredData = ({ path, lang, title, description }) => {
  const faq = FAQ[path.replace(/^en\//, '')]?.[lang];
  const home = urlOf(lang === 'en' ? 'en/index.html' : 'index.html');
  const graph = [];
  if (path.endsWith('index.html')) {
    graph.push(
      {
        '@type': 'Organization',
        '@id': `${ORIGIN}/#organization`,
        name: 'DSLKit',
        alternateName: ['DSL Kit', 'DSL Kit App'],
        sameAs: [REPOSITORY],
        url: ORIGIN,
        logo: `${ORIGIN}/images/icons/icon-512.png`,
      },
      {
        '@type': 'WebSite',
        '@id': `${ORIGIN}/#website`,
        name: 'DSLKit',
        alternateName: ['DSL Kit', 'DSL Kit App'],
        url: home,
        inLanguage: lang,
        publisher: { '@id': `${ORIGIN}/#organization` },
      },
    );
  } else graph.push(breadcrumbs(path, lang, title.split(/ [–—] /)[0]));
  if (faq)
    graph.push({
      '@type': 'FAQPage',
      inLanguage: lang,
      mainEntity: faq.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
    });
  if (path.endsWith('app/editor.html') || path.endsWith('index.html')) {
    graph.push({
      '@type': 'SoftwareApplication',
      name: 'DSLKit',
      url: urlOf(path),
      description,
      applicationCategory: 'DeveloperApplication',
      featureList: FEATURES[lang],
      operatingSystem: 'Any',
      inLanguage: lang,
      image: IMAGE,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    });
  }
  return { '@context': 'https://schema.org', '@graph': graph };
};

const headBlock = ({ path, lang, title, description }) => {
  const url = urlOf(path);
  const other = lang === 'en' ? 'ru' : 'en';
  const ru = urlOf(lang === 'ru' ? path : pairOf(path));
  const en = urlOf(lang === 'en' ? path : pairOf(path));
  const meta = (key, name, content) => `<meta ${key}="${name}" content="${escapeAttr(content)}" />`;
  return [
    meta('name', 'robots', 'index, follow, max-image-preview:large'),
    `<link rel="canonical" href="${url}" />`,
    `<link rel="alternate" hreflang="ru" href="${ru}" />`,
    `<link rel="alternate" hreflang="en" href="${en}" />`,
    `<link rel="alternate" hreflang="x-default" href="${en}" />`,
    meta('property', 'og:type', 'website'),
    meta('property', 'og:site_name', 'DSLKit'),
    meta('property', 'og:title', title),
    meta('property', 'og:description', description),
    meta('property', 'og:url', url),
    meta('property', 'og:locale', lang === 'en' ? 'en_US' : 'ru_RU'),
    meta('property', 'og:locale:alternate', other === 'en' ? 'en_US' : 'ru_RU'),
    meta('property', 'og:image', IMAGE),
    meta('property', 'og:image:width', '1200'),
    meta('property', 'og:image:height', '630'),
    meta('property', 'og:image:alt', IMAGE_ALT[lang]),
    meta('name', 'twitter:card', 'summary_large_image'),
    meta('name', 'twitter:title', title),
    meta('name', 'twitter:description', description),
    meta('name', 'twitter:image', IMAGE),
    meta('name', 'twitter:image:alt', IMAGE_ALT[lang]),
    jsonLd(structuredData({ path, lang, title, description })),
  ];
};

export const stampPage = (html, path, config = CONFIG) => {
  const lang = langOf(path);
  const indexed = isIndexed(path);
  const found = read(html);
  const copy = COPY[path.replace(/^en\//, '')]?.[lang];
  const title = copy?.title ?? found.title;
  const description = copy?.description ?? found.description;
  let text = html.replace(OLD_ORIGIN, ORIGIN);
  for (const pattern of STRIPPED) text = text.replace(pattern, '');
  if (copy) {
    text = text.replace(/<title>[^<]*<\/title>/, () => `<title>${escapeAttr(title)}</title>`);
    text = text.replace(/<meta\s+name="description"\s+content="[^"]*"/, () => `<meta name="description" content="${escapeAttr(description)}"`);
  }
  let seenColor = false;
  text = text.replace(/[ \t]*<meta name="theme-color"[^>]*>\n?/g, (tag) => (seenColor ? '' : ((seenColor = true), tag)));
  const lines = indexed
    ? headBlock({ path, lang, title, description })
    : path === '404.html'
      ? [`<meta name="robots" content="noindex" />`]
      : [`<meta name="robots" content="noindex" />`, `<link rel="canonical" href="${urlOf(path)}" />`];
  if (indexed && path.endsWith('index.html'))
    for (const [engine, name] of Object.entries(VERIFICATION_NAMES))
      if (config.verification?.[engine]) lines.push(`<meta name="${name}" content="${escapeAttr(config.verification[engine])}" />`);
  if (indexed && !/<link\s+rel="manifest"/.test(text)) lines.unshift(`<link rel="manifest" href="/${lang === 'en' ? 'en/' : ''}manifest.webmanifest" />`);
  return text.replace(/([ \t]*)<\/head>/, (_, indent) => `${lines.map((line) => `${indent}  ${line}`).join('\n')}\n${indent}</head>`);
};

const GENERATED_FROM = [new URL('./templates-pages.js', import.meta.url), new URL('../site/js/notations/templates.js', import.meta.url)].map(fileURLToPath);

const fileDate = (file) => {
  const date = spawnSync('git', ['log', '-1', '--format=%cs', '--', file], { encoding: 'utf8' }).stdout.trim();
  return date || statSync(file).mtime.toISOString().slice(0, 10);
};

const gitDate = (root) => (path) => (existsSync(join(root, path)) ? fileDate(join(root, path)) : GENERATED_FROM.map(fileDate).sort().at(-1));

const CRAWLERS = ['*', 'OAI-SearchBot', 'GPTBot', 'Google-Extended', 'PerplexityBot', 'YandexBot', 'Bingbot'];

export const robotsTxt = () =>
  `${CRAWLERS.map((agent) => `User-agent: ${agent}`).join('\n')}\nAllow: /\nDisallow: /errors/\nDisallow: /api/\n\nSitemap: ${ORIGIN}/sitemap.xml\n`;

const entryOf = (path, lastmod) => {
  const ru = urlOf(langOf(path) === 'ru' ? path : pairOf(path));
  const en = urlOf(langOf(path) === 'en' ? path : pairOf(path));
  return [
    '  <url>',
    `    <loc>${urlOf(path)}</loc>`,
    `    <xhtml:link rel="alternate" hreflang="ru" href="${ru}" />`,
    `    <xhtml:link rel="alternate" hreflang="en" href="${en}" />`,
    `    <xhtml:link rel="alternate" hreflang="x-default" href="${en}" />`,
    `    <lastmod>${lastmod}</lastmod>`,
    '  </url>',
  ].join('\n');
};

const urlset = (entries) =>
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${entries.join('\n')}
</urlset>
`;

const sitemapPaths = (paths) => {
  const all = new Set(paths);
  return paths.filter((path) => isIndexed(path) && all.has(pairOf(path))).sort();
};

export const sitemapXml = (paths, lastmodOf) => urlset(sitemapPaths(paths).map((path) => entryOf(path, lastmodOf(path))));

export const sitemapFiles = (paths, lastmodOf, limit = SITEMAP_LIMIT) => {
  const listed = sitemapPaths(paths).map((path) => ({ path, lastmod: lastmodOf(path) }));
  if (listed.length <= limit) return { 'sitemap.xml': urlset(listed.map(({ path, lastmod }) => entryOf(path, lastmod))) };
  const files = {};
  const references = [];
  for (let start = 0; start < listed.length; start += limit) {
    const chunk = listed.slice(start, start + limit);
    const name = `sitemap-${references.length + 1}.xml`;
    files[name] = urlset(chunk.map(({ path, lastmod }) => entryOf(path, lastmod)));
    references.push(`  <sitemap>
    <loc>${ORIGIN}/${name}</loc>
    <lastmod>${chunk
      .map((item) => item.lastmod)
      .sort()
      .at(-1)}</lastmod>
  </sitemap>`);
  }
  files['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${references.join('\n')}
</sitemapindex>
`;
  return files;
};

export const stampSeo = ({ to, from = to, lastmodOf = gitDate(from), config = CONFIG, limit = SITEMAP_LIMIT }) => {
  const paths = listHtml(to).map((file) => relative(to, file).split(sep).join('/'));
  for (const path of paths) writeFileSync(join(to, path), stampPage(readFileSync(join(to, path), 'utf8'), path, config));
  for (const [name, text] of Object.entries(sitemapFiles(paths, lastmodOf, limit))) writeFileSync(join(to, name), text);
  writeFileSync(join(to, 'robots.txt'), robotsTxt());
  if (config.indexNowKey)
    writeFileSync(
      join(to, `${config.indexNowKey}.txt`),
      `${config.indexNowKey}
`,
    );
  for (const [name, text] of Object.entries(config.verificationFiles ?? {})) writeFileSync(join(to, basename(name)), text);
  return paths;
};
