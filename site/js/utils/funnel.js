// Funnel events of the editor: a fixed list of step names, no parameters, no text of the user.
// Nothing is sent without the stored choice "granted" and a loaded tag (dataLayer exists); each step is counted once per page.
export const FUNNEL_STEPS = Object.freeze(['editor_ready', 'first_valid_edit', 'save_confirmed', 'export_done']);

export function createFunnel({ win, storage }) {
  const seen = new Set();
  return function track(step) {
    if (!FUNNEL_STEPS.includes(step) || seen.has(step)) return false;
    if (storage.get('analytics-consent') !== 'granted' || !Array.isArray(win.dataLayer)) return false;
    seen.add(step);
    win.dataLayer.push({ event: 'dslkit_funnel', funnel_step: step });
    return true;
  };
}
