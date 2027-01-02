import { escapeXml } from './common.js';
import { DEFAULT_LANGUAGE, FALLBACK_LANGUAGE, normalizeLanguage, pick } from '../utils/lang.js';

// Accessible name and description of a drawing: role=img, <title>, <desc> (blocks and links counted), a language and ids of its own.
const BLOCK = /<g class="[^"]*\b(?:notation__node|local-engine__box)\b/g;
const LINK = /<path class="(?:notation__edge|local-engine__edge)"/g;
const TEXTS = {
  ru: '{name}: {blocks:блок|блока|блоков}, {links:связь|связи|связей}',
  en: '{name}: {blocks:block|blocks}, {links:link|links}',
};
const FALLBACK_NAMES = { ru: 'Диаграмма', en: 'Diagram' };

const count = (svg, pattern) => (svg.match(pattern) ?? []).length;
// A drawing with Cyrillic text in its title is Russian; the caller can name the language.
export const languageOf = (title, lang) => {
  if (lang) return normalizeLanguage(lang);
  return /[А-Яа-яЁё]/.test(title ?? '') ? DEFAULT_LANGUAGE : FALLBACK_LANGUAGE;
};
const fingerprint = (text) => {
  let hash = 5381;
  for (const char of text) hash = (Math.imul(hash, 33) + char.charCodeAt(0)) >>> 0;
  return hash.toString(36);
};

export const describe = (title, blocks, links, lang) => {
  const name = title || pick(FALLBACK_NAMES, lang);
  return { name, text: pick(TEXTS, lang, { name, blocks, links }) };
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
