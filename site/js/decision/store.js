// The tasks of the decision page are kept in the browser, for every user of the browser apart (a guest has a list of his own).
const LIMIT = 30;

export const createDecisionStore = ({ storage, now = () => Date.now() }) => {
  const key = (user) => `decision-tasks.${user?.id ?? 'guest'}`;
  const list = (user) => {
    const saved = storage.get(key(user), []);
    return Array.isArray(saved) ? saved.filter((item) => typeof item?.id === 'string' && typeof item.name === 'string') : [];
  };
  // A task with the same name is replaced; the newest task goes first.
  const save = (user, name, state) => {
    const title = String(name).trim().slice(0, 80);
    if (title === '') return { ok: false, error: 'name' };
    const saved = list(user);
    const known = saved.find((item) => item.name === title);
    const entry = { id: known?.id ?? `t${now().toString(36)}`, name: title, state, updated: now() };
    const all = [entry, ...saved.filter((item) => item.id !== entry.id)];
    const next = all.slice(0, LIMIT);
    // `evicted` names the oldest task pushed out by the 31st one, so the page can say so.
    return storage.set(key(user), next) ? { ok: true, entry, evicted: all.length > LIMIT ? all[LIMIT].name : null } : { ok: false, error: 'storage' };
  };
  const remove = (user, id) => {
    const saved = list(user);
    if (!saved.some((item) => item.id === id)) return { ok: false, error: 'unknown' };
    return storage.set(
      key(user),
      saved.filter((item) => item.id !== id),
    )
      ? { ok: true }
      : { ok: false, error: 'storage' };
  };
  return { list, save, remove };
};
