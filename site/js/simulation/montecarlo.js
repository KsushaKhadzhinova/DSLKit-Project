import { startSimulation, stepSimulation, enabledNodes, canSimulate, MAX_STEPS } from './engine.js';
import { calculateTrace } from './metrics.js';

// Monte Carlo over the token model: many runs with random task times and random choice at exclusive gateways. Pure functions, no page.
// The generator is seeded (mulberry32), so one seed always gives the same numbers. The number of runs is capped, so the page never freezes.
// Time of a task: `duration` (mean, mode or constant), `dist` (uniform, triangular, normal, exp) and the bounds `min`, `max`, `sd`.
// A branch after an exclusive gateway is taken with the chance proportional to the attribute `weight` of the target element (default 1).
export const MAX_RUNS = 1000;
export const DEFAULT_RUNS = 200;
export const DEFAULT_SEED = 1;
export const VIEW_RUNS = 100;
export const QUANTILES = [0.05, 0.5, 0.95];
const NUMBER = /^\d+(\.\d+)?$/;

export const createRandom = (seed) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const num = (value) => (typeof value === 'string' && NUMBER.test(value) ? Number(value) : undefined);
const round = (value) => Math.round(value * 1e6) / 1e6;

// The limits a caller may give are clamped: a whole number of runs from 1 to MAX_RUNS, a whole non-negative seed.
export const clampRuns = (runs) => (Number.isFinite(runs) ? Math.min(MAX_RUNS, Math.max(1, Math.floor(runs))) : DEFAULT_RUNS);
export const clampSeed = (seed) => (Number.isFinite(seed) && seed >= 0 ? Math.floor(seed) % 4294967296 : DEFAULT_SEED);

const normal = (random) => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());

const parts = (attrs) => ({ mode: num(attrs.duration) ?? 0, low: num(attrs.min) ?? 0, high: num(attrs.max), sd: num(attrs.sd) });
const READY = {
  uniform: ({ low, high }) => high !== undefined && high >= low,
  triangular: ({ mode, low, high }) => high !== undefined && low <= mode && mode <= high,
  normal: ({ sd }) => sd !== undefined,
  exp: ({ mode }) => mode > 0,
};

// One sample of the time of an element; a description that cannot be used gives the plain `duration` (or 0) and is reported by `problemsOf`.
export const sample = (attrs, random) => {
  const p = parts(attrs);
  if (!READY[attrs.dist]?.(p)) return p.mode;
  if (attrs.dist === 'uniform') return p.low + random() * (p.high - p.low);
  if (attrs.dist === 'normal') return Math.max(0, p.mode + p.sd * normal(random));
  if (attrs.dist === 'exp') return -p.mode * Math.log(1 - random());
  const u = random();
  const cut = p.high === p.low ? 0 : (p.mode - p.low) / (p.high - p.low);
  return u < cut ? p.low + Math.sqrt(u * (p.high - p.low) * (p.mode - p.low)) : p.high - Math.sqrt((1 - u) * (p.high - p.low) * (p.high - p.mode));
};

// The elements whose `dist` is unknown or lacks its parameters: they keep the plain `duration` and are listed in the note.
export const problemsOf = (model) =>
  model.nodes.filter((node) => node.attrs.dist !== undefined && !READY[node.attrs.dist]?.(parts(node.attrs))).map((node) => node.id);

const pickTarget = (model, id, random) => {
  const outs = model.edges.filter((edge) => edge.from === id && (edge.kind === undefined || edge.kind === 'flow'));
  const weights = outs.map((edge) => num(model.nodes.find((node) => node.id === edge.to)?.attrs.weight) ?? 1);
  const total = weights.reduce((sum, value) => sum + value, 0);
  let left = random() * total;
  const index = weights.findIndex((value) => (left -= value) < 0);
  return outs[index < 0 ? outs.length - 1 : index]?.to;
};

// One run: random times, random exclusive choices, then the clock of the calculation.
export const runOnce = (model, random, limit = MAX_STEPS) => {
  const timed = { ...model, nodes: model.nodes.map((node) => ({ ...node, attrs: { ...node.attrs, duration: String(sample(node.attrs, random)) } })) };
  let state = startSimulation(model, limit);
  while (state.status === 'ready') {
    const id = enabledNodes(model, state)[0];
    const choices = model.nodes.find((node) => node.id === id)?.kind === 'exclusive' ? { [id]: pickTarget(model, id, random) } : {};
    state = stepSimulation(model, state, choices);
  }
  return calculateTrace(timed, state);
};

// The quantile of a sorted list by linear interpolation.
export const quantile = (sorted, q) => {
  const position = (sorted.length - 1) * q;
  const low = Math.floor(position);
  const high = Math.ceil(position);
  return round(sorted[low] + (sorted[high] - sorted[low]) * (position - low));
};

const summary = (values) => {
  const sorted = values.slice().sort((a, b) => a - b);
  return {
    mean: round(values.reduce((sum, value) => sum + value, 0) / values.length),
    min: sorted[0],
    max: sorted[sorted.length - 1],
    quantiles: QUANTILES.map((q) => ({ q, value: quantile(sorted, q) })),
  };
};

// The simulation: `runs` passes with the seed; the result is shares of the outcomes (in percent) and the quantiles of cycle time, waiting and cost.
export const monteCarlo = (model, { runs = DEFAULT_RUNS, seed = DEFAULT_SEED } = {}) => {
  const count = clampRuns(runs);
  const used = clampSeed(seed);
  if (!canSimulate(model)) return null;
  const random = createRandom(used);
  const results = Array.from({ length: count }, () => runOnce(model, random));
  const share = (status) => round((results.filter((item) => item.status === status).length * 100) / count);
  return {
    runs: count,
    seed: used,
    outcomes: { done: share('done'), deadlock: share('deadlock'), limit: share('limit') },
    cycleTime: summary(results.map((item) => item.cycleTime)),
    waitTime: summary(results.map((item) => item.waitTime)),
    cost: summary(results.map((item) => item.cost)),
    problems: problemsOf(model),
  };
};

// Is there anything random in the model: a distribution, or an exclusive gateway with a choice. A model without it gives the same pass every time.
export const isRandom = (model) =>
  model.nodes.some((node) => node.attrs.dist !== undefined || (node.kind === 'exclusive' && model.edges.filter((edge) => edge.from === node.id).length > 1));
