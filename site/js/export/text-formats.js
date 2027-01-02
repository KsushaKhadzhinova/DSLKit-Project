import { NOTATIONS, parseDiagram } from '../notations/index.js';
import { isColor, normalizeColor } from '../utils/color.js';
import { erdToOrm } from '../utils/erd-orm.js';
import { encodeSource } from '../utils/embedded-source.js';

// The text formats the editor can export a diagram to. The converters are the generators that every notation already owns
// (the same ones that feed Kroki), put behind a gate: a diagram is exported only where the mapping loses nothing, never as a guess.
export const TEXT_FORMATS = {
  plantuml: { extension: 'puml', mime: 'text/plain;charset=utf-8' },
  mermaid: { extension: 'mmd', mime: 'text/plain;charset=utf-8' },
};

// Code of the data model of an ERD (Sequelize models, Prisma schema): only for the ER diagram, with notes in the language of the page.
export const ORM_FORMATS = {
  sequelize: { extension: 'js', mime: 'text/javascript;charset=utf-8' },
  prisma: { extension: 'prisma', mime: 'text/plain;charset=utf-8' },
};

// Notations with a faithful mapping to both languages: flowchart and activity style (GOST, UML activity, BPMN, IDEF3, DFD),
// sequence, class, entity-relationship (ERD, which has no categories) and state machines. IDEF1X is left out: its dependent entities and categories have no counterpart. Everything else is refused with a reason.
export const SUPPORTED_NOTATIONS = ['gost', 'uml-activity', 'bpmn', 'idef3', 'dfd', 'uml-sequence', 'uml-class', 'erd', 'uml-state'];

// What the importer of the editor reads back from the produced text (the round trip). Mermaid flowcharts, sequence and state diagrams
// come back; PlantUML sequence and state diagrams come back; class and ER diagrams and the node-link PlantUML of flowcharts are export only.
export const ROUND_TRIP = {
  mermaid: ['gost', 'uml-activity', 'bpmn', 'idef3', 'dfd', 'uml-sequence', 'uml-state'],
  plantuml: ['uml-sequence', 'uml-state'],
};

// Notations that other programs read as another kind of diagram from these files (Mermaid: a plain graph, PlantUML: a sequence diagram).
// DSLKit itself restores the notation from the line with its code that every file carries.
export const NOTATION_LOST = ['gost', 'uml-activity', 'bpmn', 'idef3', 'dfd'];

// The comment with the code of the diagram: Mermaid and PlantUML skip it, DSLKit reads the diagram back from it, so the round trip is exact.
const withSource = (text, format, source) => {
  if (format === 'mermaid') return `${text}\n%% dslkit-source: ${encodeSource(source)}`;
  const end = text.lastIndexOf('@enduml');
  return `${text.slice(0, end)}' dslkit-source: ${encodeSource(source)}\n${text.slice(end)}`;
};

// A refusal always carries a reason code; the page turns it into a sentence in its language.
const refuse = (reason, extra = {}) => ({ ok: false, reason, ...extra });

// The text of a diagram in a format, or a refusal: 'format', 'empty', 'errors', 'notation' (no faithful mapping).
export const exportText = (source, format, lang = 'ru') => {
  const orm = Object.hasOwn(ORM_FORMATS, format);
  if (!orm && !Object.hasOwn(TEXT_FORMATS, format)) return refuse('format');
  const model = parseDiagram(source);
  if (model.empty || !model.notation) return refuse('empty');
  if (orm) {
    if (model.notation !== 'erd') return refuse('notation', { notation: model.notation });
    if (model.problems.some((item) => item.severity === 'error')) return refuse('errors', { notation: model.notation });
    const { code } = erdToOrm(source, format, lang);
    return { ok: true, colorIgnored: false, notationLost: false, text: `${code}\n`, notation: 'erd', ...ORM_FORMATS[format] };
  }
  if (!SUPPORTED_NOTATIONS.includes(model.notation)) return refuse('notation', { notation: model.notation });
  if (model.problems.some((item) => item.severity === 'error')) return refuse('errors', { notation: model.notation });
  const text = NOTATIONS[model.notation].generators[format](model);
  const colored = model.nodes?.filter((node) => isColor(node.attrs?.color)) ?? [];
  const colorIgnored = colored.some((node) => !text.includes(normalizeColor(node.attrs.color)));
  return {
    ok: true,
    colorIgnored,
    notationLost: NOTATION_LOST.includes(model.notation),
    text: `${withSource(text, format, source)}\n`,
    notation: model.notation,
    extension: TEXT_FORMATS[format].extension,
    mime: TEXT_FORMATS[format].mime,
  };
};
