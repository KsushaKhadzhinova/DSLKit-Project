// @ts-nocheck -- type-check debt: remove this line when the file passes npm run typecheck
import { pageLanguage } from '../utils/lang.js';
import { TOURS } from './tour-steps.js';

const LABELS = {
  ru: {
    next: 'Далее',
    back: 'Назад',
    done: 'Готово',
    skip: 'Пропустить',
    full: 'Расширенное обучение',
    start: 'Показать тур',
    step: (n, total) => `Шаг ${n} из ${total}`,
    done_mark: 'Сделано',
  },
  en: {
    next: 'Next',
    back: 'Back',
    done: 'Done',
    skip: 'Skip',
    full: 'Extended tutorial',
    start: 'Show the tour',
    step: (n, total) => `Step ${n} of ${total}`,
    done_mark: 'Done',
  },
};

export const TOUR_KEY = 'tour-done';
export const TOUR_STEPS = TOURS.editor.steps.length;
export const TOUR_QUICK_STEPS = TOURS.editor.quick.length;
// What the visitor chose ('quick' or 'full') and how far the extended tour went; `tour-done` keeps its old meaning.
export const TOUR_MODE_KEY = 'tour-mode';
export const TOUR_PROGRESS_KEY = 'tour-full-step';
export const TOUR_FULL_DONE_KEY = 'tour-full-done';

// A part is on the screen when the browser draws it and it has not been pushed out sideways (a closed drawer).
const isShown = (node) => {
  if (node.closest('[hidden]')) return false;
  if (!node.checkVisibility) return true;
  const box = node.getBoundingClientRect();
  return node.checkVisibility({ visibilityProperty: true }) && box.width > 0 && box.right > 0 && box.left < node.ownerDocument.defaultView.innerWidth;
};

// A short tour of a page. It opens once for a new visitor, the button of the page opens it again, Escape or Skip closes it.
export const initTour = ({ root = document, storage, visible = isShown } = {}) => {
  const name = Object.keys(TOURS).find((key) => root.querySelector(TOURS[key].page));
  const tour = TOURS[name];
  const page = tour && root.querySelector(tour.page);
  const lang = pageLanguage(root);
  const words = LABELS[lang];
  const key = name === 'editor' ? TOUR_KEY : `${TOUR_KEY}-${name}`;
  const find = (selectors) => selectors.flatMap((selector) => [...root.querySelectorAll(selector)]);
  const present = (list) => list.filter((step) => find(step.targets).length > 0);
  const fullSteps = tour ? present(tour.steps) : [];
  if (fullSteps.length === 0) return null;
  const quickSteps = tour.quick ? present(tour.quick) : [];
  let mode = quickSteps.length > 0 && storage.get(TOUR_MODE_KEY, 'quick') !== 'full' ? 'quick' : 'full';
  let steps = fullSteps;
  let opener = null;

  let card = null;
  let index = 0;
  let opening = false;
  let view = null;
  const marked = () => root.querySelector('.tour__target');
  const pressed = () => find(['button[data-view][aria-pressed="true"]']).find(visible);
  const press = (node) => {
    opening = true;
    node.click();
    opening = false;
  };

  const close = (finished) => {
    marked()?.classList.remove('tour__target');
    card?.remove();
    card = null;
    root.removeEventListener('keydown', onKey);
    root.removeEventListener('click', onOutside, true);
    // The tour may have switched between the code and the canvas, so the choice of the visitor comes back.
    if (view && view.getAttribute('aria-pressed') !== 'true') press(view);
    if (finished) {
      storage.set(key, true);
      if (mode === 'full') {
        storage.remove(TOUR_PROGRESS_KEY);
        if (name === 'editor') storage.set(TOUR_FULL_DONE_KEY, true);
      }
    }
    if (opener?.isConnected) opener.focus();
    opener = null;
  };
  // A press outside the card closes the tour, so the panels under it can be reached again (on a phone the card covers a good part of the screen).
  function onOutside(event) {
    if (!opening && card && !card.contains(event.target) && !event.target.closest?.('[data-tour-start]')) {
      // The exercise asks for a press on the outlined part: it counts and the tour stays open.
      if (steps[index]?.exercise && marked()?.contains(event.target)) return practised();
      close(true);
    }
  }
  // The exercise of the step is done: the card says so (a status line, read aloud), Next stays as it was.
  function practised() {
    if (card.querySelector('.tour__done')) return;
    const mark = root.createElement('p');
    mark.className = 'tour__done';
    mark.setAttribute('role', 'status');
    mark.textContent = `✓ ${words.done_mark}`;
    card.querySelector('.tour__body').append(mark);
  }
  function onKey(event) {
    if (event.key === 'Escape') close(true);
    if (event.key === 'Tab' && card) keepFocus(event);
  }
  // Tab stays inside the card: it wraps at both ends and a focus that has left the card is brought back.
  function keepFocus(event) {
    const items = [...card.querySelectorAll('button')];
    const first = items[0];
    const last = items[items.length - 1];
    const active = root.activeElement;
    if (!card.contains(active)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    } else if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  // The first part of the list that is on the screen; a step may first switch to the view that holds it. A hidden part is never outlined.
  const targetOf = (step) => {
    const shown = () => find(step.targets).find(visible);
    if (shown()) return shown();
    const opener = find(step.open ?? []).find(visible);
    if (opener) press(opener);
    return shown() ?? null;
  };

  const show = (position) => {
    index = position;
    if (mode === 'full' && quickSteps.length > 0) storage.set(TOUR_PROGRESS_KEY, position);
    marked()?.classList.remove('tour__target');
    const step = steps[index];
    const target = targetOf(step);
    target?.classList.add('tour__target');
    target?.scrollIntoView?.({ block: 'nearest' });
    const [title, text] = step[lang];
    const last = index === steps.length - 1;
    card.replaceChildren();
    const heading = root.createElement('h2');
    heading.className = 'tour__title';
    heading.id = 'tour-title';
    heading.textContent = title;
    const body = root.createElement('p');
    body.className = 'tour__text';
    body.id = 'tour-text';
    body.textContent = text;
    const count = root.createElement('p');
    count.className = 'tour__count';
    count.textContent = words.step(index + 1, steps.length);
    const actions = root.createElement('div');
    actions.className = 'tour__actions';
    const button = (label, className, handler) => {
      const item = root.createElement('button');
      item.type = 'button';
      item.className = `button ${className}`;
      item.textContent = label;
      item.addEventListener('click', handler);
      return item;
    };
    if (index > 0) actions.append(button(words.back, 'button--ghost', () => show(index - 1)));
    actions.append(button(words.skip, 'button--ghost', () => close(true)));
    // The short tour offers the extended one at its start and at its end.
    if (mode === 'quick' && (index === 0 || last)) actions.append(button(words.full, 'button--ghost', () => extend()));
    const forward = button(last ? words.done : words.next, 'button--primary', () => (last ? close(true) : show(index + 1)));
    actions.append(forward);
    const scroller = root.createElement('div');
    scroller.className = 'tour__body';
    scroller.append(heading, body, count);
    card.append(scroller, actions);
    // The card goes to the half of the screen the outlined part is not in.
    const box = target?.getBoundingClientRect() ?? { top: 0, bottom: 0, left: 0, right: 0 };
    const window = root.defaultView;
    card.dataset.placement = (box.top + box.bottom) / 2 > window.innerHeight / 2 ? 'top' : 'bottom';
    card.dataset.side = (box.left + box.right) / 2 > window.innerWidth / 2 ? 'start' : 'end';
    forward.focus();
  };

  // The extended tour goes on from the step where the visitor left it.
  const choose = (chosen) => {
    mode = quickSteps.length === 0 || chosen === 'full' ? 'full' : 'quick';
    steps = mode === 'quick' ? quickSteps : fullSteps;
    if (quickSteps.length > 0) storage.set(TOUR_MODE_KEY, mode);
    const saved = storage.get(TOUR_PROGRESS_KEY, 0);
    return mode === 'full' && Number.isInteger(saved) && saved > 0 && saved < steps.length ? saved : 0;
  };
  const extend = () => show(choose('full'));

  const start = (chosen) => {
    if (card) close(false);
    const first = choose(chosen);
    opener = root.activeElement;
    view = pressed();
    card = root.createElement('div');
    card.className = 'tour';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-labelledby', 'tour-title');
    card.setAttribute('aria-describedby', 'tour-text');
    card.setAttribute('tabindex', '-1');
    root.body.append(card);
    root.addEventListener('keydown', onKey);
    root.addEventListener('click', onOutside, true);
    show(first);
  };

  // The editor has the button in its menu; the other pages get one at the end of their content.
  if (root.querySelectorAll('[data-tour-start]').length === 0) {
    const again = root.createElement('button');
    again.type = 'button';
    again.className = 'button button--ghost tour-start';
    again.dataset.tourStart = '';
    again.textContent = words.start;
    page.append(again);
  }
  root.querySelectorAll('[data-tour-start]').forEach((button) => button.addEventListener('click', () => start(button.dataset.tourStart)));
  // The other components are still drawing now, and a part that is not drawn yet looks hidden: the tour would switch the view for nothing.
  // So it opens on the next frame, when the page is on the screen.
  const frame = root.defaultView.requestAnimationFrame?.bind(root.defaultView) ?? ((run) => run());
  // A link with ?tour=full (the documentation has one) opens the extended tour even for a visitor who has seen the short one.
  const asked = new URLSearchParams(root.defaultView.location.search).get('tour') === 'full';
  if (asked) frame(() => card || start('full'));
  else if (storage.get(key, false) !== true) frame(() => card || start(mode));
  return {
    start,
    close: () => close(true),
    next: () => (card && index < steps.length - 1 ? show(index + 1) : close(true)),
    mode: () => mode,
    total: () => steps.length,
    isOpen: () => card !== null,
    step: () => index,
  };
};
