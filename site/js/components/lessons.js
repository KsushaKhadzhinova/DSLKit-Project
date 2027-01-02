import { pageLanguage } from '../utils/lang.js';
import { getStorage } from '../utils/storage.js';
import { createServerApi, resolveBase } from '../storage/server-api.js';
import { LESSONS, checkStep, doneSteps, isLessonDone, markDone, mergeProgress, readProgress, writeProgress } from '../lessons/engine.js';

const UI = {
  ru: {
    open: 'Открыть',
    done: 'Пройден',
    steps: 'Шаги урока',
    code: 'Ваша диаграмма',
    check: 'Проверить',
    hint: 'Подсказка',
    reset: 'Сначала',
    next: 'Дальше',
    back: 'К списку уроков',
    ok: 'Верно. Шаг пройден.',
    notYet: 'Пока нет.',
    taskUndone: 'Диаграмма не выполняет задание.',
    finished: 'Урок пройден.',
    stepOf: (n, total) => `Шаг ${n} из ${total}`,
    progress: (n, total) => `${n} из ${total}`,
  },
  en: {
    open: 'Open',
    done: 'Done',
    steps: 'Lesson steps',
    code: 'Your diagram',
    check: 'Check',
    hint: 'Hint',
    reset: 'Start over',
    next: 'Next',
    back: 'Back to the lessons',
    ok: 'Correct. The step is done.',
    notYet: 'Not yet.',
    taskUndone: 'The diagram does not do the task.',
    finished: 'The lesson is done.',
    stepOf: (n, total) => `Step ${n} of ${total}`,
    progress: (n, total) => `${n} of ${total}`,
  },
};

/** @returns {any} */
const make = (root, tag, props = {}, ...children) => {
  const node = root.createElement(tag);
  Object.assign(node, props);
  node.append(...children);
  return node;
};

const button = (root, label, onClick, props = {}) => {
  const node = make(root, 'button', { type: 'button', className: 'button', ...props }, label);
  node.addEventListener('click', onClick);
  return node;
};

// The row of the steps: the current one is marked, the done ones carry a tick.
const stepNav = (root, { lesson, index, finished, lang }, open) => {
  const t = UI[lang];
  const jumps = lesson.steps.map((item, at) => {
    const jump = button(root, `${at + 1}. ${item.title[lang]}${finished.includes(item.id) ? ' ✓' : ''}`, () => open(at), { className: 'button button--ghost' });
    if (at === index) jump.setAttribute('aria-current', 'step');
    return jump;
  });
  const nav = make(root, 'ol', { className: 'lessons__steps', ariaLabel: t.steps }, ...jumps.map((jump) => make(root, 'li', {}, jump)));
  return { nav, mark: () => jumps[index].textContent.endsWith('✓') || (jumps[index].textContent += ' ✓') };
};

// A guest keeps the progress in the browser only; a signed-in account also keeps it on the server (steps are only added, never removed).
const createSync = ({ api, storage, get, set, refresh }) => {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const push = async () => {
    if (!api.signedIn()) return;
    await api.saveLessonProgress(get());
  };
  const pull = async () => {
    if (!api.signedIn()) return;
    const result = await api.lessonProgress();
    if (!result.ok) return;
    const merged = mergeProgress(get(), result.progress);
    if (!same(merged, get())) {
      writeProgress(storage, merged);
      set(merged);
      refresh();
    }
    if (!same(merged, mergeProgress({}, result.progress))) await api.saveLessonProgress(merged);
  };
  return { push, pull };
};

/** @param {{ root?: Document, storage?: any, api?: any }} [options] */
export const initLessons = ({
  root = document,
  storage = getStorage(),
  api = createServerApi({ storage, fetchImpl: root.defaultView.fetch?.bind(root.defaultView), base: resolveBase(root.defaultView) }),
} = {}) => {
  const page = root.querySelector('[data-lessons]');
  if (!page) return null;
  const lang = pageLanguage(root);
  const t = UI[lang];
  const list = /** @type {HTMLElement} */ (page.querySelector('.lessons__list'));
  const view = /** @type {HTMLElement} */ (page.querySelector('.lessons__view'));
  let progress = readProgress(storage);

  const { push, pull } = createSync({ api, storage, get: () => progress, set: (value) => (progress = value), refresh: () => !list.hidden && showList() });

  const showList = () => {
    view.hidden = true;
    list.hidden = false;
    list.replaceChildren(
      ...LESSONS.map((lesson) => {
        const finished = isLessonDone(progress, lesson);
        const state = finished
          ? [make(root, 'span', { className: 'lessons__badge' }, `✓ ${t.done}`)]
          : [t.progress(doneSteps(progress, lesson).length, lesson.steps.length)];
        const open = button(root, t.open, () => showLesson(lesson));
        return make(root, 'li', { className: 'lessons__item' }, make(root, 'span', {}, `${lesson.title[lang]} · `, ...state), open);
      }),
    );
    list.querySelector('button')?.focus();
  };

  const showLesson = (lesson, index = 0) => {
    const step = lesson.steps[index];
    const { nav, mark } = stepNav(root, { lesson, index, finished: doneSteps(progress, lesson), lang }, (at) => showLesson(lesson, at));
    const area = make(root, 'textarea', { id: 'lessons-code', className: 'lessons__code', rows: 12, value: step.start, spellcheck: false });
    const status = make(root, 'p', { className: 'lessons__status', role: 'status' });
    const hint = make(root, 'p', { className: 'lessons__hint', hidden: true }, step.hint[lang]);
    const messages = make(root, 'ul', { className: 'lessons__messages' });
    const last = index + 1 >= lesson.steps.length;
    const next = button(root, t.next, () => (last ? showList() : showLesson(lesson, index + 1)), { hidden: !doneSteps(progress, lesson).includes(step.id) });
    const check = button(
      root,
      t.check,
      () => {
        const result = checkStep(step, area.value, lang);
        messages.replaceChildren(...result.messages.map((text) => make(root, 'li', {}, text)));
        if (!result.done) {
          status.textContent = result.messages.length === 0 ? `${t.notYet} ${t.taskUndone}` : t.notYet;
          return;
        }
        markDone(storage, lesson, step.id);
        progress = readProgress(storage);
        push();
        mark();
        status.textContent = isLessonDone(progress, lesson) ? `${t.ok} ${t.finished}` : t.ok;
        next.hidden = false;
        next.focus();
      },
      { className: 'button button--primary' },
    );
    const reset = button(root, t.reset, () => {
      area.value = step.start;
      messages.replaceChildren();
      status.textContent = '';
    });
    const toggle = button(root, t.hint, () => {
      hint.hidden = !hint.hidden;
    });
    list.hidden = true;
    view.hidden = false;
    view.replaceChildren(
      button(root, t.back, showList, { className: 'button button--ghost' }),
      make(root, 'h2', { tabIndex: -1 }, lesson.title[lang]),
      nav,
      make(root, 'p', { className: 'lessons__count' }, t.stepOf(index + 1, lesson.steps.length)),
      make(root, 'h3', {}, step.title[lang]),
      make(root, 'p', {}, step.text[lang]),
      make(root, 'p', { className: 'lessons__task' }, step.task[lang]),
      make(root, 'label', { htmlFor: 'lessons-code' }, t.code),
      area,
      make(root, 'div', { className: 'lessons__actions' }, check, toggle, reset, next),
      hint,
      status,
      messages,
    );
    view.querySelector('h2').focus();
  };

  showList();
  const synced = pull();
  return { showList, showLesson, synced };
};
