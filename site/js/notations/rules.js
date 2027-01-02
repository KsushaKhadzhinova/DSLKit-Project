import { normalizeLanguage } from '../utils/lang.js';
import { RULE_LIST } from './rules-data.js';
import { MORE_RULES } from './rules-data-more.js';
import { BSC_RULES } from './rules-data-bsc.js';
import { SIM_RULES } from './rules-data-sim.js';

// The registry of notation rules. A rule has one shape everywhere:
//   id         the code of the problem, also the key of its message
//   notations  the notations it applies to ('*' = every notation)
//   level      'error' | 'warning' | 'hint'  (the default strictness of the rule)
//   levels     optional { notation: level }: the level of the rule in one notation when it differs
//   standard   optional { notation|'*': level|'off' }: the level in the "by standard" mode, where the rule is stricter than the standard (a DSLKit study rule)
//   source     { doc, clause, verified, origin }: the standard or source it comes from; clause is null until confirmed against the original
//   message    { ru, en }: the text of the problem, {name} is filled from the parameters
//   fix        { ru, en }: how to fix it
export const LEVELS = ['error', 'warning', 'hint'];

// The modes of the rule check: study keeps every rule (the default), standard keeps only what the standard requires.
// Where a rule comes from: standard (a clause of the standard, checked against the text), method (an accepted method or a source not yet checked), hygiene (a DSLKit check, not part of a notation).
export const ORIGINS = ['standard', 'method', 'hygiene'];

export const MODES = ['study', 'standard'];
export const DEFAULT_MODE = 'study';

// The problem list of the editor still calls the lowest level "info".
const SEVERITY = { error: 'error', warning: 'warning', hint: 'info' };

const LANGS = ['ru', 'en'];
const text = (value) => typeof value === 'string' && value.trim() !== '';

const levelFaults = (rule) => {
  const faults = [];
  if (!LEVELS.includes(rule.level)) faults.push('level');
  if (rule.levels !== undefined && !Object.values(rule.levels).every((level) => LEVELS.includes(level))) faults.push('levels');
  if (rule.standard !== undefined && !Object.values(rule.standard).every((level) => LEVELS.includes(level) || level === 'off')) faults.push('standard');
  return faults;
};

// The origin 'standard' needs a clause and a text check; any other origin needs only to be a known one.
const originFaults = (source) => {
  if (!ORIGINS.includes(source?.origin)) return ['origin'];
  return source.origin === 'standard' && (!text(source.clause) || source.verified !== true) ? ['origin-standard'] : [];
};

// Returns the list of faults of a rule definition (empty when it is well formed).
export const ruleFaults = (rule) => {
  const faults = [];
  if (typeof rule.id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(rule.id)) faults.push('id');
  if (!Array.isArray(rule.notations) || rule.notations.length === 0) faults.push('notations');
  faults.push(...levelFaults(rule), ...originFaults(rule.source));
  if (!text(rule.source?.doc) || typeof rule.source?.verified !== 'boolean') faults.push('source');
  LANGS.forEach((lang) => {
    if (!text(rule.message?.[lang])) faults.push(`message.${lang}`);
    if (!text(rule.fix?.[lang])) faults.push(`fix.${lang}`);
  });
  return faults;
};

export const buildRegistry = (list) => {
  const registry = new Map();
  list.forEach((rule) => {
    const faults = ruleFaults(rule);
    if (faults.length > 0) throw new Error(`Rule ${rule.id}: ${faults.join(', ')}`);
    if (registry.has(rule.id)) throw new Error(`Rule ${rule.id} is defined twice`);
    registry.set(rule.id, Object.freeze(rule));
  });
  return registry;
};

export const RULES = buildRegistry([...RULE_LIST, ...MORE_RULES, ...BSC_RULES, ...SIM_RULES]);

export const ruleOf = (id) => RULES.get(id);

// The messages of the rules in the shape of the message table.
export const RULE_MESSAGES = Object.fromEntries([...RULES.values()].map((rule) => [rule.id, rule.message]));

// The level of a rule in a notation: the override of the notation if there is one, else the level of the rule.
// In the standard mode a rule that is stricter than the standard takes the level from rule.standard ('off' = not reported); a rule that is not of the origin standard is at most a warning there.
export const levelOf = (rule, notation, mode = DEFAULT_MODE) => {
  const study = rule.levels?.[notation] ?? rule.level;
  if (mode !== 'standard') return study;
  const own = rule.standard?.[notation] ?? rule.standard?.['*'];
  if (own !== undefined) return own;
  return rule.source.origin !== 'standard' && study === 'error' ? 'warning' : study;
};

// A rule that is stricter than the standard in this notation: the panel says it is a DSLKit rule.
export const isStudyRule = (rule, notation) => rule.source.origin !== 'standard' && levelOf(rule, notation, 'standard') !== levelOf(rule, notation);

// Sets the severity of every problem of a registered rule from the registry, so a rule has one level in one place.
// A code that is not a rule (the analysis notes of a graph, say) keeps its own severity.
export const applyRegistry = (problems, notation, mode = DEFAULT_MODE) =>
  problems
    .map((item) => {
      const rule = RULES.get(item.code);
      return rule ? { ...item, severity: SEVERITY[levelOf(rule, notation, mode)] ?? 'off' } : item;
    })
    .filter((item) => item.severity !== 'off');

// A problem of a registered rule: the severity comes from the registry, so a rule has one level in one place.
export const ruleProblem = (id, line, params = {}) => {
  const rule = RULES.get(id);
  if (!rule) throw new Error(`Unknown rule ${id}`);
  return { line, severity: SEVERITY[rule.level], code: id, params };
};

const LABELS = {
  ru: {
    rule: 'Правило',
    source: 'Источник',
    fix: 'Как исправить',
    unconfirmed: 'пункт не подтверждён',
    study: 'правило DSLKit, не требование стандарта',
    origin: { standard: 'стандарт', method: 'методика, не сверено со стандартом', hygiene: 'проверка DSLKit, не нотация' },
  },
  en: {
    rule: 'Rule',
    source: 'Source',
    fix: 'How to fix',
    unconfirmed: 'clause not confirmed',
    study: 'a DSLKit rule, not a requirement of the standard',
    origin: { standard: 'standard', method: 'a method, not checked against a standard', hygiene: 'a DSLKit check, not a notation rule' },
  },
};

// The explanation of a problem for the panel: the rule, its source and the fix. Null for a problem that is not a registered rule (syntax errors).
export const describeRule = (code, lang, registry = RULES, notation = null) => {
  const rule = registry.get(code);
  if (!rule) return null;
  const language = normalizeLanguage(lang);
  const labels = LABELS[language];
  const where = [rule.source.doc, rule.source.clause].filter(Boolean).join(', ');
  const source = rule.source.verified ? where : `${where} (${labels.unconfirmed})`;
  return {
    id: rule.id,
    level: rule.level,
    rule: `${labels.rule}: ${rule.id}`,
    origin: labels.origin[rule.source.origin],
    source: `${labels.source}: ${source}`,
    fix: `${labels.fix}: ${rule.fix[language]}`,
    ...(notation && isStudyRule(rule, notation) ? { note: labels.study } : {}),
  };
};

// The strictness of the check: strict keeps the level of every rule (the default), relaxed shows errors as warnings, advice shows everything as a hint.
export const STRICTNESS = ['strict', 'relaxed', 'advice'];
export const DEFAULT_STRICTNESS = 'strict';
const CAP = { relaxed: 'warning', advice: 'info' };
const ORDER = ['error', 'warning', 'info'];

export const applyStrictness = (problems, mode) => {
  const cap = CAP[mode];
  if (!cap) return problems;
  return problems.map((item) => (ORDER.indexOf(item.severity) < ORDER.indexOf(cap) ? { ...item, severity: cap } : item));
};
