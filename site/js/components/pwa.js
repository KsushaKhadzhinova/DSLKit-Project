import { pageLanguage, pick } from '../utils/lang.js';

const TEXTS = {
  message: { ru: 'Доступна новая версия DSLKit.', en: 'A new version of DSLKit is available.' },
  reload: { ru: 'Перезагрузить', en: 'Reload' },
  close: { ru: 'Закрыть уведомление', en: 'Close the notification' },
};

// Shows the "new version" notice with a Reload button; the page is not reloaded by itself, so the text being typed is never taken away.
// The unsaved text is written into a draft when the page is left, and the editor offers it back after the reload.
// The notice stays until the user closes it: by its button, or by Escape while the focus is in it (Escape elsewhere belongs to the editor).
export const showUpdateNotice = ({ root = document, onReload }) => {
  if (root.querySelector('.update-notice')) return null;
  const lang = pageLanguage(root);
  const notice = root.createElement('div');
  notice.className = 'toast update-notice';
  notice.setAttribute('role', 'status');
  const text = root.createElement('span');
  text.textContent = pick(TEXTS.message, lang);
  const button = root.createElement('button');
  button.type = 'button';
  button.className = 'button button--primary';
  button.textContent = pick(TEXTS.reload, lang);
  button.addEventListener('click', () => {
    button.disabled = true;
    onReload();
  });
  const dismiss = root.createElement('button');
  dismiss.type = 'button';
  dismiss.className = 'toast__close';
  dismiss.setAttribute('aria-label', pick(TEXTS.close, lang));
  dismiss.textContent = '×';
  dismiss.addEventListener('click', () => notice.remove());
  notice.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') notice.remove();
  });
  notice.append(text, button, dismiss);
  root.body.append(notice);
  return notice;
};

const TAKEN = ['activating', 'activated', 'redundant'];

// When a new worker is installed and waits, the user is told; Reload makes it take over and the page reloads once the new worker controls it.
// There is no notice on the very first visit (nothing controls the page yet), and no reload unless the user pressed the button.
export const watchForUpdate = ({ registration, navigator, root = document, reload = () => root.defaultView.location.reload() }) => {
  let asked = false;
  const offer = (worker) => {
    showUpdateNotice({
      root,
      onReload: () => {
        // Another tab may have pressed Reload first: the worker is no longer waiting, so only a reload is left to do.
        if (TAKEN.includes(worker.state)) {
          reload();
          return;
        }
        asked = true;
        worker.postMessage('skip-waiting');
      },
    });
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (asked) reload();
  });
  const consider = (worker) => {
    if (worker && navigator.serviceWorker.controller) offer(worker);
  };
  consider(registration.waiting);
  registration.addEventListener('updatefound', () => {
    const worker = registration.installing;
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed') consider(worker);
    });
  });
};

// Registers the service worker that lets the site work without a network. The worker file lies in the root of the site, so its scope is the whole site.
/** @param {{ navigator?: Navigator, url?: URL, logger?: Console, root?: any }} [options] */
export const registerServiceWorker = ({ navigator, url = new URL('../../sw.js', import.meta.url), logger = console, root } = {}) => {
  if (!navigator || !('serviceWorker' in navigator)) return null;
  return navigator.serviceWorker
    .register(url.href)
    .then((registration) => {
      if (root && registration) watchForUpdate({ registration, navigator, root });
      return registration;
    })
    .catch((error) => {
      logger.error('DSLKit: the service worker was not registered', error);
      return null;
    });
};
