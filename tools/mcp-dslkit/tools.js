import { NOTATION_KEYS, templateFor } from '../../site/js/notations/index.js';
import { describeRule, ruleOf } from '../../site/js/notations/rules.js';
import { applyStrictness, STRICTNESS } from '../../site/js/notations/rules.js';
import { exportText, SUPPORTED_NOTATIONS, TEXT_FORMATS } from '../../site/js/export/text-formats.js';
import { modelParts } from '../../site/js/utils/model-metrics.js';
import { editorLink } from '../bookmarklet.js';
import { MAX_LINES, MAX_SOURCE, compute, listNotations } from '../render-api.js';

// The tools of the DSLKit MCP server. Every handler works on the text it is given: no file, no network, no DOM.
export { MAX_LINES, MAX_SOURCE };

const LANG = { type: 'string', enum: ['en', 'ru'], description: 'Language of messages and templates. Default: en.' };
const SOURCE = {
  type: 'string',
  maxLength: MAX_SOURCE,
  description: `DSLKit source text. The first line is the header, for example: diagram uml sequence "Title". At most ${MAX_SOURCE} characters and ${MAX_LINES} lines.`,
};
const NOTATION = { type: 'string', enum: NOTATION_KEYS, description: 'Notation key, as list_notations returns it.' };

const EXPORT_FORMATS = ['svg', ...Object.keys(TEXT_FORMATS)];

export const TOOL_LIST = [
  {
    name: 'list_notations',
    description: 'Lists the notations DSLKit can draw: key, name, header line, node and edge keywords, text formats they export to.',
    inputSchema: { type: 'object', properties: { lang: LANG }, additionalProperties: false },
  },
  {
    name: 'get_template',
    description: 'Returns a working example diagram of a notation. Start from it when writing a new diagram.',
    inputSchema: { type: 'object', properties: { notation: NOTATION, lang: LANG }, required: ['notation'], additionalProperties: false },
  },
  {
    name: 'parse',
    description: 'Reads a diagram source and reports the notation, its title, how many nodes and links it has and every problem. Does not draw.',
    inputSchema: { type: 'object', properties: { source: SOURCE, lang: LANG }, required: ['source'], additionalProperties: false },
  },
  {
    name: 'validate',
    description:
      'Checks a diagram against the rules of its notation (strict by default). Returns valid true or false and every problem with line, severity, code and message. Use explain_rule for the standard behind a code.',
    inputSchema: {
      type: 'object',
      properties: {
        source: SOURCE,
        lang: LANG,
        strictness: { type: 'string', enum: STRICTNESS, description: 'strict (default), relaxed (errors shown as warnings) or advice (all hints).' },
      },
      required: ['source'],
      additionalProperties: false,
    },
  },
  {
    name: 'render',
    description: 'Draws a diagram and returns it as SVG text. A diagram with errors is still drawn when its notation is known; the problems come with it.',
    inputSchema: { type: 'object', properties: { source: SOURCE, lang: LANG }, required: ['source'], additionalProperties: false },
  },
  {
    name: 'explain_rule',
    description: 'Explains a rule by its code (the code field of a problem): what it requires, the standard clause it comes from and how to fix it.',
    inputSchema: {
      type: 'object',
      properties: { code: { type: 'string', maxLength: 100, description: 'Rule code, for example the code of a problem from validate.' }, lang: LANG },
      required: ['code'],
      additionalProperties: false,
    },
  },
  {
    name: 'convert',
    description: `Converts a diagram to ${Object.keys(TEXT_FORMATS).join(' or ')} text. Only where the mapping loses nothing: ${SUPPORTED_NOTATIONS.join(', ')}. Anything else is refused with a reason.`,
    inputSchema: {
      type: 'object',
      properties: { source: SOURCE, format: { type: 'string', enum: Object.keys(TEXT_FORMATS) } },
      required: ['source', 'format'],
      additionalProperties: false,
    },
  },
  {
    name: 'export',
    description:
      'Exports a diagram as a file text: svg (the drawing), mermaid or plantuml (only where the mapping loses nothing). Returns the text and a suggested file name.',
    inputSchema: {
      type: 'object',
      properties: { source: SOURCE, format: { type: 'string', enum: EXPORT_FORMATS }, lang: LANG },
      required: ['source', 'format'],
      additionalProperties: false,
    },
  },
  {
    name: 'editor_link',
    description:
      'Returns a link that opens the diagram in the DSLKit editor (the code is after the #, it never goes to a server). Fails when the code is too long for a link.',
    inputSchema: { type: 'object', properties: { source: SOURCE, lang: LANG }, required: ['source'], additionalProperties: false },
  },
];

const langOf = (args) => (args.lang === 'ru' ? 'ru' : 'en');
const ok = (value) => ({ content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }] });
const fail = (message) => ({ isError: true, content: [{ type: 'text', text: message }] });

// The same limits as the HTTP render API: a huge text would stop the server, so it is refused before any parsing. Type and length come from the schema check.
const checkSource = (args) => {
  if (args.source.split('\n').length > MAX_LINES) return `source has more than ${MAX_LINES} lines`;
  return null;
};

const guarded = (handler) => async (args) => {
  const refusal = checkSource(args);
  if (refusal) return fail(refusal);
  try {
    return await handler(args);
  } catch {
    return fail('The diagram took too long or could not be processed');
  }
};

export const HANDLERS = {
  list_notations: async (args) => ok(listNotations(langOf(args))),
  get_template: async (args) => {
    return ok(templateFor(args.notation, langOf(args)));
  },
  parse: guarded(async (args) => {
    const result = await compute('parse', { source: args.source, lang: langOf(args) });
    const model = result.model;
    return ok({
      notation: result.notation,
      title: model.title,
      nodes: modelParts(model).nodes.length,
      links: modelParts(model).links.length,
      valid: result.valid,
      problems: result.problems,
    });
  }),
  validate: guarded(async (args) => {
    const result = await compute('validate', { source: args.source, lang: langOf(args) });
    const problems = STRICTNESS.includes(args.strictness) ? applyStrictness(result.problems, args.strictness) : result.problems;
    return ok({ notation: result.notation, valid: !problems.some((item) => item.severity === 'error'), problems });
  }),
  render: guarded(async (args) => {
    const result = await compute('render', { source: args.source, lang: langOf(args) });
    if (result.svg === null) return fail(`The diagram has no known notation: ${result.problems.map((item) => item.message).join('; ')}`);
    return { content: [{ type: 'text', text: result.svg }], structuredContent: { notation: result.notation, valid: result.valid, problems: result.problems } };
  }),
  explain_rule: async (args) => {
    const lang = langOf(args);
    const rule = ruleOf(args.code);
    if (!rule) return fail('Unknown rule code. Codes come from the problems of validate; syntax errors have no registered rule.');
    return ok({ ...describeRule(rule.id, lang), notations: rule.notations, message: rule.message[lang] });
  },
  convert: guarded(async (args) => {
    const result = exportText(args.source, args.format);
    if (!result.ok) return fail(`Not converted: ${result.reason}${result.notation ? ` (${result.notation})` : ''}`);
    return { content: [{ type: 'text', text: result.text }], structuredContent: { notation: result.notation, colorIgnored: result.colorIgnored } };
  }),
  export: guarded(async (args) => {
    const lang = langOf(args);
    if (args.format !== 'svg') {
      const result = exportText(args.source, args.format);
      if (!result.ok) return fail(`Not exported: ${result.reason}${result.notation ? ` (${result.notation})` : ''}`);
      return {
        content: [{ type: 'text', text: result.text }],
        structuredContent: {
          notation: result.notation,
          format: args.format,
          fileName: `diagram.${TEXT_FORMATS[args.format].extension}`,
          colorIgnored: result.colorIgnored,
        },
      };
    }
    const result = await compute('render', { source: args.source, lang });
    if (result.svg === null) return fail(`The diagram has no known notation: ${result.problems.map((item) => item.message).join('; ')}`);
    return {
      content: [{ type: 'text', text: result.svg }],
      structuredContent: { notation: result.notation, format: 'svg', fileName: 'diagram.svg', valid: result.valid },
    };
  }),
  editor_link: guarded(async (args) => {
    const link = editorLink(args.source, { lang: langOf(args) });
    return link === null ? fail('The code is too long for a link; paste it into the editor by hand') : ok(link);
  }),
};

// Checks the arguments against the inputSchema of the tool: required, additionalProperties, type, enum, maxLength. Returns the list of faults.
export const schemaFaults = (schema, args) => {
  const faults = (schema.required ?? []).filter((key) => args[key] === undefined).map((key) => `${key} is required`);
  for (const [key, value] of Object.entries(args)) {
    const rule = schema.properties[key];
    if (!rule) faults.push(`${key} is not a known parameter (allowed: ${Object.keys(schema.properties).join(', ')})`);
    else if (typeof value !== rule.type) faults.push(`${key} must be a ${rule.type}`);
    else if (rule.enum && !rule.enum.includes(value)) faults.push(`${key} must be one of: ${rule.enum.join(', ')}`);
    else if (rule.maxLength !== undefined && value.length > rule.maxLength) faults.push(`${key} is longer than ${rule.maxLength} characters`);
  }
  return faults;
};

export const callTool = async (name, args) => {
  if (!Object.hasOwn(HANDLERS, name)) return fail(`Unknown tool: ${name}`);
  const given = args !== null && typeof args === 'object' && !Array.isArray(args) ? args : {};
  const faults = schemaFaults(TOOL_LIST.find((tool) => tool.name === name).inputSchema, given);
  return faults.length > 0 ? fail(`Invalid arguments: ${faults.join('; ')}`) : HANDLERS[name](given);
};
