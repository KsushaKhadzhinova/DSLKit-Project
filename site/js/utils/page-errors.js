import { notify } from '../components/toast.js';
import { pageLanguage, pick } from './lang.js';

const TEXT = {
  ru: 'Что-то пошло не так. Обновите страницу, если действие не сработало.',
  en: 'Something went wrong. Reload the page if the action did not work.',
};

// Errors that no component caught: they are written to the console and the visitor is told once, so a silent failure does not look like a dead button.
export const watchPageErrors = (root, { logger = console } = {}) => {
  let told = false;
  const report = (error) => {
    // A cancelled request or a closed share dialog is not a failure.
    if (error?.name === 'AbortError') return;
    logger.error('DSLKit: unhandled error', error);
    if (told) return;
    told = true;
    notify(root, pick(TEXT, pageLanguage(root)), 'error');
  };
  const view = root.defaultView;
  view.addEventListener('error', (event) => {
    // Without an error object it is a foreign script or a notice of the browser (ResizeObserver), nothing to tell about.
    if (event.error) report(event.error);
  });
  view.addEventListener('unhandledrejection', (event) => report(event.reason));
};
