// Decision support: the weighted sum, the analytic hierarchy process (AHP) with the consistency ratio, TOPSIS, and the sensitivity of the winner to the weights.
// A problem is { criteria: [{ name, weight, direction: 'max' | 'min' }], alternatives: [{ name, scores: [number per criterion] }] }.
import { formatNumber, pick } from '../utils/lang.js';

export const METHODS = ['wsm', 'ahp', 'topsis'];
// The random index of Saaty for matrices of order 1..10.
const RANDOM_INDEX = [0, 0, 0.58, 0.9, 1.12, 1.24, 1.32, 1.41, 1.45, 1.49];
export const CR_LIMIT = 0.1;
// The scale of Saaty: 1 equal, 3 moderate, 5 strong, 7 very strong, 9 extreme; the even numbers lie between, the inverse means "less important".
export const SAATY_SCALE = [1 / 9, 1 / 8, 1 / 7, 1 / 6, 1 / 5, 1 / 4, 1 / 3, 1 / 2, 1, 2, 3, 4, 5, 6, 7, 8, 9];

const EXPLAIN = {
  best: {
    ru: 'Лучшая альтернатива — «{first}» ({score}), впереди «{second}» на {margin} п.п.',
    en: 'The best alternative is "{first}" ({score}), ahead of "{second}" by {margin} points.',
  },
  leads: { ru: 'Лидирует по критериям: {names}.', en: 'It leads in: {names}.' },
  tie: {
    ru: 'Ничья: «{names}» набрали поровну ({score}). Одного победителя нет.',
    en: 'A tie: "{names}" scored the same ({score}). There is no single winner.',
  },
};
const WHY = {
  wsm: {
    ru: 'Каждый критерий приведён к шкале от 0 до 100 %, умножен на свой вес, и результаты сложены.',
    en: 'Every criterion is scaled from 0 to 100 %, multiplied by its weight, and the results are added up.',
  },
  ahp: {
    ru: 'Критерии сравнены попарно, из сравнений получены веса; альтернативы оценены по доле в сумме значений.',
    en: 'The criteria were compared in pairs and the weights come from those comparisons; the alternatives are scored by their share of the total.',
  },
  topsis: {
    ru: 'Выигрывает альтернатива, которая ближе всего к идеальной (лучшее по всем критериям) и дальше всего от худшей.',
    en: 'The winner is the alternative closest to the ideal one (best in every criterion) and farthest from the worst one.',
  },
  main: { ru: 'Больше всего решил критерий «{name}» (вес {weight}).', en: 'The criterion "{name}" mattered most (weight {weight}).' },
};

// A share (0 to 1) as a percentage with the decimal mark of the language.
export const percent = (share, lang) => `${formatNumber(share * 100, lang, { maximumFractionDigits: 1 })} %`;
const round = (value, digits = 4) => Math.round(value * 10 ** digits) / 10 ** digits;
const sum = (list) => list.reduce((total, value) => total + value, 0);
const column = (problem, index) => problem.alternatives.map((alternative) => alternative.scores[index]);

export const normalizeWeights = (weights) => {
  const total = sum(weights);
  return total > 0 ? weights.map((weight) => weight / total) : weights.map(() => 1 / weights.length);
};

// Checks the shape of a problem; the answer is a list of problem codes, empty when the problem can be solved.
export const problemErrors = (problem) => {
  const errors = [];
  if (!Array.isArray(problem?.criteria) || problem.criteria.length < 1) errors.push('criteria');
  if (!Array.isArray(problem?.alternatives) || problem.alternatives.length < 2) errors.push('alternatives');
  if (errors.length > 0) return errors;
  if (problem.criteria.some((criterion) => !(criterion.weight >= 0) || !['max', 'min'].includes(criterion.direction))) errors.push('criterion');
  if (
    problem.alternatives.some(
      (alternative) => alternative.scores.length !== problem.criteria.length || alternative.scores.some((score) => !Number.isFinite(score)),
    )
  )
    errors.push('scores');
  if (!problem.criteria.some((criterion) => criterion.weight > 0)) errors.push('weights');
  return errors;
};

// The weighted sum on scores scaled to 0..1 (the best value of a criterion gets 1, the worst 0).
export const weightedSum = (problem, weights = problem.criteria.map((criterion) => criterion.weight)) => {
  const w = normalizeWeights(weights);
  const scaled = problem.criteria.map((criterion, index) => {
    // Halved first, so that the range of values near 1e308 (hi - lo) does not overflow to Infinity.
    const values = column(problem, index).map((value) => value / 2);
    const hi = Math.max(...values);
    const lo = Math.min(...values);
    return values.map((value) => (hi === lo ? 1 : criterion.direction === 'max' ? (value - lo) / (hi - lo) : (hi - value) / (hi - lo)));
  });
  return problem.alternatives.map((_, row) => round(sum(w.map((weight, index) => weight * scaled[index][row]))));
};

// TOPSIS: the closeness of every alternative to the ideal one (1) and its distance from the worst one (0).
export const topsis = (problem, weights = problem.criteria.map((criterion) => criterion.weight)) => {
  const w = normalizeWeights(weights);
  const weighted = problem.criteria.map((_, index) => {
    const values = column(problem, index);
    // Scaled by the largest value first, so that squares of values near 1e200 do not overflow.
    const top = Math.max(...values.map(Math.abs)) || 1;
    const length = Math.sqrt(sum(values.map((value) => (value / top) ** 2))) || 1;
    return values.map((value) => (value / top / length) * w[index]);
  });
  const best = weighted.map((values, index) => (problem.criteria[index].direction === 'max' ? Math.max(...values) : Math.min(...values)));
  const worst = weighted.map((values, index) => (problem.criteria[index].direction === 'max' ? Math.min(...values) : Math.max(...values)));
  return problem.alternatives.map((_, row) => {
    const near = Math.sqrt(sum(weighted.map((values, index) => (values[row] - best[index]) ** 2)));
    const far = Math.sqrt(sum(weighted.map((values, index) => (values[row] - worst[index]) ** 2)));
    return round(near + far === 0 ? 1 : far / (near + far));
  });
};

// The priorities of a matrix of pairwise comparisons by the power method (the principal eigenvector), with the consistency of the judgements.
export const ahpPriorities = (matrix) => {
  const n = matrix.length;
  let vector = new Array(n).fill(1 / n);
  for (let step = 0; step < 200; step += 1) {
    const product = matrix.map((row) => sum(row.map((value, index) => value * vector[index])));
    const total = sum(product);
    const next = product.map((value) => value / total);
    const moved = Math.max(...next.map((value, index) => Math.abs(value - vector[index])));
    vector = next;
    if (moved < 1e-12) break;
  }
  const lambda = sum(matrix.map((row, index) => sum(row.map((value, k) => value * vector[k])) / vector[index])) / n;
  const ci = n > 2 ? (lambda - n) / (n - 1) : 0;
  const ri = RANDOM_INDEX[Math.min(n, RANDOM_INDEX.length) - 1];
  const cr = n > 2 ? Math.max(0, ci) / ri : 0;
  return { priorities: vector.map((value) => round(value)), lambda: round(lambda), ci: round(Math.max(0, ci)), cr: round(cr), consistent: cr <= CR_LIMIT };
};

// A matrix of comparisons that is perfectly consistent, built from weights: a(i,j) = w(i) / w(j). Used to start a table with a sensible guess.
export const matrixFromWeights = (weights) => weights.map((a) => weights.map((b) => round(a / b, 3)));

// Makes a matrix reciprocal from its upper triangle: the diagonal is 1, a(j,i) = 1 / a(i,j).
export const reciprocal = (matrix) => matrix.map((row, i) => row.map((value, j) => (i === j ? 1 : i < j ? value : 1 / matrix[j][i])));

// The local shares of the alternatives for one criterion: the share of the sum (for "less is better", the share of the inverse values).
// The inverse of 0 is infinite and a negative number has no share, so such a column is scaled between its worst (0) and best (1) value instead.
// The answer tells whether the fallback was used.
export const localShares = (values, direction) => {
  const total = (list) => sum(list);
  const plain = direction === 'max' ? values.every((value) => value >= 0) : values.every((value) => value > 0);
  if (plain) {
    const raw = values.map((value) => (direction === 'max' ? value : 1 / value));
    // Scaled by the largest part first, so that the sum of values near 1e308 does not overflow.
    const top = Math.max(...raw);
    if (top > 0 && Number.isFinite(top)) {
      const parts = raw.map((value) => value / top);
      const all = total(parts);
      return { shares: parts.map((value) => value / all), fallback: false };
    }
    if (Number.isFinite(top)) return { shares: values.map(() => 1 / values.length), fallback: false };
  }
  // Halved first, so that the range of values near 1e308 does not overflow.
  const half = values.map((value) => value / 2);
  const hi = Math.max(...half);
  const lo = Math.min(...half);
  const parts = half.map((value) => (hi === lo ? 1 : direction === 'max' ? (value - lo) / (hi - lo) : (hi - value) / (hi - lo)));
  const all = total(parts);
  return { shares: parts.map((value) => value / all), fallback: true };
};

// The priorities of the criteria from a matrix of comparisons. A criterion with the weight 0 is switched off: it takes no part in the
// comparisons and gets the priority 0; the matrix is cut to the criteria that stay.
export const criteriaPriorities = (problem, matrix) => {
  const active = problem.criteria.map((criterion, index) => (criterion.weight > 0 ? index : -1)).filter((index) => index >= 0);
  const cut = active.map((i) => active.map((j) => matrix[i][j]));
  const found = ahpPriorities(cut);
  const priorities = problem.criteria.map(() => 0);
  active.forEach((index, at) => {
    priorities[index] = found.priorities[at];
  });
  return { ...found, priorities };
};

// AHP over the problem: the weights of the criteria come from the matrix of comparisons; the alternatives are compared by their scores as ratios.
// Notes: "off" lists the criteria switched off by the weight 0, "scaled" lists those where a score of 0 (or below) made the ratios impossible.
export const ahp = (problem, matrix, weights) => {
  const criteria = weights ? { priorities: weights, lambda: 0, ci: 0, cr: 0, consistent: true } : criteriaPriorities(problem, matrix);
  const scaled = [];
  const local = problem.criteria.map((criterion, index) => {
    const { shares, fallback } = localShares(column(problem, index), criterion.direction);
    if (fallback && criteria.priorities[index] > 0) scaled.push(criterion.name);
    return shares;
  });
  const scores = problem.alternatives.map((_, row) => round(sum(criteria.priorities.map((weight, index) => weight * local[index][row]))));
  return {
    scores,
    weights: criteria.priorities,
    lambda: criteria.lambda,
    ci: criteria.ci,
    cr: criteria.cr,
    consistent: criteria.consistent,
    warning: !criteria.consistent,
    notes: { off: problem.criteria.filter((criterion) => !(criterion.weight > 0)).map((criterion) => criterion.name), scaled },
  };
};

// The ranking of alternatives by score, the best first; equal scores keep the order of the table.
export const rank = (problem, scores) =>
  problem.alternatives
    .map((alternative, index) => ({ index, name: alternative.name, score: scores[index] }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((item, place, all) => ({ ...item, place: place + 1, tied: all.some((other) => other !== item && other.score === item.score) }));

// Solves a problem by a method. The matrix is needed by AHP only; without it the criteria are compared by their weights.
export const solve = (problem, method = 'wsm', matrix = matrixFromWeights(normalizeWeights(problem.criteria.map((criterion) => criterion.weight || 1e-6)))) => {
  const errors = problemErrors(problem);
  if (errors.length > 0) return { ok: false, errors };
  const weights = normalizeWeights(problem.criteria.map((criterion) => criterion.weight));
  if (method === 'ahp') {
    const result = ahp(problem, matrix);
    return { ok: true, method, ...result, ranking: rank(problem, result.scores) };
  }
  const scores = method === 'topsis' ? topsis(problem) : weightedSum(problem);
  return { ok: true, method, scores, weights: weights.map((weight) => round(weight)), ranking: rank(problem, scores) };
};

// How the winner changes when the weight of one criterion goes from 0 to 1 and the other weights keep their proportions.
export const sensitivity = (problem, method = 'wsm', steps = 10, matrix = null) => {
  const base =
    method === 'ahp' && matrix ? criteriaPriorities(problem, matrix).priorities : normalizeWeights(problem.criteria.map((criterion) => criterion.weight));
  const score = (weights) =>
    method === 'topsis' ? topsis(problem, weights) : method === 'ahp' ? ahp(problem, null, weights).scores : weightedSum(problem, weights);
  // A tie at the top is a tie: all the leaders are named.
  const winner = (weights) => {
    const ranking = rank(problem, score(weights));
    return ranking
      .filter((item) => item.score === ranking[0].score)
      .map((item) => item.name)
      .join(' = ');
  };
  return problem.criteria.map((criterion, index) => {
    const others = sum(base) - base[index];
    const points = Array.from({ length: steps + 1 }, (_, step) => {
      const share = step / steps;
      const weights = base.map((value, k) => (k === index ? share : others > 0 ? (value / others) * (1 - share) : (1 - share) / (base.length - 1)));
      return { weight: round(share, 2), winner: winner(weights) };
    });
    const changes = points.filter((point, at) => at > 0 && point.winner !== points[at - 1].winner).map((point) => point.weight);
    return { criterion: criterion.name, points, changes, stable: changes.length === 0 };
  });
};

// A short explanation of the result: the winner, the margin and the criteria that gave the winner the most.
export const explainResult = (problem, result, lang = 'ru') => {
  const [first, second] = result.ranking;
  if (first.score === second.score) {
    const names = result.ranking
      .filter((item) => item.score === first.score)
      .map((item) => item.name)
      .join(', ');
    return pick(EXPLAIN.tie, lang, { names, score: percent(first.score, lang) });
  }
  const leads = (criterion, index) => {
    const values = column(problem, index);
    return problem.alternatives[first.index].scores[index] === (criterion.direction === 'max' ? Math.max(...values) : Math.min(...values));
  };
  const strong = problem.criteria
    .map((criterion, index) => ({ name: criterion.name, share: leads(criterion, index) ? result.weights[index] : 0 }))
    .filter((item) => item.share > 0)
    .sort((a, b) => b.share - a.share)
    .slice(0, 2)
    .map((item) => item.name);
  const margin = round((first.score - second.score) * 100, 1);
  const names = strong.join(', ');
  const params = {
    first: first.name,
    second: second.name,
    score: percent(first.score, lang),
    margin: formatNumber(margin, lang, { maximumFractionDigits: 1 }),
    names,
  };
  return `${pick(EXPLAIN.best, lang, params)}${names ? ` ${pick(EXPLAIN.leads, lang, params)}` : ''}`;
};

// "Why this result" in plain words: how the method works and which criterion decided the most for the winner.
export const whyResult = (problem, result, lang = 'ru') => {
  const first = result.ranking[0];
  const best = problem.criteria
    .map((criterion, index) => ({ criterion, weight: result.weights[index], index }))
    .filter(({ criterion, index }) => {
      const values = column(problem, index);
      return problem.alternatives[first.index].scores[index] === (criterion.direction === 'max' ? Math.max(...values) : Math.min(...values));
    })
    .sort((a, b) => b.weight - a.weight)[0];
  const main = best && !first.tied ? ` ${pick(WHY.main, lang, { name: best.criterion.name, weight: percent(best.weight, lang) })}` : '';
  return `${pick(WHY[result.method], lang)}${main}`;
};
