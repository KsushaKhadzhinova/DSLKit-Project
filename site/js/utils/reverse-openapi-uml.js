import { pick } from './lang.js';
import { MAX_COLUMNS, MAX_TABLES, isObject, readOpenapi, refName, safe } from './reverse-erd.js';

// Reverse engineering of OpenAPI into UML: a class diagram from components.schemas (fields, $ref, allOf) and a sequence diagram of one path
// (client, server, responses). Same result as reverse-erd.js: { ok, code, warnings } or { ok: false, reason, warnings }.
const WORDS = {
  'no-schemas': { ru: 'В документе нет схем components.schemas.', en: 'The document has no components.schemas.' },
  'no-path': { ru: 'Путь {path} не найден в paths.', en: 'The path {path} is not found in paths.' },
  'no-operation': { ru: 'У пути {path} нет операции {method}.', en: 'The path {path} has no {method} operation.' },
  'cut-classes': { ru: 'Схем больше {max}, лишние пропущены.', en: 'There are more than {max} schemas, the rest are skipped.' },
  'cut-fields': { ru: 'В {name} больше {max} полей, лишние пропущены.', en: '{name} has more than {max} fields, the rest are skipped.' },
};
const warn = (warnings, code, lang, params) => warnings.push(pick(WORDS[code], lang, params));

const METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'];
const quote = (text) => String(text).replaceAll('"', "'").replaceAll('\n', ' ');
const line = (text) => String(text).replaceAll('\n', ' ').trim();

// The type of a schema as text: $ref is the class name, an array is `T[]`, a format or a type otherwise.
const typeOf = (schema) => {
  if (!isObject(schema)) return 'string';
  if (typeof schema.$ref === 'string') return safe(refName(schema.$ref));
  if (schema.type === 'array') return `${typeOf(schema.items)}[]`;
  if (Array.isArray(schema.enum)) return 'enum';
  return typeof schema.format === 'string' ? schema.format : typeof schema.type === 'string' ? schema.type : 'object';
};

// The $ref target of a property or of the items of an array property, or ''.
const targetOf = (schema) => {
  if (!isObject(schema)) return '';
  if (typeof schema.$ref === 'string') return safe(refName(schema.$ref));
  return schema.type === 'array' && isObject(schema.items) && typeof schema.items.$ref === 'string' ? safe(refName(schema.items.$ref)) : '';
};

// The parts of a schema: its own properties plus those of inline allOf members; the parents are the $ref members of allOf.
const partsOf = (schema) => {
  const members = Array.isArray(schema.allOf) ? schema.allOf.filter(isObject) : [];
  const parents = members.filter((member) => typeof member.$ref === 'string').map((member) => safe(refName(member.$ref)));
  const own = [schema, ...members].filter((item) => isObject(item.properties));
  const required = own.flatMap((item) => (Array.isArray(item.required) ? item.required : []));
  const fields = own.flatMap((item) => Object.entries(item.properties).map(([key, value]) => ({ key, value })));
  return { parents, fields, required };
};

// Schemas to the code of a class diagram: a class with fields, `--|>` for allOf, `-->` for a property with $ref, an enum as <<enum>>.
export const openapiToClass = (input, lang = 'ru', title = 'OpenAPI') => {
  const warnings = [];
  const read = readOpenapi(input, lang, warnings);
  if (read.failure) return read.failure;
  const schemas = read.doc.components?.schemas ?? read.doc.definitions;
  if (!isObject(schemas) || Object.keys(schemas).length === 0) {
    warn(warnings, 'no-schemas', lang, {});
    return { ok: false, reason: 'empty', warnings };
  }
  const names = Object.keys(schemas);
  if (names.length > MAX_TABLES) warn(warnings, 'cut-classes', lang, { max: MAX_TABLES });
  const known = new Set(names.map(safe));
  const out = [`diagram uml class "${quote(title)}"`];
  const links = [];
  names.slice(0, MAX_TABLES).forEach((name) => {
    const schema = isObject(schemas[name]) ? schemas[name] : {};
    const id = safe(name);
    const { parents, fields, required } = partsOf(schema);
    const isEnum = Array.isArray(schema.enum);
    out.push(`class ${id}${isEnum ? ' <<enum>>' : ''} {`);
    if (isEnum) schema.enum.slice(0, MAX_COLUMNS).forEach((value) => out.push(`  + ${safe(value)}`));
    if (fields.length > MAX_COLUMNS) warn(warnings, 'cut-fields', lang, { name, max: MAX_COLUMNS });
    fields.slice(0, MAX_COLUMNS).forEach(({ key, value }) => {
      out.push(`  + ${safe(key)}: ${typeOf(value)}${required.includes(key) ? '' : '?'}`);
      const target = targetOf(value);
      if (target !== '' && known.has(target))
        links.push(`${id} ${isObject(value) && value.type === 'array' ? '"1" --> "0..*"' : '"1" --> "0..1"'} ${target} : ${safe(key)}`);
    });
    out.push('}');
    parents.filter((parent) => known.has(parent)).forEach((parent) => links.push(`${id} --|> ${parent}`));
  });
  return { ok: true, code: [...out, ...links].join('\n'), warnings };
};

// One operation as sequence lines: a call of the client, the answers of the server in alt branches.
const callOf = (path, method, operation) => {
  const params = Array.isArray(operation.parameters) ? operation.parameters.filter((item) => isObject(item) && typeof item.name === 'string') : [];
  const body = operation.requestBody?.content
    ? Object.values(operation.requestBody.content).find((item) => isObject(item) && isObject(item.schema))
    : undefined;
  const bits = [...params.map((item) => item.name), ...(body ? [typeOf(body.schema)] : [])];
  return `Client -> Server : ${method.toUpperCase()} ${path}${bits.length > 0 ? ` (${bits.join(', ')})` : ''}`;
};

const answerOf = (status, response) => {
  const content =
    isObject(response) && isObject(response.content) ? Object.values(response.content).find((item) => isObject(item) && isObject(item.schema)) : undefined;
  const text = isObject(response) && typeof response.description === 'string' ? response.description : '';
  return `${status}${content ? ` ${typeOf(content.schema)}` : ''}${text === '' ? '' : ` ${text}`}`;
};

const operationLines = (path, method, operation) => {
  const lines = [callOf(path, method, operation)];
  const responses = isObject(operation.responses) ? Object.entries(operation.responses) : [];
  responses.forEach(([status, response], n) => {
    const answer = line(answerOf(status, response));
    if (responses.length === 1) lines.push(`Server --> Client : ${answer}`);
    else {
      lines.push(n === 0 ? `alt "${quote(status)}"` : `else "${quote(status)}"`);
      lines.push(`  ${n === 0 ? 'Server --> Client' : 'Server ->> Client'} : ${answer}`);
    }
  });
  if (responses.length > 1) lines.push('end');
  return lines;
};

// A path (and a method; without it every operation of the path in turn) to the code of a sequence diagram.
export const openapiToSequence = (input, path, method = '', lang = 'ru', title = 'OpenAPI') => {
  const warnings = [];
  const read = readOpenapi(input, lang, warnings);
  if (read.failure) return read.failure;
  const item = isObject(read.doc.paths) ? read.doc.paths[path] : undefined;
  if (!isObject(item)) {
    warn(warnings, 'no-path', lang, { path });
    return { ok: false, reason: 'no-path', warnings };
  }
  const wanted = method === '' ? METHODS : [String(method).toLowerCase()];
  const operations = wanted.filter((name) => isObject(item[name]));
  if (operations.length === 0) {
    warn(warnings, 'no-operation', lang, { path, method: method === '' ? '*' : method });
    return { ok: false, reason: 'no-operation', warnings };
  }
  const lines = [`diagram uml sequence "${quote(title)}"`, 'actor Client', 'participant Server'];
  operations.forEach((name) => lines.push(...operationLines(path, name, item[name])));
  return { ok: true, code: lines.join('\n'), warnings };
};
