// A uniform grid over boxes: a query gives every box that may touch the asked one (callers still test exactly), so the cost of a query
// depends on its neighbours and not on the size of the whole diagram.
const CELL = 240;

// Counts the boxes that queries returned: a benchmark can assert that the work grows with the diagram, not with its square.
export const gridStats = { returned: 0 };

export const gridOf = () => {
  const cells = new Map();
  const span = (lo, hi) => [Math.floor(lo / CELL), Math.floor(hi / CELL)];
  const each = (x0, y0, x1, y1, visit) => {
    const [i0, i1] = span(x0, x1);
    const [j0, j1] = span(y0, y1);
    for (let i = i0; i <= i1; i += 1) for (let j = j0; j <= j1; j += 1) visit(i * 65536 + j);
  };
  return {
    add: (entry, x0, y0, x1, y1) =>
      each(x0, y0, x1, y1, (key) => {
        const list = cells.get(key);
        if (list) list.push(entry);
        else cells.set(key, [entry]);
      }),
    near: (x0, y0, x1, y1) => {
      const found = new Set();
      each(x0, y0, x1, y1, (key) => (cells.get(key) ?? []).forEach((entry) => found.add(entry)));
      gridStats.returned += found.size;
      return found;
    },
  };
};
