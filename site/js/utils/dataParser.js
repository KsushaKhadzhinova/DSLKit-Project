const PORTS = ['input', 'control', 'output', 'mechanism'];
// The label may hold escaped characters (\" \\ \n), the way the canvas writes a label with a quote or a backslash.
const BOX_PATTERN = /^box\s+(\S+)\s+"((?:[^"\\]|\\.)*)"((?:\s+pos=[^\s{]+|\s*\{)*)\s*$/;
const PORT_PATTERN = /^(input|control|output|mechanism)\s*:\s*(.+)$/;
const ARROW_PATTERN = /^arrow\s+(\S+?)(?:\.(\w+))?\s*->\s*(\S+?)(?:\.(\w+))?$/;
// The title runs to the last quote of the line, so quotes inside it do not break the header.
const DIAGRAM_PATTERN = /^diagram\s+(\S+)(?:\s+"(.*)")?$/;

// Reads the DSL shown in the editor. Lines it does not understand are reported instead of stopping the run.
export const parseDsl = (source) => {
  const model = { type: 'diagram', title: '', boxes: [], arrows: [], skipped: [], boxLines: [], arrowLines: [] };
  let box = null;
  String(source)
    .split(/\r?\n/)
    .forEach((raw, index) => {
      const line = raw.trim();
      if (line === '') return;
      let match;
      if ((match = DIAGRAM_PATTERN.exec(line))) {
        model.type = match[1];
        model.title = match[2] ?? '';
      } else if ((match = BOX_PATTERN.exec(line))) {
        const pos = /pos=(\S+)/.exec(match[3])?.[1];
        box = {
          id: match[1],
          name: match[2].replace(/\\(.)/g, (_, char) => (char === 'n' ? '\n' : char)),
          ports: Object.fromEntries(PORTS.map((port) => [port, []])),
          ...(pos === undefined ? {} : { pos }),
        };
        model.boxes.push(box);
        model.boxLines.push(index + 1);
      } else if ((match = PORT_PATTERN.exec(line)) && box) {
        box.ports[match[1]].push(match[2].trim());
      } else if ((match = ARROW_PATTERN.exec(line))) {
        model.arrows.push({ from: match[1], fromPort: match[2] ?? '', to: match[3], toPort: match[4] ?? '' });
        model.arrowLines.push(index + 1);
      } else if (line !== '}') {
        model.skipped.push(index + 1);
      }
    });
  return model;
};

const quote = (text) => `"${String(text).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, '\\n')}"`;

const portLabel = (port, side) => (port ? `${side}: ${port}` : '');

// Turns the parsed model into Graphviz DOT, the format the Kroki endpoint accepts.
export const toDot = (model) => {
  const lines = [
    'digraph diagram {',
    '  rankdir=LR;',
    '  node [shape=box, style=rounded, fontname="Helvetica"];',
    '  edge [fontname="Helvetica", fontsize=10];',
  ];
  if (model.title) lines.push(`  label=${quote(model.title)};`, '  labelloc=t;');
  model.boxes.forEach((box) => {
    const details = PORTS.filter((port) => box.ports[port].length > 0).map((port) => `${port}: ${box.ports[port].join(', ')}`);
    lines.push(`  ${quote(box.id)} [label=${quote([`${box.id} ${box.name}`, ...details].join('\n'))}];`);
  });
  model.arrows.forEach((arrow) => {
    const label = [portLabel(arrow.fromPort, 'from'), portLabel(arrow.toPort, 'to')].filter(Boolean).join(' ');
    lines.push(`  ${quote(arrow.from)} -> ${quote(arrow.to)}${label ? ` [label=${quote(label)}]` : ''};`);
  });
  lines.push('}');
  return lines.join('\n');
};

const detailLines = (box) => PORTS.filter((port) => box.ports[port].length > 0).map((port) => `${port}: ${box.ports[port].join(', ')}`);

const edgeLabel = (arrow) => [portLabel(arrow.fromPort, 'from'), portLabel(arrow.toPort, 'to')].filter(Boolean).join(' ');

// Arrows that point at boxes missing from the model are left out of formats that need every node declared.
const knownArrows = (model) => model.arrows.filter(({ from, to }) => model.boxes.some((box) => box.id === from) && model.boxes.some((box) => box.id === to));

// Mermaid flowchart text for the Kroki mermaid endpoint. Node names are numbered because Mermaid ids cannot hold arbitrary characters.
export const toMermaid = (model) => {
  const name = (id) => `n${model.boxes.findIndex((box) => box.id === id)}`;
  const text = (value) => String(value).replace(/"/g, '#quot;');
  const lines = ['flowchart LR'];
  model.boxes.forEach((box, index) => lines.push(`  n${index}["${[text(`${box.id} ${box.name}`), ...detailLines(box).map(text)].join('<br/>')}"]`));
  knownArrows(model).forEach((arrow) => {
    const label = edgeLabel(arrow);
    lines.push(`  ${name(arrow.from)} -->${label ? `|"${text(label)}"|` : ''} ${name(arrow.to)}`);
  });
  return lines.join('\n');
};

// PlantUML text for the Kroki plantuml endpoint.
export const toPlantUml = (model) => {
  const name = (id) => `n${model.boxes.findIndex((box) => box.id === id)}`;
  const text = (value) => String(value).replace(/"/g, "'").replace(/\r?\n/g, ' ');
  const lines = ['@startuml', 'left to right direction'];
  if (model.title) lines.push(`title ${text(model.title)}`);
  model.boxes.forEach((box, index) => lines.push(`rectangle "${[text(`${box.id} ${box.name}`), ...detailLines(box).map(text)].join('\\n')}" as n${index}`));
  knownArrows(model).forEach((arrow) => {
    const label = edgeLabel(arrow);
    lines.push(`${name(arrow.from)} --> ${name(arrow.to)}${label ? ` : ${text(label)}` : ''}`);
  });
  lines.push('@enduml');
  return lines.join('\n');
};

// A stable key for the cache: two independent 32-bit hashes make an accidental collision very unlikely.
export const sourceKey = (source) => {
  let first = 5381;
  let second = 2166136261;
  for (const char of String(source)) {
    const code = char.codePointAt(0);
    first = ((first * 33) ^ code) >>> 0;
    second = Math.imul(second ^ code, 16777619) >>> 0;
  }
  return `dot-${first.toString(16)}${second.toString(16)}`;
};

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const ALLOWED_TAGS = new Set(
  (
    'svg g defs title desc metadata path rect circle ellipse line polyline polygon text tspan textPath a marker symbol clipPath mask pattern ' +
    'linearGradient radialGradient stop filter feGaussianBlur feOffset feColorMatrix feBlend feFlood feMerge feMergeNode feComposite feDropShadow ' +
    'feComponentTransfer feFuncR feFuncG feFuncB feFuncA feMorphology feTurbulence feDisplacementMap'
  )
    .split(' ')
    .map((tag) => tag.toLowerCase()),
);
const ALLOWED_ATTRIBUTES =
  /^(?:id|class|style|transform|d|x|y|x1|x2|y1|y2|cx|cy|r|rx|ry|fx|fy|dx|dy|width|height|points|viewbox|preserveaspectratio|version|xmlns(?::xlink)?|xml:space|xlink:(?:href|title)|href|role|tabindex|target|rel|rotate|offset|orient|refx|refy|visibility|display|overflow|opacity|color|textlength|lengthadjust|startoffset|method|spacing|side|clip-rule|fill-rule|mix-blend-mode|vector-effect|paint-order|shape-rendering|text-rendering|image-rendering|color-interpolation(?:-filters)?|fill(?:-opacity)?|stroke(?:-[a-z]+)?|font(?:-[a-z]+)?|text-[a-z]+|letter-spacing|word-spacing|writing-mode|direction|unicode-bidi|dominant-baseline|alignment-baseline|baseline-shift|marker(?:-start|-mid|-end|width|height|units)?|clip-path|clippathunits|mask|mask(?:units|contentunits)|filter|filterunits|primitiveunits|flood-(?:color|opacity)|lighting-color|stop-(?:color|opacity)|gradient(?:units|transform)|spreadmethod|pattern(?:units|contentunits|transform)|stddeviation|in2?|result|mode|operator|type|values|tablevalues|slope|intercept|amplitude|exponent|k[1-4]|radius|basefrequency|numoctaves|seed|scale|xchannelselector|ychannelselector|aria-[a-z]+|data-[a-z0-9_.-]+)$/i;
const URL_ATTRIBUTES = /^(?:fill|stroke|filter|mask|clip-path|marker-start|marker-mid|marker-end|style)$/i;
const SAFE_LINK = /^(?:#|https?:\/\/)/i;

// The SVG comes from another server, so scripts, animations, external loads, event handlers and unsafe links are removed before it enters the page.
export const sanitizeSvg = (svgText, parser) => {
  const doc = parser.parseFromString(svgText, 'image/svg+xml');
  const svg = doc.documentElement;
  if (!svg || svg.localName !== 'svg' || doc.querySelector('parsererror')) return null;
  // Only the elements of the allowlist stay: a tag nobody listed (scripts, embeds, animation, other namespaces) is removed with its children.
  [...svg.querySelectorAll('*')]
    .filter((node) => node.namespaceURI !== SVG_NAMESPACE || !ALLOWED_TAGS.has(node.localName.toLowerCase()))
    .forEach((node) => node.remove());
  [svg, ...svg.querySelectorAll('*')].forEach((node) => {
    [...node.attributes].forEach(({ name, value }) => {
      // Control characters inside a scheme are ignored by browsers, so they are removed before the link is judged.
      const link = value.replace(new RegExp('[\u0000-\u0020\u007f-\u009f]', 'g'), '');
      const isLink = /(?:^|:)href$/i.test(name);
      const unsafeLink = isLink && !(node.localName === 'a' ? SAFE_LINK : /^#/).test(link);
      // A reference with url() may only point inside the drawing, otherwise the browser would fetch a remote resource.
      const remoteUrl = URL_ATTRIBUTES.test(name) && /url\((?!['"]?#)/i.test(link);
      // CSS escapes hide a function name from a text check, so a style that contains a backslash is dropped as well.
      const unsafeStyle = name === 'style' && (/url\(|expression\(|javascript:|@import/i.test(value) || value.includes(String.fromCharCode(92)));
      if (!ALLOWED_ATTRIBUTES.test(name) || unsafeLink || remoteUrl || unsafeStyle) node.removeAttribute(name);
    });
  });
  return svg;
};
