import { MAX_STEPS, startSimulation, stepSimulation } from './engine.js';

// The speeds of the player, as multipliers of one step per second.
export const SPEEDS = [0.5, 1, 2, 4];
export const delayOf = (speed) => 1000 / (SPEEDS.includes(speed) ? speed : 1);

// The play controls over the pure model: step, play, pause, reset, speed. The timer is injected, so the tests need no clock.
export const createPlayer = ({ model, onChange = Function.prototype, setTimer = setTimeout, clearTimer = clearTimeout, limit = MAX_STEPS }) => {
  let state = startSimulation(model, limit);
  let speed = 1;
  let timer = null;
  const emit = () => onChange(state, { playing: timer !== null, speed });
  const stop = () => {
    if (timer !== null) clearTimer(timer);
    timer = null;
  };
  const tick = () => {
    state = stepSimulation(model, state);
    timer = state.status === 'ready' ? setTimer(tick, delayOf(speed)) : null;
    emit();
  };
  return {
    state: () => state,
    playing: () => timer !== null,
    step() {
      stop();
      state = stepSimulation(model, state);
      emit();
    },
    play() {
      if (timer === null && state.status === 'ready') timer = setTimer(tick, delayOf(speed));
      emit();
    },
    pause() {
      stop();
      emit();
    },
    reset() {
      stop();
      state = startSimulation(model, limit);
      emit();
    },
    setSpeed(value) {
      speed = SPEEDS.includes(value) ? value : 1;
      if (timer !== null) {
        stop();
        timer = setTimer(tick, delayOf(speed));
      }
      emit();
    },
  };
};
