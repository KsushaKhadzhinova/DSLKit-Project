// Find and replace and folding live in their own chunk (code-search-view.js), fetched the first time one of their keys is pressed,
// so the editor pays for them only when they are used.
const KEYS = { f: (api) => api.open(false), h: (api) => api.open(true), '[': (api) => api.foldBlock(), ']': (api) => api.unfoldAll() };

/** @param {KeyboardEvent} event */
const wanted = (event) => {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
  const key = event.key.toLowerCase();
  if (!event.shiftKey) return key === 'f' || key === 'h' ? key : null;
  if (key === '[' || key === '{') return '[';
  return key === ']' || key === '}' ? ']' : null;
};

/** @param {{ root?: Document, load?: () => Promise<{ initCodeSearch: (options: { root: Document }) => any }> }} [options] */
export const initCodeSearch = ({ root = document, load = () => import('./code-search-view.js') } = {}) => {
  const input = /** @type {HTMLTextAreaElement | null} */ (root.querySelector('.app-page--editor .code__input'));
  if (!input) return null;
  let busy = false;
  /** @param {KeyboardEvent} event */
  const onKey = async (event) => {
    const action = wanted(event);
    if (action === null) return;
    event.preventDefault();
    if (busy) return;
    busy = true;
    const { initCodeSearch: start } = await load();
    // The view listens to the keys from now on; this first press is carried out here.
    input.removeEventListener('keydown', onKey);
    const api = start({ root });
    KEYS[action](api);
  };
  input.addEventListener('keydown', onKey);
  return { input };
};
