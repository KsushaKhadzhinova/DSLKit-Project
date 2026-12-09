export const diffLines = (before, after) => {
  const a = before === '' ? [] : before.split('\n');
  const b = after === '' ? [] : after.split('\n');
  const table = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i -= 1)
    for (let j = b.length - 1; j >= 0; j -= 1) table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
  const out = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ type: 'same', text: a[i] });
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      out.push({ type: 'del', text: a[i] });
      i += 1;
    } else {
      out.push({ type: 'add', text: b[j] });
      j += 1;
    }
  }
  a.slice(i).forEach((text) => out.push({ type: 'del', text }));
  b.slice(j).forEach((text) => out.push({ type: 'add', text }));
  return out;
};

export const diffText = (ops) => ops.map((op) => `${{ same: ' ', add: '+', del: '-' }[op.type]}${op.text}`).join('\n');

export const countChanges = (ops) => ({ add: ops.filter((op) => op.type === 'add').length, del: ops.filter((op) => op.type === 'del').length });

const numbered = (ops) => {
  let oldNo = 0;
  let newNo = 0;
  return ops.map((op) => {
    if (op.type !== 'add') oldNo += 1;
    if (op.type !== 'del') newNo += 1;
    return { ...op, oldNo: op.type === 'add' ? null : oldNo, newNo: op.type === 'del' ? null : newNo };
  });
};

// The part of two lines that differs: the common beginning and the common end are cut off.
export const innerChange = (before, after) => {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start += 1;
  let tail = 0;
  while (tail < before.length - start && tail < after.length - start && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail += 1;
  return { start, beforeEnd: before.length - tail, afterEnd: after.length - tail };
};

// Rows of the two-column view: a run of removed lines and the run of added lines after it stand side by side.
export const sideRows = (ops) => {
  const rows = [];
  const lines = numbered(ops);
  let at = 0;
  while (at < lines.length) {
    if (lines[at].type === 'same') {
      rows.push({ type: 'same', left: lines[at], right: lines[at] });
      at += 1;
      continue;
    }
    const removed = [];
    const added = [];
    while (at < lines.length && lines[at].type !== 'same') {
      (lines[at].type === 'del' ? removed : added).push(lines[at]);
      at += 1;
    }
    for (let k = 0; k < Math.max(removed.length, added.length); k += 1) {
      const left = removed[k] ?? null;
      const right = added[k] ?? null;
      rows.push({ type: left && right ? 'mod' : left ? 'del' : 'add', left, right, inner: left && right ? innerChange(left.text, right.text) : null });
    }
  }
  return rows;
};

export const inlineRows = (ops) =>
  numbered(ops).map((op) => ({ type: op.type, left: op.type === 'add' ? null : op, right: op.type === 'del' ? null : op, inner: null }));

// The indexes of the rows where a block of changes begins.
export const changeStarts = (rows) => rows.flatMap((row, index) => (row.type !== 'same' && (index === 0 || rows[index - 1].type === 'same') ? [index] : []));
