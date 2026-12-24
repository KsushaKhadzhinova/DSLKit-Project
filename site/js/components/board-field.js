// A text field that opens over an element of the drawing: Enter keeps the text, Escape drops it, leaving the field keeps it.
// `done` gets the trimmed text only when it is kept, not empty and different from the old one.
export const openBoardField = ({ root, target, value, label, done }) => {
  const rect = target.getBoundingClientRect();
  const field = root.createElement('input');
  field.className = 'board-edit';
  field.value = value.replace(/\n/g, ' ');
  field.setAttribute('aria-label', label);
  field.style.left = `${rect.left}px`;
  field.style.top = `${rect.top + rect.height / 2 - 16}px`;
  field.style.width = `${Math.max(rect.width, 140)}px`;
  root.body.append(field);
  field.focus();
  field.select();
  let finished = false;
  const finish = (keep) => {
    if (finished) return;
    finished = true;
    field.remove();
    if (!keep || field.value.trim() === '' || field.value === value) return;
    done(field.value.trim());
  };
  field.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') finish(true);
    if (event.key === 'Escape') finish(false);
  });
  field.addEventListener('blur', () => finish(true));
};
