// The file inputs of the settings and the sign-in page: the browser writes their button in its own language, so the page draws one of its own.
import { pageLanguage } from '../utils/lang.js';

const LABELS = {
  ru: { choose: 'Выбрать файл', none: 'Файл не выбран' },
  en: { choose: 'Choose a file', none: 'No file chosen' },
};

export const initFilePick = ({ root = document } = {}) => {
  const inputs = [...root.querySelectorAll('input[type="file"].form__input')];
  if (inputs.length === 0) return null;
  const words = LABELS[pageLanguage(root)];
  inputs.forEach((node) => {
    const input = /** @type {HTMLInputElement} */ (node);
    const box = root.createElement('div');
    box.className = 'file-pick';
    const button = root.createElement('label');
    button.className = 'button file-pick__button';
    button.htmlFor = input.id;
    button.textContent = words.choose;
    const name = root.createElement('span');
    name.className = 'file-pick__name';
    name.textContent = words.none;
    input.before(box);
    input.classList.add('file-pick__input');
    box.append(input, button, name);
    input.addEventListener('change', () => (name.textContent = input.files?.[0]?.name ?? words.none));
  });
  return { count: inputs.length };
};
