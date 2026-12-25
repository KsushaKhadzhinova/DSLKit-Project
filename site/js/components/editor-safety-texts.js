// What the editor says about drafts, conflicts and other devices, and to a guest.
export const SAFETY = {
  gone: {
    trashed: {
      ru: 'Этот проект перенесён в корзину на другом устройстве. Ваши правки не отправлены.',
      en: 'This project was moved to the trash on another device. Your changes were not sent.',
    },
    deleted: {
      ru: 'Этот проект удалён насовсем на другом устройстве. Ваши правки не отправлены.',
      en: 'This project was deleted for good on another device. Your changes were not sent.',
    },
  },
  goneKeep: {
    trashed: { ru: 'Восстановить проект с моими правками', en: 'Restore the project with my changes' },
    deleted: { ru: 'Сохранить как новый проект', en: 'Save as a new project' },
  },
  goneLeave: { ru: 'Не отправлять (текст остаётся в редакторе)', en: 'Do not send (the text stays in the editor)' },
  goneFailed: { ru: 'Не удалось отправить проект. Текст остался в редакторе.', en: 'The project could not be sent. The text stays in the editor.' },
  full: {
    ru: 'Не сохранено: в хранилище уже 200 проектов (корзина тоже считается). Удалите ненужные проекты или очистите корзину; ничего не удалено автоматически.',
    en: 'Not saved: the store already holds 200 projects (the trash counts too). Delete projects you do not need or empty the trash; nothing was deleted automatically.',
  },
  draftKept: { ru: 'Черновик сохранён в браузере', en: 'Draft kept in the browser' },
  draftEvicted: {
    ru: 'Черновиков больше 30: самый старый удалён.',
    en: 'More than 30 drafts: the oldest one was removed.',
  },
  draftLost: {
    ru: 'Черновик не сохранён: хранилище браузера переполнено или отключено. Текст остался в редакторе, скопируйте его или экспортируйте.',
    en: 'The draft is not kept: the browser storage is full or off. The text stays in the editor, copy it or export it.',
  },
  draftOlder: {
    ru: 'Найден несохранённый черновик от {time}. Восстановить его? Текст в редакторе будет заменён.',
    en: 'An unsaved draft from {time} is found. Restore it? The text in the editor will be replaced.',
  },
  draftNewer: {
    ru: 'Найден несохранённый черновик от {time}, но проект сохранён позже (в другой вкладке). Восстановить черновик? Более новый сохранённый текст будет заменён.',
    en: 'An unsaved draft from {time} is found, but the project was saved later (in another tab). Restore the draft? The newer saved text will be replaced.',
  },
  download: { ru: 'Скачать код', en: 'Download the code' },
  restore: { ru: 'Восстановить черновик', en: 'Restore the draft' },
  discard: { ru: 'Удалить черновик', en: 'Discard the draft' },
  shared: {
    ru: 'Открыть диаграмму из ссылки? Несохранённый черновик от {time} будет удалён.',
    en: 'Open the diagram of the link? The unsaved draft from {time} will be deleted.',
  },
  openShared: { ru: 'Открыть из ссылки', en: 'Open the link' },
  keepDraft: { ru: 'Оставить черновик', en: 'Keep my draft' },
  conflict: {
    ru: 'Проект изменён в другой вкладке или окне. Что сделать с вашим текстом?',
    en: 'The project was changed in another tab or window. What should happen to your text?',
  },
  templateConflict: {
    ru: 'Шаблон изменён в другой вкладке или окне. Что сделать с вашим текстом?',
    en: 'The template was changed in another tab or window. What should happen to your text?',
  },
  diffTitle: { ru: 'Отличается название: «{theirs}» вместо «{mine}».', en: 'The title differs: "{theirs}" instead of "{mine}".' },
  diffSource: { ru: 'Отличается текст диаграммы.', en: 'The diagram text differs.' },
  diffNotation: { ru: 'Отличается нотация.', en: 'The notation differs.' },
  mine: { ru: 'Оставить мой', en: 'Keep mine' },
  theirs: { ru: 'Взять чужой', en: 'Take theirs' },
  copy: { ru: 'Сохранить копией', en: 'Save a copy' },
  copySuffix: { ru: ' (копия)', en: ' (copy)' },
  volatile: {
    ru: 'Хранилище браузера отключено (приватный режим?): проекты живут только до закрытия вкладки. Экспортируйте работу.',
    en: 'The browser storage is off (private mode?): projects live only until the tab is closed. Export your work.',
  },
};
export const GUEST = {
  hint: {
    ru: 'Сохранено только в этом браузере. Создайте аккаунт, и эти проекты перейдут в него.',
    en: 'Saved in this browser only. Create an account and these projects move into it.',
  },
  link: { ru: 'Создать аккаунт', en: 'Create an account' },
};
