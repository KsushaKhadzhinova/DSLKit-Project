import { problem } from './common.js';

// Data objects, boundary events and sub-processes of BPMN.
// `dataobject` is linked to an activity by `association`, `boundary` sits on an activity named in `on=` and starts its own handler flow.
export const ACTIVITIES = ['task', 'subprocess'];
export const BOUNDARY_TYPES = ['timer', 'error', 'message', 'signal', 'escalation', 'cancel', 'compensation', 'conditional'];

const isAssociation = (edge) => edge.kind === 'association';
const isSequence = (edge) => edge.kind === 'flow';

// The model the flow checks see: no data objects, no associations, no messages; a boundary event hangs on its host.
export const flowModel = (model) => {
  const dropped = new Set(model.nodes.filter((node) => node.kind === 'dataobject').map((node) => node.id));
  const kinds = new Map(model.nodes.map((node) => [node.id, node.kind]));
  const attached = model.nodes
    .filter((node) => node.kind === 'boundary' && ACTIVITIES.includes(kinds.get(node.attrs.on)))
    .map((node) => ({ from: node.attrs.on, to: node.id, label: '', kind: 'flow', attrs: {}, line: node.line }));
  return {
    ...model,
    nodes: model.nodes.filter((node) => !dropped.has(node.id)),
    edges: [...model.edges.filter((edge) => isSequence(edge) && !dropped.has(edge.from) && !dropped.has(edge.to)), ...attached],
  };
};

export const extraProblems = (model) => {
  const out = [];
  const kinds = new Map(model.nodes.map((node) => [node.id, node.kind]));
  const linked = new Set();
  model.edges.filter(isAssociation).forEach((edge) => {
    linked.add(edge.from);
    linked.add(edge.to);
    const ends = [kinds.get(edge.from), kinds.get(edge.to)];
    const data = ends.filter((kind) => kind === 'dataobject').length;
    const activity = ends.filter((kind) => ACTIVITIES.includes(kind)).length;
    if (data !== 1 || activity !== 1) out.push(problem(edge.line, 'error', 'bpmn-association-ends', { from: edge.from, to: edge.to }));
  });
  model.edges
    .filter((edge) => isSequence(edge) && (kinds.get(edge.from) === 'dataobject' || kinds.get(edge.to) === 'dataobject'))
    .forEach((edge) => out.push(problem(edge.line, 'error', 'bpmn-data-flow', { from: edge.from, to: edge.to })));
  model.nodes.forEach((node) => {
    if (node.kind === 'dataobject' && !linked.has(node.id)) out.push(problem(node.line, 'warning', 'bpmn-data-unlinked', { id: node.id }));
    if (node.kind !== 'boundary') return;
    if (!ACTIVITIES.includes(kinds.get(node.attrs.on))) out.push(problem(node.line, 'error', 'bpmn-boundary-host', { id: node.id }));
    if (node.attrs.type !== undefined && !BOUNDARY_TYPES.includes(node.attrs.type))
      out.push(problem(node.line, 'warning', 'bpmn-boundary-type', { id: node.id, value: node.attrs.type }));
    model.edges
      .filter((edge) => isSequence(edge) && edge.to === node.id)
      .forEach((edge) => out.push(problem(edge.line, 'error', 'bpmn-boundary-incoming', { id: node.id })));
  });
  return out;
};
