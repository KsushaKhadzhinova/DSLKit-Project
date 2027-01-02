import { languageIndex } from './lang.js';
import { kindName } from './palette.js';
import { stripXmlControl } from './xml-chars.js';

const WORDS = {
  type: ['Тип', 'Type'],
  out: ['исходящие связи', 'outgoing'],
  into: ['входящие связи', 'incoming'],
  links: ['Связи', 'Connections'],
  none: ['нет связей', 'no connections'],
  inside: ['Внутри', 'Inside'],
  summary: ['Диаграмма', 'Diagram'],
  count: ['Элементов: {n}, связей: {m}.', 'Elements: {n}, connections: {m}.'],
  to: ['к', 'to'],
  from: ['от', 'from'],
};
const word = (key, lang) => WORDS[key][languageIndex(lang)];

// The links of a model as { from, to, label } whatever the notation calls them: edges of a graph, arrows of IDEF0.
const linksOf = (model) => [...(model.edges ?? []), ...(model.arrows ?? [])].map((link) => ({ from: link.from, to: link.to, label: link.label ?? '' }));
const itemsOf = (model) => [...(model.nodes ?? []), ...(model.boxes ?? [])];

// For every block of a drawing a sentence in a fixed order: the type, then the outgoing, then the incoming connections, each with the name of the other block.
// A screen reader reads it after the name of the block, so the structure of the diagram can be followed without the picture.
export const describeNodes = (model, lang = 'en') => {
  const items = itemsOf(model);
  const names = new Map(
    items.map((item) => [
      item.id,
      String(item.label ?? item.name ?? item.id)
        .replace(/\s+/g, ' ')
        .trim() || item.id,
    ]),
  );
  const links = linksOf(model);
  const side = (list, key, other) => {
    const parts = list.map((link) => `${word(key, lang)} ${names.get(link[other]) ?? link[other]}${link.label ? ` (${link.label})` : ''}`);
    return parts.length === 0 ? '' : `${word(key === 'to' ? 'out' : 'into', lang)}: ${parts.join(', ')}`;
  };
  return new Map(
    items.map((item) => {
      const kind = typeof item.kind === 'string' && item.kind !== '' ? `${word('type', lang)}: ${kindName(item.kind, lang)}. ` : '';
      const shown = [
        side(
          links.filter((link) => link.from === item.id),
          'to',
          'to',
        ),
        side(
          links.filter((link) => link.to === item.id),
          'from',
          'from',
        ),
      ].filter(Boolean);
      return [item.id, `${kind}${word('links', lang)}: ${shown.length === 0 ? word('none', lang) : shown.join('; ')}.`];
    }),
  );
};

// Gives every block of the drawing (an SVG element) a hidden description that is joined to the block with aria-describedby.
export const describeDrawing = (drawing, model, lang) => {
  const texts = describeNodes(model, lang);
  const svgNs = 'http://www.w3.org/2000/svg';
  drawing.querySelectorAll('.notation__node[data-id], .local-engine__box[data-id]').forEach((node, index) => {
    const text = texts.get(node.dataset.id);
    if (text === undefined || node.querySelector(':scope > desc')) return;
    const desc = drawing.ownerDocument.createElementNS(svgNs, 'desc');
    desc.id = `node-desc-${index}`;
    desc.textContent = stripXmlControl(text);
    node.append(desc);
    node.setAttribute('aria-describedby', desc.id);
  });
};

// The whole structure as lines of plain text: what the diagram is, how many elements and connections it has, then every element in the order of the code with its place inside a pool, lane or group.
export const describeStructure = (model, lang = 'en') => {
  const items = itemsOf(model);
  const texts = describeNodes(model, lang);
  const names = new Map(items.map((item) => [item.id, String(item.label ?? item.name ?? item.id).trim() || item.id]));
  const head = `${word('summary', lang)}${model.title ? `: ${model.title}` : ''}. ${word('count', lang).replace('{n}', items.length).replace('{m}', linksOf(model).length)}`;
  const lines = items.map((item, index) => {
    const home = item.attrs?.lane ?? item.attrs?.pool ?? item.attrs?.parent ?? item.attrs?.group;
    const place = home === undefined ? '' : ` ${word('inside', lang)}: ${names.get(home) ?? home}.`;
    return `${index + 1}. ${names.get(item.id)}.${place} ${texts.get(item.id)}`;
  });
  return [head, ...lines];
};
