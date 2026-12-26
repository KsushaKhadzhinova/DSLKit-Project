// Titles and descriptions of the pages that are built from the shared frame (tools/pages/shell.js).
// The inner HTML of <main> lives in tools/pages/content/<name>.<lang>.html.
export const PAGES = [
  {
    name: 'compare.html',
    content: 'compare',
    ru: {
      title: 'DSLKit, PlantUML, Mermaid и draw.io: сравнение редакторов диаграмм',
      description:
        'Честное сравнение DSLKit (DSL Kit App), PlantUML, Mermaid и draw.io: текст или мышь, какие нотации, проверка правил, цена и ограничения каждого.',
    },
    en: {
      title: 'DSLKit vs PlantUML vs Mermaid vs draw.io: diagram editors compared',
      description:
        'An honest comparison of DSLKit (DSL Kit App), PlantUML, Mermaid and draw.io: text or mouse, notations, rule checks, price and the limits of each.',
    },
  },
  {
    name: 'privacy.html',
    content: 'privacy',
    ru: {
      title: 'Политика конфиденциальности – DSLKit',
      description: 'Какие данные DSLKit собирает при записи в бету, зачем они нужны, как долго хранятся и как получить доступ к своим данным.',
    },
    en: {
      title: 'Privacy policy – DSLKit',
      description: 'What data DSLKit collects when you join the beta, why it is needed, how long it is stored, and how to access your data.',
    },
  },
];
