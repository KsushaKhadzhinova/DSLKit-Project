// The insertion of a diagram on a board, from a project or from code: the questions and the checks; the board itself only puts the item in.
import { titleOf } from '../storage/projects.js';
import { pick } from '../utils/lang.js';
import { diagramSize, diagramUrl } from './diagram.js';
import { DIAGRAM_SOURCE_MAX, TEXT_MAX } from './scene.js';
import { TEXTS } from './texts.js';

const PROJECTS_SHOWN = 8;

// Returns the function that asks where the diagram comes from and calls `put({ size, fields })` with the diagram found.
export const createInserter = ({ store, dialogs, lang, complain, finishEdit, put }) => {
  const place = ({ notation, source, title }) => {
    if (diagramUrl(source) === null) return complain('badCode');
    put({ size: diagramSize(source), fields: { notation, source: source.slice(0, DIAGRAM_SOURCE_MAX), text: title.slice(0, TEXT_MAX) } });
  };
  const fromProject = async () => {
    const found = store
      .list()
      .filter((one) => one.kind !== 'board' && typeof one.source === 'string' && one.source.trim() !== '')
      .slice(0, PROJECTS_SHOWN);
    if (found.length === 0) return complain('noProjects');
    const id = await dialogs.choose(
      pick(TEXTS.pickProject, lang),
      found.map((one) => ({ label: titleOf(one, lang), value: one.id })),
    );
    const one = found.find((candidate) => candidate.id === id);
    if (one) place({ notation: one.notation, source: one.source, title: titleOf(one, lang) });
  };
  const fromCode = async () => {
    const code = await dialogs.prompt(pick(TEXTS.codeAsk, lang), '', { multiline: true, maxLength: DIAGRAM_SOURCE_MAX });
    if (code !== null) place({ notation: '', source: code, title: '' });
  };
  return async () => {
    finishEdit();
    const how = await dialogs.choose(pick(TEXTS.insertAsk, lang), [
      { label: pick(TEXTS.fromProject, lang), value: 'project' },
      { label: pick(TEXTS.fromCode, lang), value: 'code' },
    ]);
    if (how === 'project') await fromProject();
    else if (how === 'code') await fromCode();
  };
};
