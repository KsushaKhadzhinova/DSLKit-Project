import { createFunnel } from '../utils/funnel.js';

// Connects the editor to the funnel: four moments, each reported by name only (see utils/funnel.js).
// The first ready state is "editor_ready"; a later ready state with other code is "first_valid_edit".
export const initFunnelEvents = ({ root = document, storage }) => {
  const page = root.querySelector('.app-page--editor');
  if (!page) return null;
  const track = createFunnel({ win: root.defaultView, storage });
  let first = null;
  page.addEventListener('dslkit:canvas-state', (event) => {
    const { detail } = /** @type {CustomEvent} */ (event);
    if (detail.state !== 'ready') return;
    if (first === null) {
      first = detail.source;
      track('editor_ready');
    } else if (detail.source !== first) track('first_valid_edit');
  });
  page.addEventListener('dslkit:autosaved', () => track('save_confirmed'));
  page.addEventListener('dslkit:exported', () => track('export_done'));
  return { track };
};
