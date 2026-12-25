// Layering shared by the two layered renderers (svg.js and flow-render.js). Every step is linear in nodes plus edges:
// large diagrams are redrawn while the user types.

const outgoingOf = (edges) => {
  const out = new Map();
  edges.forEach((edge) => {
    const list = out.get(edge.from);
    if (list) list.push(edge);
    else out.set(edge.from, [edge]);
  });
  return out;
};

// Edges that close a cycle do not take part in ranking: they are drawn round the diagram.
export const backEdgesOf = (nodes, edges) => {
  const outgoing = outgoingOf(edges);
  const state = new Map();
  const back = new Set();
  const visit = (id) => {
    state.set(id, 1);
    (outgoing.get(id) ?? []).forEach((edge) => {
      if (state.get(edge.to) === 1) back.add(edge);
      else if (!state.has(edge.to)) visit(edge.to);
    });
    state.set(id, 2);
  };
  nodes.forEach((node) => state.has(node.id) || visit(node.id));
  return back;
};

// The rank of a node is the length of the longest path to it (without the back edges), taken in topological order.
export const rankOf = (nodes, edges, back) => {
  const forward = edges.filter((edge) => !back.has(edge));
  const outgoing = outgoingOf(forward);
  const rank = new Map(nodes.map((node) => [node.id, 0]));
  const waiting = new Map(nodes.map((node) => [node.id, 0]));
  forward.forEach(({ to }) => waiting.set(to, waiting.get(to) + 1));
  const ready = [...waiting.keys()].filter((id) => waiting.get(id) === 0);
  for (let next = 0; next < ready.length; next++) {
    (outgoing.get(ready[next]) ?? []).forEach(({ from, to }) => {
      rank.set(to, Math.max(rank.get(to), rank.get(from) + 1));
      waiting.set(to, waiting.get(to) - 1);
      if (waiting.get(to) === 0) ready.push(to);
    });
  }
  return rank;
};

// The edges whose two ends are both among the nodes.
export const edgesAmong = (nodes, edges) => {
  const ids = new Set(nodes.map((node) => node.id));
  return edges.filter(({ from, to }) => ids.has(from) && ids.has(to));
};
