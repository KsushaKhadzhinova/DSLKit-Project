// An error page carries both languages for visitors without scripts. With scripts only the language of the visitor stays:
// the English part of the site by its address, otherwise the first language of the browser.
export const initErrorLanguage = ({ root = globalThis.document } = {}) => {
  const sections = root?.querySelectorAll('section.error[lang]');
  if (!sections?.length) return null;
  const view = root.defaultView;
  const english = view.location.pathname.startsWith('/en/') || !/^(ru|be|uk|kk)/i.test(view.navigator.language);
  const language = english ? 'en' : 'ru';
  sections.forEach((section) => {
    section.toggleAttribute('hidden', !section.matches(`[lang="${language}"]`));
  });
  root.documentElement.setAttribute('lang', language);
  return language;
};

initErrorLanguage();
