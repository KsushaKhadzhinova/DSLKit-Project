// Unsaved text of the editor. With the autosave off the code is not written into a project, but a reload must not lose it:
// the draft is kept apart from the project, one per project (or per new diagram), and is offered back after the reload.
// A draft is dropped when its text is saved. Stored as { <slot>: { source, at, rev } }; `rev` is the revision of the project the draft grew from.
const KEY = 'drafts';
const MAX_DRAFTS = 30;

const valid = (item) => item !== null && typeof item === 'object' && typeof item.source === 'string' && Number.isFinite(item.at);

export const createDraftStore = ({ storage, now = () => Date.now(), owner = null }) => {
  const key = owner ? `${KEY}.${owner}` : KEY;
  const read = () => {
    const saved = storage.get(key, {});
    return saved !== null && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  };
  const get = (slot) => {
    const item = read()[slot];
    return valid(item) ? item : null;
  };
  // false when the browser refused the write.
  const set = (slot, source, rev = 0) => {
    const all = { ...read(), [slot]: { source, at: now(), rev } };
    // Only drafts are dropped here, the oldest first: a draft of an abandoned diagram must not fill the storage.
    const slots = Object.keys(all).sort((a, b) => all[a].at - all[b].at);
    slots.slice(0, Math.max(0, slots.length - MAX_DRAFTS)).forEach((old) => delete all[old]);
    return storage.set(key, all);
  };
  const clear = (slot) => {
    const { [slot]: gone, ...rest } = read();
    if (gone === undefined) return true;
    return storage.set(key, rest);
  };
  return { get, set, clear };
};
