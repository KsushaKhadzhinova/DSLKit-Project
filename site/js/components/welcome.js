// @ts-nocheck -- type-check debt: remove this line when the file passes npm run typecheck
import { NOTATIONS, templateFor } from '../notations/index.js';
import { fillPreview } from './project-preview.js';
import { pageLanguage, pick } from '../utils/lang.js';

const TEXTS = { mine: { ru: 'Мой шаблон', en: 'My template' } };
import { currentUser } from '../storage/accounts.js';
import { createTemplateStore, titleOf } from '../storage/projects.js';

// The templates of the user are listed after the built-in ones on the page "Templates"; a card opens a new diagram from the template.
export const initWelcome = ({ root = document, storage } = {}) => {
  const list = root.querySelector('.template-list');
  if (!list) return null;
  const lang = pageLanguage(root);
  // The built-in cards show a picture of their own example.
  list.querySelectorAll('.template-card').forEach((card) => {
    const key = new URL(card.querySelector('.template-card__link').getAttribute('href'), 'http://x/').searchParams.get('template');
    fillPreview(card.querySelector('.template-card__preview'), templateFor(key, lang), lang);
  });
  const mine = createTemplateStore({ storage, owner: currentUser(storage)?.id ?? null }).list();
  mine.forEach((template) => {
    const item = root.createElement('li');
    item.className = 'template-list__item';
    const card = root.createElement('article');
    card.className = 'template-card';
    const preview = root.createElement('div');
    preview.className = 'template-card__preview';
    preview.setAttribute('aria-hidden', 'true');
    const title = root.createElement('h2');
    title.className = 'template-card__title';
    const link = root.createElement('a');
    link.className = 'template-card__link';
    link.href = `editor.html?my=${encodeURIComponent(template.id)}`;
    link.textContent = titleOf(template, pageLanguage(root));
    title.append(link);
    const caption = root.createElement('p');
    caption.className = 'template-card__caption';
    caption.textContent = `${NOTATIONS[template.notation]?.short ?? template.notation.toUpperCase()} · ${pick(TEXTS.mine, pageLanguage(root))}`;
    fillPreview(preview, template.source, lang);
    card.append(preview, title, caption);
    item.append(card);
    list.append(item);
  });
  return { count: mine.length };
};
