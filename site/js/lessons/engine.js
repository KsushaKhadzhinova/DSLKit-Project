import { parseDiagram } from '../notations/index.js';
import { formatProblem } from '../notations/messages.js';
import { BPMN_LESSON } from './bpmn.js';
import { DFD_LESSON } from './dfd.js';
import { ERD_LESSON } from './erd.js';
import { IDEF0_LESSON } from './idef0.js';
import { UML_CLASS_LESSON } from './uml-class.js';

// The lessons in the order of the list; the next one is added here.
export const LESSONS = [IDEF0_LESSON, UML_CLASS_LESSON, BPMN_LESSON, DFD_LESSON, ERD_LESSON];
export const STORAGE_KEY = 'lessons';
const SHOWN = 3;

export const lessonById = (id) => LESSONS.find((lesson) => lesson.id === id);

// A step is done when the diagram does the task and the rules of the notation (study mode) report no error and no warning.
export const checkStep = (step, source, lang = 'ru') => {
  const model = parseDiagram(source, 'study');
  const faults = model.problems.filter((item) => item.severity === 'error' || item.severity === 'warning');
  const done = faults.length === 0 && !model.empty && step.test(model);
  return { done, messages: faults.slice(0, SHOWN).map((item) => formatProblem(item, lang)) };
};

// Progress: { lessonId: [ids of the done steps] }, kept in the browser only.
export const readProgress = (storage) => {
  const saved = storage.get(STORAGE_KEY, {});
  return typeof saved === 'object' && saved !== null && !Array.isArray(saved) ? saved : {};
};

export const doneSteps = (progress, lesson) => {
  const list = Array.isArray(progress[lesson.id]) ? progress[lesson.id] : [];
  return lesson.steps.filter((step) => list.includes(step.id)).map((step) => step.id);
};

export const markDone = (storage, lesson, stepId) => {
  const progress = readProgress(storage);
  const next = [...new Set([...doneSteps(progress, lesson), stepId])];
  storage.set(STORAGE_KEY, { ...progress, [lesson.id]: next });
  return next;
};

// The union of two progress maps: a step done in either place stays done (the order of the lesson decides the order of the steps).
export const mergeProgress = (first, second) => {
  const merged = {};
  for (const lesson of LESSONS) {
    const ids = new Set([...doneSteps(first, lesson), ...doneSteps(second, lesson)]);
    const steps = lesson.steps.filter((step) => ids.has(step.id)).map((step) => step.id);
    if (steps.length > 0) merged[lesson.id] = steps;
  }
  return merged;
};

export const writeProgress = (storage, progress) => storage.set(STORAGE_KEY, progress);

export const isLessonDone = (progress, lesson) => doneSteps(progress, lesson).length === lesson.steps.length;
