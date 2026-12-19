import { describeRule } from '../notations/rules.js';
import { formatProblem } from '../notations/messages.js';
import { parseDiagram } from '../notations/index.js';

// The check of the code the AI returned, made again in the browser: the server is not trusted to have checked it.
// Every problem carries its message and, for a registered rule, the way to fix it.
export const checkAiCode = (code, lang) => {
  const model = parseDiagram(String(code));
  const list = model.problems.map((item) => ({
    line: item.line,
    severity: item.severity,
    code: item.code,
    message: formatProblem(item, lang),
    fix: (describeRule(item.code, lang) ?? { fix: '' }).fix,
  }));
  return { notation: model.notation, list, errors: list.filter((item) => item.severity === 'error') };
};
