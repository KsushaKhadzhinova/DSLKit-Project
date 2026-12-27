const TEXTS = {
  usage: {
    en: `dslkit (not published)

Usage:
  dslkit check <file> [--standard] [--json] [--lang ru|en]
  dslkit render <file> --format svg|mermaid|plantuml|drawio [-o <out>] [--lang ru|en]
  dslkit notations [--lang ru|en]
  dslkit --help | --version

Exit codes: 0 ok, 1 the diagram has errors, 2 wrong usage or unreadable file.`,
    ru: `dslkit (не опубликован)

Использование:
  dslkit check <файл> [--standard] [--json] [--lang ru|en]
  dslkit render <файл> --format svg|mermaid|plantuml|drawio [-o <выход>] [--lang ru|en]
  dslkit notations [--lang ru|en]
  dslkit --help | --version

Коды выхода: 0 успех, 1 в диаграмме есть ошибки, 2 неверный вызов или файл не читается.`,
  },
  unknownCommand: { en: 'Unknown command: {name}', ru: 'Неизвестная команда: {name}' },
  unknownOption: { en: 'Unknown option: {name}', ru: 'Неизвестная опция: {name}' },
  missingValue: { en: 'The option {name} needs a value', ru: 'Опции {name} нужно значение' },
  missingFile: { en: 'The file is not given', ru: 'Файл не указан' },
  unreadable: { en: 'Cannot read {name}', ru: 'Не удаётся прочитать {name}' },
  unwritable: { en: 'Cannot write {name}', ru: 'Не удаётся записать {name}' },
  badFormat: { en: 'Unknown format: {name} (svg, mermaid, plantuml, drawio)', ru: 'Неизвестный формат: {name} (svg, mermaid, plantuml, drawio)' },
  noFormat: { en: 'The format is not given: --format svg|mermaid|plantuml|drawio', ru: 'Формат не указан: --format svg|mermaid|plantuml|drawio' },
  formatUnsupported: { en: 'The notation {name} cannot be exported to {format}', ru: 'Нотация {name} не экспортируется в {format}' },
  badVersion: { en: 'Unsupported DSL version: {name}', ru: 'Неподдерживаемая версия DSL: {name}' },
  ok: { en: 'OK: {name} (DSL version {version}), no errors', ru: 'OK: {name} (версия DSL {version}), ошибок нет' },
  summary: { en: '{errors} error(s), {warnings} warning(s)', ru: 'Ошибок: {errors}, предупреждений: {warnings}' },
  notRendered: { en: 'Not rendered: the diagram has errors', ru: 'Не построено: в диаграмме есть ошибки' },
};

export const text = (key, lang, params = {}) => TEXTS[key][lang === 'ru' ? 'ru' : 'en'].replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? ''));
