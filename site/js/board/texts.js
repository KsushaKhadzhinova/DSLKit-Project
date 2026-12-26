import { pick } from '../utils/lang.js';

// The words of the board page, ru and en, and the refusals of the project store.
// What the store answers when it refuses a save, and the message for it.
export const REFUSALS = new Map(
  /** @type {[unknown, string][]} */ ([
    ['full', 'full'],
    [null, 'limit'],
    [false, 'storage'],
    [undefined, 'gone'],
  ]),
);

export const TEXTS = {
  types: {
    sticky: { ru: 'Стикер', en: 'Sticky note' },
    text: { ru: 'Текст', en: 'Text' },
    rect: { ru: 'Прямоугольник', en: 'Rectangle' },
    ellipse: { ru: 'Эллипс', en: 'Ellipse' },
    diamond: { ru: 'Ромб', en: 'Diamond' },
    diagram: { ru: 'Диаграмма', en: 'Diagram' },
  },
  insertAsk: { ru: 'Вставить диаграмму на доску. Откуда взять?', en: 'Insert a diagram on the board. Where from?' },
  fromProject: { ru: 'Из проекта', en: 'From a project' },
  fromCode: { ru: 'Из кода', en: 'From code' },
  pickProject: { ru: 'Какой проект вставить?', en: 'Which project to insert?' },
  codeAsk: { ru: 'Код диаграммы (первая строка: diagram <нотация>)', en: 'Diagram code (first line: diagram <notation>)' },
  noProjects: {
    ru: 'Нет проектов с диаграммой. Создайте её в редакторе или вставьте код.',
    en: 'No projects with a diagram. Create one in the editor or insert code.',
  },
  badCode: { ru: 'Диаграмму не удалось нарисовать: проверьте код.', en: 'The diagram could not be drawn: check the code.' },
  editLabel: { ru: 'Текст объекта', en: 'Text of the item' },
  saved: { ru: 'Сохранено', en: 'Saved' },
  unreadable: {
    ru: 'Доску не удалось прочитать (повреждена или из более новой версии). Она открыта только для просмотра и не будет перезаписана.',
    en: 'The board could not be read (damaged or from a newer version). It is open read only and will not be overwritten.',
  },
  notFound: { ru: 'Доска не найдена, открыта новая.', en: 'The board is not found, a new one is open.' },
  limit: {
    ru: 'Лимит беты: 20 новых диаграмм и досок в день. Доска не сохранена.',
    en: 'Beta limit: 20 new diagrams and boards a day. The board is not saved.',
  },
  storage: {
    ru: 'Не сохранено: хранилище браузера переполнено или отключено.',
    en: 'Not saved: the browser storage is full or off.',
  },
  full: {
    ru: 'Не сохранено: в хранилище уже 200 проектов (корзина тоже считается).',
    en: 'Not saved: the store already holds 200 projects (the trash counts too).',
  },
  gone: { ru: 'Эта доска в корзине или удалена. Правка не сохранена.', en: 'This board is in the trash or deleted. The change is not saved.' },
  tooBig: { ru: 'Не сохранено: доска больше 2 000 000 знаков.', en: 'Not saved: the board is over 2,000,000 characters.' },
  tooMany: { ru: 'На доске слишком много объектов.', en: 'The board holds too many items.' },
  conflict: {
    ru: 'Доска изменена в другой вкладке или на другом устройстве. Что оставить?',
    en: 'The board was changed in another tab or on another device. What should stay?',
  },
  serverGone: {
    ru: 'Эта доска удалена на другом устройстве. Ваши правки не отправлены.',
    en: 'This board was deleted on another device. Your changes were not sent.',
  },
  mine: { ru: 'Оставить мою', en: 'Keep mine' },
  theirs: { ru: 'Взять другую', en: 'Take the other one' },
  revive: { ru: 'Восстановить с моими правками', en: 'Restore with my changes' },
  leave: { ru: 'Не отправлять', en: 'Do not send' },
};

// The question of a conflict (or of a board deleted elsewhere) and its answers, for the dialog: [text, options].
export const question = (gone, lang) => [
  pick(gone ? TEXTS.serverGone : TEXTS.conflict, lang),
  gone
    ? [
        { label: pick(TEXTS.revive, lang), value: 'revive' },
        { label: pick(TEXTS.leave, lang), value: 'leave' },
      ]
    : [
        { label: pick(TEXTS.mine, lang), value: 'mine' },
        { label: pick(TEXTS.theirs, lang), value: 'theirs' },
      ],
];
