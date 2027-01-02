// The undo and redo of a board: snapshots of the items as text, so a later change cannot reach into an older one.
export const HISTORY_MAX = 100;

export const createHistory = (max = HISTORY_MAX) => {
  let past = [];
  let future = [];
  return {
    // Remembers the state before a change; the same state twice in a row is kept once. A new change drops the redo, the same state does not.
    record(snapshot) {
      if (past[past.length - 1] === snapshot) return;
      future = [];
      past.push(snapshot);
      if (past.length > max) past = past.slice(past.length - max);
    },
    undo(current) {
      const back = past.pop();
      if (back === undefined) return null;
      future.push(current);
      return back;
    },
    redo(current) {
      const forward = future.pop();
      if (forward === undefined) return null;
      past.push(current);
      return forward;
    },
    clear() {
      past = [];
      future = [];
    },
    size: () => ({ undo: past.length, redo: future.length }),
  };
};
