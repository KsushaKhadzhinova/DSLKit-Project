import { scopedKey } from '../storage/scope.js';
import { cleanTextStyle, formatTextStyle, parseTextStyle, settingsTextStyle } from '../utils/fonts.js';

// The font, the size and the colour of the text of one diagram. The project keeps them (page.dataset.textStyle is the copy of the editor);
// a diagram that has none follows the choices of the settings page. A change redraws the diagram and tells the project to save.
export const STYLE_CHANGED = 'dslkit:text-style';

/** @param {{ root?: Document, storage?: any }} [options] */
export const initTextStyle = ({ root = document, storage } = {}) => {
  const page = /** @type {HTMLElement | null} */ (root.querySelector('.app-page--editor'));
  const selects = page ? /** @type {HTMLSelectElement[]} */ ([...page.querySelectorAll('select[data-text-style]')]) : [];
  if (!page || selects.length === 0) return null;
  const view = root.defaultView;

  const current = () => {
    if (page.dataset.textStyle) return parseTextStyle(page.dataset.textStyle);
    const saved = storage?.get(scopedKey(storage, 'settings'), {});
    return settingsTextStyle(saved !== null && typeof saved === 'object' ? saved : {});
  };
  // The controls show what is drawn: the style of the project, or the one of the settings.
  const show = () => {
    const style = current();
    selects.forEach((select) => {
      const value = String(style[select.dataset.textStyle]);
      select.value = [...select.options].some((option) => option.value === value) ? value : select.options[0].value;
    });
  };
  show();

  selects.forEach((select) =>
    select.addEventListener('change', () => {
      const style = cleanTextStyle({ ...current(), ...Object.fromEntries(selects.map((item) => [item.dataset.textStyle, item.value])) });
      page.dataset.textStyle = formatTextStyle(style);
      page.dispatchEvent(new view.CustomEvent(STYLE_CHANGED, { bubbles: true }));
      page.dispatchEvent(new view.CustomEvent('dslkit:run', { bubbles: true }));
    }),
  );
  // A project that is opened brings its own style.
  page.addEventListener('dslkit:text-style-opened', show);
  return { show };
};
