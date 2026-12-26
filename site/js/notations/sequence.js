import { ID, STR, escapeXml, problem, textWidth, uniqueNames, unquote } from './common.js';
import { INK, MUTED, SHAPES, svgDocument, text } from './svg.js';

const PARTICIPANT = new RegExp(`^(participant|actor)\\s+(${ID})(?:\\s+${STR})?\\s*$`);
const MESSAGE = new RegExp(`^(${ID})\\s*(-->|->>|->)\\s*(${ID})\\s*(?::\\s*(.*?))?\\s*$`);
const LIFE = new RegExp(`^(create|destroy|activate|deactivate)\\s+(${ID})\\s*$`);
const OPEN = /^(alt|opt|loop|par)(?:\s(.*))?$/;
const NEXT = /^(else|and)(?:\s(.*))?$/;
const KINDS = { '->': 'sync', '->>': 'async', '-->': 'return' };
// Every kind of fragment: the keyword that separates its operands (null: one operand) and whether the first operand needs a guard.
const FRAGMENTS = {
  alt: { next: 'else', guard: true },
  opt: { next: null, guard: true },
  loop: { next: null, guard: true },
  par: { next: 'and', guard: false },
};
const GAP = 0.6;
// A guard may be quoted: alt "payment accepted".
const guardOf = (value) => unquote((value ?? '').trim().replace(/^"(.*)"$/, '$1'));

// Messages keep the order of the lines: that order is the time axis of the diagram. Every message, fragment edge and destruction takes a row (a fractional one for the closing edge).
// A reply answers the earliest call in the opposite direction; a synchronous call with a reply makes an activation bar on the callee.
const matchReplies = (model) => {
  const calls = [];
  model.messages.forEach((item) => {
    if (item.kind === 'return') {
      const at = calls.findIndex((call) => call.from === item.to && call.to === item.from);
      if (at < 0) model.problems.push(problem(item.line, 'warning', 'seq-return', { from: item.from, to: item.to }));
      else {
        const call = calls.splice(at, 1)[0];
        if (call.kind === 'sync' && call.from !== call.to) model.activations.push({ id: call.to, from: call.row, to: item.row });
      }
    } else calls.push(item);
  });
};

const lifeEvent = (model, st, n, word, id) => {
  const part = (name) => model.participants.find((item) => item.id === name);
  const { created, gone, bars } = st;
  if (word === 'create') {
    if (created.has(id) || part(id).createLine) model.problems.push(problem(n, 'error', 'seq-create-twice', { id }));
    else {
      part(id).createLine = n;
      model.messages
        .filter((item) => item.from === id || item.to === id)
        .slice(0, 1)
        .forEach((item) => model.problems.push(problem(item.line, 'error', 'seq-before-create', { id })));
      if (st.pending) model.problems.push(problem(st.pending.line, 'error', 'seq-create-target', { id: st.pending.id }));
      st.pending = { id, line: n };
    }
  } else if (word === 'destroy') {
    if (gone.has(id)) model.problems.push(problem(n, 'error', 'seq-after-destroy', { id, line: gone.get(id) }));
    else {
      gone.set(id, n);
      part(id).destroyRow = st.row;
      st.row += 1;
    }
  } else if (word === 'activate') bars.set(id, [...(bars.get(id) ?? []), { from: st.row - 0.5, line: n }]);
  else if (bars.get(id)?.length) {
    const bar = bars.get(id).pop();
    model.activations.push({ id, from: bar.from, to: st.row - 0.5 });
  } else model.problems.push(problem(n, 'error', 'seq-activation', { id }));
};

export const parseSequence = (lines, header) => {
  const model = {
    notation: 'uml-sequence',
    kind: 'sequence',
    title: header.title,
    participants: [],
    messages: [],
    fragments: [],
    activations: [],
    problems: [],
  };
  const known = (id) => model.participants.some((item) => item.id === id);
  const part = (id) => model.participants.find((item) => item.id === id);
  const open = [];
  const st = { row: 0, pending: null, created: new Set(), gone: new Map(), bars: new Map() };
  const { created, gone, bars } = st;
  const unknown = (n, id) => model.problems.push(problem(n, 'error', 'unknown-ref', { id }));
  const message = (n, from, to, kind, text) => {
    [from, to].filter((id) => !known(id)).forEach((id) => unknown(n, id));
    if (!known(from) || !known(to)) return;
    [from, to].filter((id) => gone.has(id)).forEach((id) => model.problems.push(problem(n, 'error', 'seq-after-destroy', { id, line: gone.get(id) })));
    [from, to]
      .filter((id) => part(id).createLine && !created.has(id) && !(st.pending && st.pending.id === id && id === to))
      .forEach((id) => model.problems.push(problem(n, 'error', 'seq-before-create', { id })));
    const item = { from, to, kind, text, line: n, row: st.row };
    if (st.pending) {
      if (st.pending.id === to) {
        item.create = true;
        created.add(to);
        part(to).createRow = st.row;
      } else model.problems.push(problem(st.pending.line, 'error', 'seq-create-target', { id: st.pending.id }));
      st.pending = null;
    }
    model.messages.push(item);
    open.forEach((fragment) => (fragment.operands.at(-1).count += 1));
    st.row += 1;
  };
  const closeFragment = (fragment, endRow) => {
    fragment.endRow = endRow;
    fragment.depth = open.length;
    model.fragments.push(fragment);
    fragment.operands.forEach((operand) => {
      if (operand.count === 0) model.problems.push(problem(operand.line, 'warning', 'seq-fragment-empty', { kind: fragment.kind }));
    });
    if (fragment.kind === 'alt' && fragment.operands.length === 1) model.problems.push(problem(fragment.line, 'warning', 'seq-alt-operands', {}));
  };
  const life = (n, word, id) => (known(id) ? lifeEvent(model, st, n, word, id) : unknown(n, id));
  // The lines that open, divide and close a fragment; false for any other line.
  const edge = (n, line) => {
    let match;
    if ((match = OPEN.exec(line))) {
      const guard = guardOf(match[2]);
      if (FRAGMENTS[match[1]].guard && guard === '') model.problems.push(problem(n, 'warning', 'seq-guard-missing', { kind: match[1] }));
      open.push({ kind: match[1], line: n, row: st.row, operands: [{ guard, row: st.row, line: n, count: 0 }] });
      st.row += 1;
    } else if ((match = NEXT.exec(line))) {
      const fragment = open.at(-1);
      if (!fragment || FRAGMENTS[fragment.kind].next !== match[1])
        model.problems.push(problem(n, 'error', 'seq-operand-kind', { word: match[1], kind: fragment?.kind ?? '' }));
      else {
        fragment.operands.push({ guard: guardOf(match[2]), row: st.row, line: n, count: 0 });
        st.row += 1;
      }
    } else if (line === 'end') {
      if (open.length === 0) model.problems.push(problem(n, 'error', 'seq-fragment-stray', {}));
      else {
        closeFragment(open.pop(), st.row);
        st.row += GAP;
      }
    } else return false;
    return true;
  };
  lines.forEach(({ n, text: line }) => {
    let match;
    if ((match = PARTICIPANT.exec(line))) {
      const dup = part(match[2]);
      if (dup) model.problems.push(problem(n, 'error', 'duplicate', { id: match[2], first: dup.line }));
      else model.participants.push({ id: match[2], label: unquote(match[3] ?? match[2]), kind: match[1], line: n });
    } else if ((match = MESSAGE.exec(line))) message(n, match[1], match[3], KINDS[match[2]], match[4] ?? '');
    else if ((match = LIFE.exec(line))) life(n, match[1], match[2]);
    else if (!edge(n, line)) model.problems.push(problem(n, 'error', 'syntax', { text: line }));
  });
  if (st.pending) model.problems.push(problem(st.pending.line, 'error', 'seq-create-target', { id: st.pending.id }));
  while (open.length > 0) {
    const fragment = open.pop();
    model.problems.push(problem(fragment.line, 'error', 'seq-fragment-open', { kind: fragment.kind }));
    closeFragment(fragment, st.row);
  }
  bars.forEach((list, id) => list.forEach((bar) => model.problems.push(problem(bar.line, 'warning', 'seq-activation-open', { id }))));
  model.rows = st.row;
  matchReplies(model);
  model.participants
    .filter((item) => !model.messages.some((m) => m.from === item.id || m.to === item.id))
    .forEach((item) => model.problems.push(problem(item.line, 'warning', 'isolated', { id: item.id })));
  model.empty = model.participants.length === 0;
  return model;
};

const wordsOf = (model) =>
  uniqueNames(
    model.participants.map((item) => item.id),
    'p',
  );
const clean = (value) => String(value).replace(/"/g, "'");

// The statements of the diagram in time order: every statement has a row of its own.
const timeline = (model, dialect) => {
  const items = [];
  model.messages.forEach((message) => items.push({ at: message.row, kind: 'message', message }));
  model.participants.filter((item) => item.destroyRow !== undefined).forEach((item) => items.push({ at: item.destroyRow, kind: 'destroy', id: item.id }));
  model.fragments.forEach((fragment) => {
    fragment.operands.forEach((operand, index) => items.push({ at: operand.row, kind: index === 0 ? 'open' : 'next', fragment, operand }));
    items.push({ at: fragment.endRow, kind: 'end', fragment, dialect });
  });
  return items.sort((x, y) => x.at - y.at);
};

const toMermaid = (model) => {
  const arrows = { sync: '->>', async: '-)', return: '-->>' };
  const word = wordsOf(model);
  const guard = (value) => (value ? ` ${clean(value)}` : '');
  const lines = timeline(model).flatMap((item) => {
    if (item.kind === 'destroy') return [`  destroy ${word(item.id)}`];
    if (item.kind === 'open') return [`  ${item.fragment.kind}${guard(item.operand.guard)}`];
    if (item.kind === 'next') return [`  ${item.fragment.kind === 'par' ? 'and' : 'else'}${guard(item.operand.guard)}`];
    if (item.kind === 'end') return ['  end'];
    const { message } = item;
    const made = message.create ? [`  create participant ${word(message.to)} as ${clean(model.participants.find((p) => p.id === message.to).label)}`] : [];
    return [...made, `  ${word(message.from)}${arrows[message.kind]}${word(message.to)}: ${message.text || '-'}`];
  });
  const created = new Set(model.messages.filter((message) => message.create).map((message) => message.to));
  return [
    'sequenceDiagram',
    ...model.participants.filter((item) => !created.has(item.id)).map((item) => `  ${item.kind} ${word(item.id)} as ${clean(item.label)}`),
    ...lines,
  ].join('\n');
};

const toPlantUml = (model) => {
  const arrows = { sync: '->', async: '->>', return: '-->' };
  const word = wordsOf(model);
  const guard = (value) => (value ? ` ${clean(value)}` : '');
  const lines = timeline(model).flatMap((item) => {
    if (item.kind === 'destroy') return [`destroy ${word(item.id)}`];
    if (item.kind === 'open') return [`${item.fragment.kind}${guard(item.operand.guard)}`];
    if (item.kind === 'next') return [`else${guard(item.operand.guard)}`];
    if (item.kind === 'end') return ['end'];
    const { message } = item;
    return [...(message.create ? [`create ${word(message.to)}`] : []), `${word(message.from)} ${arrows[message.kind]} ${word(message.to)} : ${message.text}`];
  });
  return [
    '@startuml',
    ...(model.title ? [`title ${clean(model.title)}`] : []),
    ...model.participants.map((item) => `${item.kind} "${clean(item.label)}" as ${word(item.id)}`),
    ...lines,
    '@enduml',
  ].join('\n');
};

const COLUMN = 170;
const ROW = 44;
const TOP = 100;
const BAR = 10;
const tag = (x, y, value, size, weight) => `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${INK}">${escapeXml(value)}</text>`;
const STYLE = {
  sync: { dash: '', marker: 'arrow' },
  async: { dash: '', marker: 'open' },
  return: { dash: ' stroke-dasharray="6 4"', marker: 'open' },
};

// One column per lifeline: the head is as wide as its label needs (at least 120), neighbouring heads keep 20 px apart, the margins hold the first and the last head whole.
const columns = (model) => {
  const span = new Map(model.participants.map((item) => [item.id, Math.max(120, Math.ceil(textWidth(item.label, 12) * 1.08) + 20)]));
  let cursor = 0;
  const x = new Map(
    model.participants.map((item, index) => {
      const half = span.get(item.id) / 2;
      const previous = model.participants[index - 1];
      cursor = index === 0 ? Math.max(60, half + 20) : Math.max(cursor + COLUMN, cursor + span.get(previous.id) / 2 + half + 20);
      return [item.id, cursor];
    }),
  );
  const last = model.participants.at(-1);
  const width = model.participants.length === 0 ? 140 : Math.max(x.get(last.id) + 80, x.get(last.id) + span.get(last.id) / 2 + 20);
  return { span, x, width };
};

// A frame of a combined fragment: wide enough for every lifeline its messages touch, a little wider for every level of nesting.
const frame = (fragment, model, x, width, y) => {
  const inside = model.messages.filter((message) => message.row >= fragment.row0 && message.row < fragment.endRow);
  const xs = inside.flatMap((message) => [x.get(message.from), x.get(message.to)]);
  const pad = 26 + fragment.nest * 8;
  const left = xs.length ? Math.min(...xs) - pad : 10;
  const right = xs.length ? Math.max(...xs) + pad + (inside.some((m) => m.from === m.to) ? 60 : 0) : width - 10;
  const top = y(fragment.row0) - 20;
  const bottom = y(fragment.endRow) - 14;
  const tab = fragment.kind.length * 8 + 16;
  const dividers = fragment.operands
    .slice(1)
    .map(
      (operand) =>
        `<path d="M${left} ${y(operand.row) - 20}H${right}" stroke="${INK}" stroke-dasharray="6 4"/>${tag(left + 8, y(operand.row) - 7, operand.guard ? `[${operand.guard}]` : '', 11, 400)}`,
    )
    .join('');
  return (
    `<g class="notation__fragment" data-kind="${fragment.kind}"><rect x="${left}" y="${top}" width="${right - left}" height="${bottom - top}" fill="none" stroke="${INK}"/>` +
    `<path d="M${left} ${top}h${tab}v12l-6 6H${left}z" fill="#f1f5f9" stroke="${INK}"/>${tag(left + 6, top + 13, fragment.kind, 11, 700)}` +
    `${tag(left + tab + 8, top + 13, fragment.operands[0].guard ? `[${fragment.operands[0].guard}]` : '', 11, 400)}${dividers}</g>`
  );
};

const render = (model) => {
  const { span, x, width } = columns(model);
  const y = (row) => TOP + 30 + row * ROW;
  const height = TOP + 40 + model.rows * ROW;
  const heads = model.participants
    .map((item) => {
      const cx = x.get(item.id);
      const born = item.createRow === undefined ? null : y(item.createRow);
      const shift = born === null ? 0 : born - 15 - 46;
      const head =
        item.kind === 'actor'
          ? SHAPES.actor({ cx, y: 44 + shift, h: 52, lines: [item.label] })
          : `<rect x="${cx - span.get(item.id) / 2}" y="${46 + shift}" width="${span.get(item.id)}" height="30" fill="#ffffff" stroke="${INK}" stroke-width="1.5"/>${text(cx, 61 + shift, [item.label], 12, 700, '#0f172a')}`;
      const start = (item.kind === 'actor' ? 124 : 76) + shift;
      const end = item.destroyRow === undefined ? height - 20 : y(item.destroyRow);
      const cross = item.destroyRow === undefined ? '' : `<path d="M${cx - 9} ${end - 9}l18 18M${cx + 9} ${end - 9}l-18 18" stroke="${INK}" stroke-width="2"/>`;
      return `<g class="notation__node" data-id="${escapeXml(item.id)}">${head}<path d="M${cx} ${start}V${end}" stroke="${MUTED}" stroke-dasharray="5 5"/>${cross}</g>`;
    })
    .join('');
  // A bar that starts while another bar of the same lifeline is still open sits a little to the right of it.
  const bars = model.activations
    .map((bar, index) => {
      const nest = model.activations.filter((other, at) => at < index && other.id === bar.id && other.from <= bar.from && other.to >= bar.to).length;
      return `<rect class="notation__activation" x="${x.get(bar.id) - BAR / 2 + nest * 5}" y="${y(bar.from)}" width="${BAR}" height="${Math.max(8, y(bar.to) - y(bar.from))}" fill="#ffffff" stroke="${INK}" stroke-width="1.2"/>`;
    })
    .join('');
  // The frame of an outer fragment is wider than the frames inside it: "nest" counts the fragments that sit inside this one.
  const nested = model.fragments.map((fragment) => ({
    ...fragment,
    row0: fragment.operands[0].row,
    nest: model.fragments.filter((other) => other !== fragment && other.operands[0].row >= fragment.operands[0].row && other.endRow <= fragment.endRow).length,
  }));
  const frames = nested
    .sort((a, b) => b.nest - a.nest)
    .map((fragment) => frame(fragment, model, x, width, y))
    .join('');
  const messages = model.messages
    .map((message) => {
      const yy = y(message.row);
      const a = x.get(message.from);
      let b = x.get(message.to);
      const look = message.create ? { dash: ' stroke-dasharray="6 4"', marker: 'open' } : STYLE[message.kind];
      if (message.create) b += (b > a ? -1 : 1) * (span.get(message.to) / 2);
      const self = message.from === message.to;
      const path = self ? `M${a} ${yy - 8}H${a + 34}V${yy + 8}H${a + 2}` : `M${a} ${yy}H${b}`;
      const labelX = self ? a + 40 : (a + b) / 2;
      const label = message.create ? `«create»${message.text ? ` ${message.text}` : ''}` : message.text;
      return (
        `<path class="notation__edge" d="${path}" fill="none" stroke="${INK}" stroke-width="1.5"${look.dash} marker-end="url(#m-${look.marker})"/>` +
        `<text x="${labelX}" y="${yy - 10}" text-anchor="${self ? 'start' : 'middle'}" font-size="12" fill="${INK}">${escapeXml(label)}</text>`
      );
    })
    .join('');
  return svgDocument(width, height, model.title, frames + heads + bars + messages);
};

export const generators = { mermaid: toMermaid, plantuml: toPlantUml };
export { render };
