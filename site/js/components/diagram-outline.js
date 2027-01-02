import { describeStructure } from '../utils/node-description.js';

// The hidden text of the structure of the diagram and the button that moves the focus to it, so a screen reader starts reading it.
// Returns the function that writes the text of a model; a page without the region gets a function that does nothing.
export const initOutline = (page, root, lang) => {
  const outline = page.querySelector('.canvas__outline');
  const button = page.querySelector('.canvas__describe');
  if (!outline || !button) return () => {};
  button.addEventListener('click', () => outline.focus());
  return (model) =>
    outline.replaceChildren(
      ...describeStructure(model, lang).map((line) => {
        const item = root.createElement('p');
        item.textContent = line;
        return item;
      }),
    );
};
