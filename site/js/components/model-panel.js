import { pick } from '../utils/lang.js';

const TEXTS = {
  heading: { ru: 'Модель диаграммы', en: 'Diagram model' },
  loading: { ru: 'Загрузка…', en: 'Loading…' },
  failed: {
    ru: 'Не удалось загрузить панель. Проверьте соединение и нажмите «Повторить».',
    en: 'The panel could not be loaded. Check the connection and press "Retry".',
  },
  retry: { ru: 'Повторить', en: 'Retry' },
};

// The tab "Model" under the code. The shell is small and always in the page; the part that counts, generates and compares is a separate
// chunk of the built site (model-panel-view.js), fetched with import() the first time the tab is opened, so the other pages never pay for it.
export const createModelPanel = ({
  root,
  lang,
  getCode,
  getVersions = () => [],
  showLine,
  highlight = () => {},
  loadView = () => import('./model-panel-view.js'),
}) => {
  const el = (tag, className, text) => {
    const node = root.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const node = el('section', 'model-panel problems__extra');
  node.setAttribute('aria-labelledby', 'model-panel-heading');
  const heading = el('h2', 'model-panel__heading', pick(TEXTS.heading, lang));
  heading.id = 'model-panel-heading';
  const body = el('div', 'model-panel__body');
  node.append(heading, body);

  let view = null;
  const draw = () => view.render({ root, lang, body, code: getCode(), versions: getVersions(), showLine, highlight });

  const failure = () => {
    const message = el('p', 'model-panel__note', pick(TEXTS.failed, lang));
    message.setAttribute('role', 'alert');
    const retry = el('button', 'button', pick(TEXTS.retry, lang));
    retry.type = 'button';
    retry.addEventListener('click', () => refresh());
    body.replaceChildren(message, retry);
    body.removeAttribute('aria-busy');
    retry.focus();
  };

  // Draws the panel for the code as it is now; the first call fetches the chunk. Resolves to true when the panel is drawn.
  const refresh = async () => {
    if (view === null) {
      body.setAttribute('aria-busy', 'true');
      body.replaceChildren(el('p', 'model-panel__note', pick(TEXTS.loading, lang)));
      try {
        view = await loadView();
      } catch {
        failure();
        return false;
      }
      body.removeAttribute('aria-busy');
    }
    draw();
    return true;
  };

  return { node, refresh, loaded: () => view !== null };
};
