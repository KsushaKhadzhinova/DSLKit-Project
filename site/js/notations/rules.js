import { normalizeLanguage } from '../utils/lang.js';
import { RULE_LIST } from './rules-data.js';

// The registry of notation rules. A rule has one shape everywhere:
//   id         the code of the problem, also the key of its message
//   notations  the notations it applies to ('*' = every notation)
//   level      'error' | 'warning' | 'hint'  (the default strictness of the rule)
//   source     { doc, clause, verified }: the standard or source it comes from; clause is null until confirmed against the original
//   message    { ru, en }: the text of the problem, {name} is filled from the parameters
//   fix        { ru, en }: how to fix it
export const LEVELS = ['error', 'warning', 'hint'];

// The problem list of the editor still calls the lowest level "info".
const SEVERITY = { error: 'error', warning: 'warning', hint: 'info' };

const LANGS = ['ru', 'en'];
const text = (value) => typeof value === 'string' && value.trim() !== '';

// Returns the list of faults of a rule definition (empty when it is well formed).
export const ruleFaults = (rule) => {
  const faults = [];
  if (typeof rule.id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(rule.id)) faults.push('id');
  if (!Array.isArray(rule.notations) || rule.notations.length === 0) faults.push('notations');
  if (!LEVELS.includes(rule.level)) faults.push('level');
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

export const RULES = buildRegistry(RULE_LIST);

export const ruleOf = (id) => RULES.get(id);

// The messages of the rules in the shape of the message table.
export const RULE_MESSAGES = Object.fromEntries([...RULES.values()].map((rule) => [rule.id, rule.message]));

// A problem of a registered rule: the severity comes from the registry, so a rule has one level in one place.
export const ruleProblem = (id, line, params = {}) => {
  const rule = RULES.get(id);
  if (!rule) throw new Error(`Unknown rule ${id}`);
  return { line, severity: SEVERITY[rule.level], code: id, params };
};

const LABELS = {
  ru: { rule: 'Правило', source: 'Источник', fix: 'Как исправить', unconfirmed: 'пункт не подтверждён' },
  en: { rule: 'Rule', source: 'Source', fix: 'How to fix', unconfirmed: 'clause not confirmed' },
};

// The explanation of a problem for the panel: the rule, its source and the fix. Null for a problem that is not a registered rule (syntax errors).
export const describeRule = (code, lang, registry = RULES) => {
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
    source: `${labels.source}: ${source}`,
    fix: `${labels.fix}: ${rule.fix[language]}`,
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
