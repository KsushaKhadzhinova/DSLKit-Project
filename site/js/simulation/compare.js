import { calculate } from './metrics.js';

// The comparison "what if": the figures of SM2 for two versions of a model side by side, the difference in numbers and in percent. Pure functions, no page.
const round = (value) => Math.round(value * 1e6) / 1e6;
const percentRound = (value) => Math.round(value * 100) / 100;

// One row: the value before and after, the difference and the change in percent of the value before (null when it was 0 and a percent has no sense).
export const compareValue = (key, before, after) => {
  const delta = round(after - before);
  return { key, before, after, delta, percent: before === 0 ? null : percentRound((delta / before) * 100) };
};

const TOTALS = [
  ['cycleTime', (r) => r.cycleTime],
  ['waitTime', (r) => r.waitTime],
  ['cost', (r) => r.cost],
  ['steps', (r) => r.steps],
];

// The load of a resource is a share (0..1); a resource missing from one version counts as 0 there.
const compareResources = (a, b) => {
  const names = [...new Set([...a.resources, ...b.resources].map((item) => item.name))];
  return names.map((name) => {
    const left = a.resources.find((item) => item.name === name);
    const right = b.resources.find((item) => item.name === name);
    return { name, ...compareValue('load', left?.load ?? 0, right?.load ?? 0), inBase: Boolean(left), inVariant: Boolean(right) };
  });
};

// Compares two finished calculations (the results of `calculate`).
export const compareResults = (base, variant) => ({
  totals: TOTALS.map(([key, read]) => compareValue(key, read(base), read(variant))),
  resources: compareResources(base, variant),
  statuses: [base.status, variant.status],
  ignored: [base.ignored, variant.ignored],
});

// Compares two models: each one runs with the first-choice rule, then the figures are set side by side.
export const compareModels = (base, variant, limit) => compareResults(calculate(base, {}, limit), calculate(variant, {}, limit));
