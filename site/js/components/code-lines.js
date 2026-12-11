import { KEYWORDS } from '../notations/index.js';

// One line of code as the editor draws it: indentation, an optional keyword span, the rest.
export const createCodeLine = (root, text) => {
  const item = root.createElement('li');
  item.className = 'code__line';
  const code = root.createElement('code');
  const [, indent, word, rest] = /^(\s*)([a-z]*)([\s\S]*)$/.exec(text);
  code.append(indent);
  if (KEYWORDS.has(word)) {
    const keyword = root.createElement('span');
    keyword.className = 'code__keyword';
    keyword.textContent = word;
    code.append(keyword, rest);
  } else code.append(word + rest);
  item.append(code);
  return item;
};

// Only the lines that differ are built again, so a key press in a long text costs one line and not all of them.
export const showCode = (root, codeLines, text) => {
  const next = text.split('\n');
  const old = [...codeLines.children];
  const same = (item, line) => item.className.startsWith('code__line') && item.textContent === line;
  const limit = Math.min(old.length, next.length);
  let head = 0;
  while (head < limit && same(old[head], next[head])) head += 1;
  let tail = 0;
  while (tail < limit - head && same(old[old.length - 1 - tail], next[next.length - 1 - tail])) tail += 1;
  codeLines.querySelectorAll('.code__line--found').forEach((node) => node.classList.remove('code__line--found'));
  const after = old[old.length - tail] ?? null;
  old.slice(head, old.length - tail).forEach((item) => item.remove());
  next.slice(head, next.length - tail).forEach((line) => codeLines.insertBefore(createCodeLine(root, line), after));
};

export const readCode = (codeLines) => [...codeLines.querySelectorAll('.code__line code')].map((line) => line.textContent).join('\n');

// Marks one line (counted from 1) as the found one and brings it into view; returns false when there is no such line.
export const revealLine = (codeLines, number) => {
  const line = codeLines.querySelectorAll('.code__line')[number - 1];
  codeLines.querySelectorAll('.code__line--found').forEach((node) => node.classList.remove('code__line--found'));
  if (!line) return false;
  line.classList.add('code__line--found');
  line.scrollIntoView?.({ block: 'center' });
  return true;
};
