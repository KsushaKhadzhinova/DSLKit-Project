import { parseDiagram } from '../notations/index.js';
import { pick } from '../utils/lang.js';
import { renderLocal } from '../engines/local-engine.js';

const TEXTS = {
  empty: { ru: 'Пока пусто', en: 'Nothing here yet' },
  failed: { ru: 'Нет превью', en: 'No preview' },
};

// A small picture of a saved diagram: the own renderer of the editor draws the source, and the picture is shown through an img element,
// so a source can never run a script in the page. Returns null for an empty source or one that cannot be drawn.
export const previewUrl = (source) => {
  try {
    if (typeof source !== 'string' || source.trim() === '') return null;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(renderLocal(parseDiagram(source)))}`;
  } catch {
    return null;
  }
};

// Fills the preview box of a card: the picture, or a clear caption when there is nothing to draw.
export const fillPreview = (box, source, lang) => {
  const url = previewUrl(source);
  box.replaceChildren();
  box.dataset.state = url ? 'image' : 'empty';
  if (url) {
    const image = box.ownerDocument.createElement('img');
    image.className = 'project-card__image';
    image.alt = '';
    image.loading = 'lazy';
    image.src = url;
    box.append(image);
    return true;
  }
  const caption = box.ownerDocument.createElement('span');
  caption.className = 'project-card__placeholder';
  caption.textContent = pick(TEXTS[typeof source === 'string' && source.trim() !== '' ? 'failed' : 'empty'], lang);
  box.append(caption);
  return false;
};
