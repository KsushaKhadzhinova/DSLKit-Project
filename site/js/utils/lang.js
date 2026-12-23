// The languages of the site. The first one is the source language: its texts are the fallback of every dictionary.
// To add a language: put its code here, add its dictionaries (see docs/agent-reports/i18n-audit.en.md) and its page tree.
export const LANGUAGES = ['ru', 'en'];
export const DEFAULT_LANGUAGE = LANGUAGES[0];
// The language for a visitor whose browser asks for none of the supported ones.
export const FALLBACK_LANGUAGE = 'en';

// The language for the list of a browser (navigator.languages), in the order of the visitor: the first supported one, otherwise the fallback.
// Only the part before the dash counts (ru-RU is ru), and nothing is guessed: pt-BR, uk or be give the fallback.
export const matchLanguage = (list) => {
  const base = (Array.isArray(list) ? list : []).map(
    (code) =>
      String(code ?? '')
        .toLowerCase()
        .split('-')[0],
  );
  return base.find((code) => LANGUAGES.includes(code)) ?? FALLBACK_LANGUAGE;
};

// A language code of a caller (a page, a request) as one of the supported ones; an unknown or missing one gives the source language.
export const normalizeLanguage = (code) => (LANGUAGES.includes(code) ? code : DEFAULT_LANGUAGE);

// The language of a page is the lang attribute of its root element.
export const pageLanguage = (root = document) => normalizeLanguage(root.documentElement?.lang);

// The position of a language in LANGUAGES: the index of a text kept in a list [ru, en].
export const languageIndex = (code) => LANGUAGES.indexOf(normalizeLanguage(code));

// The form of a noun for a number: forms are listed as one, few, many in Russian (1 блок, 2 блока, 5 блоков) and one, other in English.
export const pluralForm = (count, forms, code) => {
  const category = new Intl.PluralRules(normalizeLanguage(code)).select(Math.abs(count));
  return forms[category === 'one' ? 0 : category === 'few' && forms.length > 2 ? 1 : forms.length - 1];
};

// Fills the {name} marks of a text; {n:блок|блока|блоков} writes the number with the word in the right form (5 блоков).
export const fillText = (text, params, code) =>
  text.replace(/\{(\w+)(?::([^}]*))?\}/g, (_, name, forms) =>
    forms === undefined ? params[name] : `${params[name]} ${pluralForm(Number(params[name]), forms.split('|'), code)}`,
  );

// The text of a dictionary { ru, en } in a language; a messages table with {name} marks gets its values from params.
export const pick = (texts, code, params = {}) => fillText(texts[normalizeLanguage(code)], params, code);

// Dates and numbers for the user go through Intl with the language of the page, in the time zone of the user.
export const formatDateTime = (ms, code) => new Intl.DateTimeFormat(normalizeLanguage(code), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ms));
export const formatClock = (ms, code) => new Intl.DateTimeFormat(normalizeLanguage(code), { timeStyle: 'short' }).format(new Date(ms));
export const formatTime = (ms, code) => new Intl.DateTimeFormat(normalizeLanguage(code), { timeStyle: 'medium' }).format(new Date(ms));
export const formatNumber = (value, code, options) => new Intl.NumberFormat(normalizeLanguage(code), options).format(value);
