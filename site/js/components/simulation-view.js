import { parseDiagram } from '../notations/index.js';
import { SIMULATED, canSimulate } from '../simulation/engine.js';
import { SPEEDS, createPlayer } from '../simulation/player.js';
import { pick } from '../utils/lang.js';

const TEXTS = {
  heading: { ru: 'Симуляция: токены', en: 'Simulation: tokens' },
  unsupported: {
    ru: 'Симуляция запускается, когда в коде нет ошибок.',
    en: 'The simulation starts when the code has no errors.',
  },
  step: { ru: 'Шаг', en: 'Step' },
  play: { ru: 'Запуск', en: 'Play' },
  pause: { ru: 'Пауза', en: 'Pause' },
  reset: { ru: 'Сначала', en: 'Reset' },
  speed: { ru: 'Скорость', en: 'Speed' },
  trace: { ru: 'Трасса выполнения', en: 'Execution trace' },
  empty: { ru: 'Шагов ещё не было.', en: 'No steps yet.' },
  start: { ru: 'старт', en: 'start' },
  fire: { ru: 'выполнено', en: 'fired' },
  end: { ru: 'конец', en: 'end' },
  ready: { ru: 'Можно делать шаг. Шагов: {step}.', en: 'Ready for a step. Steps: {step}.' },
  done: { ru: 'Процесс завершён. Шагов: {step}.', en: 'The process is finished. Steps: {step}.' },
  deadlock: { ru: 'Тупик: токены есть, а шаг сделать нельзя. Шагов: {step}.', en: 'Deadlock: tokens wait but no step is possible. Steps: {step}.' },
  limit: { ru: 'Остановлено по лимиту шагов ({step}): возможно, процесс зациклен.', en: 'Stopped at the step limit ({step}): the process may loop.' },
};

let active = null;

// The section "Simulation" of the tab "Model": step, play, pause, speed and the trace of the run. `highlight(holders, last)` marks the canvas.
export const renderSimulation = ({ root, lang, code, highlight = Function.prototype, setTimer = setTimeout, clearTimer = clearTimeout }) => {
  // The player of the previous drawing stops: the tab is drawn again on every open, and two timers would run one process twice.
  active?.pause();
  active = null;
  const el = (tag, className, text) => {
    const node = root.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const model = parseDiagram(code);
  // Other notations have no token game: the tab shows nothing about it.
  if (!SIMULATED.includes(model.notation)) {
    highlight([], null);
    return { section: null, player: null };
  }
  const section = el('section', 'model-panel__section simulation');
  section.setAttribute('aria-labelledby', 'simulation-heading');
  const heading = el('h3', 'model-panel__subheading', pick(TEXTS.heading, lang));
  heading.id = 'simulation-heading';
  section.append(heading);
  if (!canSimulate(model)) {
    section.append(el('p', 'model-panel__note', pick(TEXTS.unsupported, lang)));
    highlight([], null);
    return { section, player: null };
  }
  const button = (key, onClick) => {
    const node = el('button', 'button', pick(TEXTS[key], lang));
    node.type = 'button';
    node.addEventListener('click', onClick);
    return node;
  };
  const status = el('p', 'model-panel__summary');
  status.setAttribute('role', 'status');
  const list = el('ol', 'simulation__trace');
  list.setAttribute('aria-label', pick(TEXTS.trace, lang));
  const select = el('select', 'simulation__speed');
  select.setAttribute('aria-label', pick(TEXTS.speed, lang));
  SPEEDS.forEach((value) => {
    const option = el('option', '', `${value}×`);
    option.value = String(value);
    select.append(option);
  });
  select.value = '1';
  const playButton = button('play', () => (player.playing() ? player.pause() : player.play()));
  const draw = (state, { playing }) => {
    playButton.textContent = pick(TEXTS[playing ? 'pause' : 'play'], lang);
    playButton.disabled = state.status !== 'ready';
    stepButton.disabled = state.status !== 'ready';
    status.textContent = pick(TEXTS[state.status], lang, { step: state.step });
    list.replaceChildren(
      ...(state.trace.length > 0
        ? state.trace.map((item) => el('li', 'simulation__item', `${item.label} (${pick(TEXTS[item.action], lang)})`))
        : [el('li', 'simulation__item', pick(TEXTS.empty, lang))]),
    );
    highlight(state.holders, state.last);
  };
  const player = createPlayer({ model, onChange: draw, setTimer, clearTimer });
  const stepButton = button('step', () => player.step());
  select.addEventListener('change', () => player.setSpeed(Number(select.value)));
  const bar = el('div', 'simulation__bar');
  bar.append(
    stepButton,
    playButton,
    button('reset', () => player.reset()),
    select,
  );
  section.append(bar, status, list);
  active = player;
  player.reset();
  return { section, player };
};
