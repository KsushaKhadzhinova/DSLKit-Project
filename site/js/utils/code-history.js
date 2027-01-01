// One stack of states of the code for the whole editor: typing, the canvas (add, connect, move, delete), templates and format all go through it,
// so undo and redo walk the same line of states whichever side made the change.
export const createCodeHistory = (initial, limit = 100) => {
  const states = [initial];
  let at = 0;
  return {
    // A new state; a state equal to the current one is not remembered. With merge the current state is replaced (a burst of typing is one step).
    push(text, merge = false) {
      if (text === states[at]) return false;
      if (merge && at === states.length - 1 && at > 0) states[at] = text;
      else {
        states.splice(at + 1, states.length, text);
        if (states.length > limit) states.shift();
        at = states.length - 1;
      }
      return true;
    },
    // The state one step back (or forward), or null when there is none.
    step(by) {
      const target = at + by;
      if (target < 0 || target >= states.length) return null;
      at = target;
      return states[at];
    },
    current: () => states[at],
    states: () => [...states],
    position: () => at,
    canUndo: () => at > 0,
    canRedo: () => at < states.length - 1,
  };
};
