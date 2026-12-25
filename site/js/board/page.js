// The parts of the page of a board that are found before anything starts.
import { can } from '../auth/permissions.js';
import { currentUser } from '../storage/accounts.js';
import { createProjectStore } from '../storage/projects.js';

// The page of the board and its canvas; both are missing on other pages.
export const canvasOf = (root) => {
  const page = /** @type {HTMLElement | null} */ (root.querySelector('.app-page--board'));
  return { page, svg: /** @type {SVGSVGElement | null} */ (page?.querySelector('.board__canvas')) };
};
// The signed in user and the projects of that user.
export const storeOf = (storage, now) => {
  const user = currentUser(storage);
  return { user, store: createProjectStore({ storage, now, owner: user?.id ?? null, unlimited: can(user, 'diagram.unlimited') }) };
};
