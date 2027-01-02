import { escapeXml } from './common.js';
import { pluralForm } from '../utils/lang.js';

// Accessible name and description of a drawing: role=img, <title>, <desc> (blocks and links counted), a language and ids of its own.
const BLOCK = /<g class="[^"]*\b(?:notation__node|local-engine__box)\b/g;
const LINK = /<path class="(?:notation__edge|local-engine__edge)"/g;
const WORDS = {
  ru: { fallback: 'Диаграмма', block: ['блок', 'блока', 'блоков'], link: ['связь', 'связи', 'связей'] },
  en: { fallback: 'Diagram', block: ['block', 'blocks'], link: ['link', 'links'] },
};

const count = (svg, pattern) => (svg.match(pattern) ?? []).length;
// A drawing with Cyrillic text in its title is Russian; the caller can name the language.
export const languageOf = (title, lang) => (lang === 'ru' || lang === 'en' ? lang : /[А-Яа-яЁё]/.test(title ?? '') ? 'ru' : 'en');
const fingerprint = (text) => {
  let hash = 5381;
  for (const char of text) hash = (Math.imul(hash, 33) + char.charCodeAt(0)) >>> 0;
  return hash.toString(36);
};

export const describe = (title, blocks, links, lang) => {
  const words = WORDS[lang];
  const name = title || words.fallback;
  const part = (n, forms) => `${n} ${pluralForm(n, forms, lang)}`;
  return { name, text: `${name}: ${part(blocks, words.block)}, ${part(links, words.link)}` };
};

export const withAccessibility = (svg, title, lang) => {
  if (svg.includes(' role="img"')) return svg;
  const code = languageOf(title, lang);
  const { name, text } = describe(title, count(svg, BLOCK), count(svg, LINK), code);
  const key = fingerprint(svg);
  const head =
    ` role="img" lang="${code}" xml:lang="${code}" aria-labelledby="svg-title-${key} svg-desc-${key}">` +
    `<title id="svg-title-${key}">${escapeXml(name)}</title><desc id="svg-desc-${key}">${escapeXml(text)}</desc>`;
  return svg.replace('>', head);
};
