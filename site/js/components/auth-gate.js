import { currentUser } from '../storage/accounts.js';

// A page marked with data-requires-auth is only for a signed-in user: a guest is sent to the sign-in page.
// A sign-out in another tab removes the "session" key and a revoked session leaves the "sessions" list; this tab notices through the "storage" event and
// leaves too, so a page left open after a cross-tab sign-out cannot act on the signed-out user's data.
// Without a network the sign-in page cannot work, so an installed app started offline by a guest opens the editor (the drafts live in this browser).
/** @param {{ root?: Document, storage?: any, navigate?: (url: string) => void, online?: () => boolean }} [options] */
export const initAuthGate = ({
  root = document,
  storage,
  navigate = (url) => root.defaultView.location.replace(url),
  online = () => root.defaultView?.navigator?.onLine !== false,
} = {}) => {
  if (root.body?.dataset.requiresAuth === undefined) return null;
  const guard = () => {
    if (currentUser(storage) !== null) return false;
    navigate(online() ? 'login.html' : 'editor.html');
    return true;
  };
  const redirected = guard();
  root.defaultView?.addEventListener?.('storage', (event) => {
    if (event.key === null || /(^|\.)sessions?$/.test(event.key)) guard();
  });
  return redirected ? { redirected: true } : null;
};
