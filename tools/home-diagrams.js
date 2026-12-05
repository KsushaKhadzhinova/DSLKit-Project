// The diagrams of the home page: the DSL text shown in the first screen and the small schemes of the notation table,
// drawn by the same parser and renderer as the editor. `node tools/home-diagrams-cli.js` writes them to site/images/home.
import { parseDiagram, renderNotation, templateFor } from '../site/js/notations/index.js';

export const HERO_KEY = 'erd';
export const ROW_KEYS = ['idef0', 'dfd', 'erd', 'uml-class', 'bpmn', 'petri'];

const MINI = {
  idef0: (w) => `diagram idef0\nbox A0 "${w[0]}" {\n input: ${w[1]}\n control: ${w[2]}\n output: ${w[3]}\n}`,
  dfd: (w) => `diagram dfd\nentity C "${w[4]}"\nprocess 1 "${w[0]}"\nflow C -> 1 "${w[1]}"
flow 1 -> C "${w[3]}"`,
  erd: (w) => `diagram erd\nentity A {\n id: int pk\n}\nentity B {\n id: int pk\n}\nrelationship A 1:N B`,
  'uml-class': (w) => `diagram uml class\nclass ${w[4]}\nclass ${w[1]}\n${w[4]} "1" --> "0..*" ${w[1]}`,
  bpmn: (w) => `diagram bpmn\nstart s\ntask t "${w[0]}"\nend e\nflow s -> t\nflow t -> e`,
  petri: () => `diagram petri\nplace p1 tokens=1\ntransition t1\nplace p2\narc p1 -> t1\narc t1 -> p2`,
};
const WORDS = { ru: ['Принять', 'Заказ', 'Правила', 'Чек', 'Клиент'], en: ['Accept', 'Order', 'Rules', 'Receipt', 'Client'] };

export const heroSource = (lang) => templateFor(HERO_KEY, lang);
export const miniSource = (key, lang) => MINI[key](WORDS[lang]);

export const draw = (source) => {
  const model = parseDiagram(source);
  if (model.problems.some((item) => item.severity === 'error')) throw new Error(`the example has problems: ${JSON.stringify(model.problems)} ${source}`);
  return `${renderNotation(model)}\n`;
};

export const homeDiagrams = () =>
  Object.fromEntries(
    ['ru', 'en'].flatMap((lang) => [
      [`hero-${lang}.svg`, draw(heroSource(lang))],
      ...ROW_KEYS.map((key) => [`${key}-${lang}.svg`, draw(miniSource(key, lang))]),
    ]),
  );
