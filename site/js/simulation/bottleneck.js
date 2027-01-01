// The search for the bottleneck over the result of the calculation (metrics.js): which resource or element holds the pass back, and why.
// Pure function, no page. The order of the search: the most loaded resource, then the element with the longest waiting, then the longest element.
const percent = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
const best = (list, key) => list.reduce((top, item) => (top === null || item[key] > top[key] ? item : top), null);

export const findBottleneck = (result) => {
  const cycle = result.cycleTime;
  const resource = best(result.resources, 'load');
  if (resource !== null && resource.load > 0) {
    return {
      kind: 'resource',
      name: resource.name,
      load: Math.round(resource.load * 100),
      busy: resource.busy,
      capacity: resource.capacity,
      share: percent(resource.busy, cycle),
      cycle,
    };
  }
  const waiting = best(result.elements, 'wait');
  if (waiting !== null && waiting.wait > 0) {
    return { kind: 'wait', name: waiting.label, wait: waiting.wait, share: percent(waiting.wait, cycle), cycle };
  }
  const longest = best(result.elements, 'duration');
  if (longest !== null && longest.duration > 0) {
    return { kind: 'element', name: longest.label, duration: longest.duration, share: percent(longest.duration, cycle), cycle };
  }
  return null;
};
