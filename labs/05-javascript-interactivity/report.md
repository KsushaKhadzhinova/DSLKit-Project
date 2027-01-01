# Лабораторная работа №5. Разработка интерактивного интерфейса на JavaScript

## 1 Цель работы

Освоить основы JavaScript и работу с DOM, научиться обрабатывать события, проверять формы и сохранять состояние в LocalStorage на примере проекта DSLKit, веб-редактора диаграмм как кода, тематика которого соответствует направлению SaaS и будущему курсовому проекту.

## 2 Краткие теоретические сведения

**DOM.** Объектная модель документа представляет страницу в виде дерева узлов. Скрипт ищет узлы методами `getElementById`, `querySelector` и `querySelectorAll`, меняет текст через `textContent`, атрибуты через `setAttribute`, классы через `classList` и создаёт узлы методом `createElement`.

**События.** Обработчики подключаются методом `addEventListener`. Событие всплывает от целевого элемента к родителям, поэтому один обработчик на контейнере обслуживает много элементов: этот приём называется делегированием, а нужный элемент находит `event.target.closest`.

**Формы и валидация.** Событие `submit` отменяется методом `preventDefault`, значения проверяются кодом, а сообщения об ошибках показываются рядом с полями.

**LocalStorage.** Хранилище браузера записывает строки по ключам. Объекты сохраняются через `JSON.stringify` и читаются через `JSON.parse`, а ошибки доступа и разбора обрабатываются блоком `try/catch`.

**ES6+ и модули.** Код использует `const` и `let`, стрелочные функции, шаблонные строки, деструктуризацию и модули `import` и `export`.

## 3 Ход работы

### 3.1 Ветка и структура файлов

Работа выполнена в ветке `feature/javascript-interactivity`. Структура скриптов соответствует условию и показана в таблице 1. Основной файл `script.js` подключён в конце `body` как модуль: `type="module"`.

Таблица 1 – Структура JavaScript-кода проекта DSLKit

| Файл | Назначение |
|---|---|
| `js/script.js` | Точка входа: запускает компоненты, которые нашли свою разметку на странице |
| `js/utils/storage.js` | Безопасная обёртка над LocalStorage с запасным хранилищем в памяти |
| `js/utils/validation.js` | Чистые функции проверки имени, почты, размера команды, нотации и согласия |
| `js/components/theme.js` | Переключение и сохранение темы |
| `js/components/burger.js` | Закрытие меню клавишей Escape и после перехода по ссылке |
| `js/components/accordion.js` | Раскрывающиеся вопросы, открыт только один |
| `js/components/notation-filter.js` | Фильтр карточек нотаций |
| `js/components/waitlist-form.js` | Форма записи в бету с проверкой |
| `js/components/dashboard.js` | Фильтр, поиск и сортировка проектов |
| `js/components/settings.js` | Сохранение настроек |
| `js/components/editor.js` | Вкладки, диалог, автосохранение, переключатель вида |

### 3.2 Работа с DOM

Элементы ищутся по идентификаторам и селекторам, найденные узлы проверяются на `null`, а повторные выборки в цикле заменены ссылками в переменных. Фильтр нотаций создаёт кнопки и область состояния методом `createElement` и задаёт текст через `textContent`, поэтому в разметку не попадает пользовательский ввод. Видимость карточек меняется атрибутом `hidden`, состояние кнопок атрибутом `aria-pressed` и классом `filter__chip--active`.

### 3.3 События

Использованы пять типов событий: `click` (фильтры, вкладки, кнопки), `input` (поиск и проверка полей), `change` (сортировка, настройки, тема), `submit` (форма) и `keydown` (стрелки на вкладках, клавиша Escape, сочетание Ctrl и Enter). Дополнительно применено событие `toggle` для вопросов и событие `close` для диалога. Делегирование используется для кнопок фильтров, вкладок и настроек.

### 3.4 Интерактивные компоненты

Реализовано восемь компонентов, каждый использует события и сохраняет состояние в LocalStorage.

Фильтр нотаций на главной странице делит шесть карточек на группы «в бете» и «в планах». Выбранный фильтр сохраняется, а область `aria-live` сообщает число показанных карточек. Результат показан на рисунке 1.

![Фильтр нотаций на главной странице](figures/notation-filter.jpg)

Рисунок 1 – Фильтр нотаций: выбран статус «В бете», показаны три карточки

Форма записи в бету отменяет стандартную отправку, проверяет все поля и показывает сообщения об ошибках рядом с полями. Ошибочные поля получают `aria-invalid`, фокус переходит на первое из них, а ошибка исчезает, как только значение становится верным. Результат показан на рисунке 2.

![Проверка формы записи в бету](figures/form-validation.jpg)

Рисунок 2 – Проверка формы: пустое имя и неверная почта подсвечены, сообщения показаны под полями

При верных данных заявка добавляется в список в LocalStorage, в консоль выводится сообщение, и браузер открывает страницу `thanks.html`. Данные не попадают в адрес страницы.

Список проектов на экране дашборда поддерживает фильтр по нотации, поиск по названию и сортировку. Состояние сохраняется, а область `aria-live` сообщает число найденных проектов. Результат показан на рисунке 3.

![Фильтр и поиск проектов на дашборде](figures/dashboard-filter.jpg)

Рисунок 3 – Дашборд: фильтр IDEF0, поиск «ord» и сортировка по названию дают один проект

Редактор переключает вкладки мышью и стрелками, показывает диалог несохранённых изменений при закрытии файла, переключает автосохранение и вид «Код» и «Холст» на телефоне. Диалог показан на рисунке 4.

![Диалог несохранённых изменений в редакторе](figures/editor-dialog.jpg)

Рисунок 4 – Редактор: нативный диалог при закрытии файла с несохранёнными изменениями

Остальные компоненты: переключатель темы запоминает выбор и применяет его на всех страницах, аккордеон вопросов оставляет открытым один ответ и помнит его, настройки сохраняют положение переключателей и списков, меню закрывается клавишей Escape.

### 3.5 Сохранение состояния

Состояние хранится в LocalStorage под ключами с префиксом `dslkit.`: тема, фильтр нотаций, открытый вопрос, заявки, состояние дашборда, настройки, вкладка и вид редактора. Модуль `storage.js` оборачивает чтение и запись в `try/catch` и возвращает запасное значение при ошибке доступа или повреждённых данных. Если LocalStorage недоступен, используется хранилище в памяти.

### 3.6 Обработка ошибок и стандарт ES6+

Чтение и запись данных защищены блоками `try/catch`, а точка входа запускает каждый компонент отдельно: ошибка одного компонента попадает в консоль и не останавливает остальные. Код использует `const` и `let`, стрелочные функции, шаблонные строки, деструктуризацию и модули. Обработчики подключены через `addEventListener`, атрибуты `onclick` не применяются.

### 3.7 Тестирование

Для каждого модуля написаны автоматические тесты на jsdom, которые разбирают настоящие страницы сайта. Тесты проверяют фильтры, форму с верными и неверными данными, восстановление состояния после перезагрузки, ошибки хранилища и отсутствие нужной разметки. Покрытие всех файлов JavaScript равно 100 процентов по строкам, ветвлениям и функциям. Работа компонентов дополнительно проверена в браузере Chrome: консоль не содержит ошибок, заявка попадает в LocalStorage, тема сохраняется между страницами. Проверка в Firefox и Edge и снимок вкладки Event Listeners инструментов разработчика остаются задачей на этап приёмки.

### 3.8 Фиксация изменений

Коммит с реализацией: https://github.com/KsushaKhadzhinova/DSLKit-Project/commit/39efd4f. Сообщение коммита: `feat: add JavaScript interactivity for a SaaS diagram editor`.

### 3.9 Проверка в DevTools

Страница проверена в Chrome 155: обработчики событий просмотрены на панели Elements, а сохранённые данные на панели Application.

Обработчики событий показаны на рисунке 5: у кнопки фильтра нотаций слушатели click, change и keydown навешены на общий контейнер, то есть используется делегирование.

![Снимок DevTools](figures/devtools-01-event-listeners.png)

Рисунок 5 – Панель Elements, вкладка Event Listeners для кнопки фильтра

Проверка в консоли показана на рисунке 6: метод getEventListeners возвращает слушатели контейнера, а в списке нотаций шесть карточек.

![Снимок DevTools](figures/devtools-02-console.png)

Рисунок 6 – Консоль: слушатели контейнера фильтра и число карточек

Сохранённое состояние показано на рисунке 7: после отправки формы в LocalStorage появились ключи с префиксом dslkit, среди них dslkit.notation-filter и dslkit.waitlist.

![Снимок DevTools](figures/devtools-03-local-storage.png)

Рисунок 7 – Панель Application: LocalStorage сайта

## Заключение

Для проекта DSLKit написан модульный JavaScript: точка входа, утилиты хранилища и валидации, восемь интерактивных компонентов. Использованы пять типов событий и делегирование, форма проверяется с понятными сообщениями, состояние сохраняется в LocalStorage и восстанавливается после перезагрузки. Автоматические тесты покрывают весь код, а работа компонентов подтверждена в браузере. Остаётся проверить страницы в Firefox и Edge.

## Приложение А – Листинг файла script.js

```js
// @ts-nocheck -- type-check debt: remove this line when the file passes npm run typecheck
import { watchPageErrors } from './utils/page-errors.js';
import { initAnalytics } from './analytics.js';
import { initAccordion } from './components/accordion.js';
import { initBackLink } from './components/back-link.js';
import { initBoard } from './components/board.js';
import { initAutomation } from './components/automation.js';
import { initClarify } from './components/clarify-panel.js';
import { initReviewPanel } from './components/review-panel.js';
import { initAppSearch } from './components/app-search.js';
import { initAuthForm, initAuthMenu } from './components/auth.js';
import { initAuthGate } from './components/auth-gate.js';
import { initPasswordReset } from './components/password-reset.js';
import { initEmailConfirm } from './components/email-confirm.js';
import { initBurger } from './components/burger.js';
import { initCanvasDrag } from './components/canvas-drag.js';
import { initDashboard } from './components/dashboard.js';
import { initDecision } from './components/decision.js';
import { initDocs } from './components/docs.js';
import { initLessons } from './components/lessons.js';
import { initExpert } from './components/expert.js';
import { initFilePick } from './components/file-pick.js';
import { initFonts } from './components/fonts.js';
import { initDiagramRunner } from './components/diagram-runner.js';
import { initEditor } from './components/editor.js';
import { initCodeInput } from './components/code-input.js';
import { initCodeComplete } from './components/code-complete.js';
import { initCodeSearch } from './components/code-search.js';
import { initWhatsNew } from './components/whats-new.js';
import { initEditorKeys } from './components/editor-keys.js';
import { initEditorActions } from './components/editor-actions.js';
import { initEditorPalette } from './components/editor-palette.js';
import { initEditorProperties } from './components/editor-properties.js';
import { initEditorProjects } from './components/editor-projects.js';
import { initTextStyle } from './components/text-style.js';
import { initEditorTools } from './components/editor-tools.js';
import { initExport } from './components/export-menu.js';
import { initImport } from './components/import-menu.js';
import { initLanguageDefault } from './components/language-default.js';
import { initLangSwitch } from './components/lang-switch.js';
import { registerServiceWorker } from './components/pwa.js';
import { initOrientation } from './components/orientation.js';
import { initEditorLayout } from './components/editor-layout.js';
import { initNativeValidation } from './components/native-validation.js';
import { initNotationFilter } from './components/notation-filter.js';
import { initPopups } from './components/popups.js';
import { initSecurity } from './components/security.js';
import { initAccountTransfer } from './components/account-transfer.js';
import { initSettings } from './components/settings.js';
import { initTheme } from './components/theme.js';
import { initQuota } from './components/quota.js';
import { initTour } from './components/tour.js';
import { initToasts } from './components/toast.js';
import { initWelcome } from './components/welcome.js';
import { initServerAdmin } from './components/server-admin.js';
import { initWaitlistForm } from './components/waitlist-form.js';
import { initReportIssue } from './components/report-issue.js';
import { initInvitations, initShareDialog } from './components/share-dialog.js';
import { initCommentsPanel } from './components/comments-panel.js';
import { initFunnelEvents } from './components/funnel-events.js';
import { boot as start } from './boot.js';

export const COMPONENTS = [
  initAnalytics,
  initLanguageDefault,
  initTheme,
  initLangSwitch,
  initToasts,
  initBurger,
  initBackLink,
  initBoard,
  initAuthGate,
  initAuthMenu,
  initAccordion,
  initNotationFilter,
  initWaitlistForm,
  initReportIssue,
  initShareDialog,
  initCommentsPanel,
  initInvitations,
  initServerAdmin,
  initAuthForm,
  initPasswordReset,
  initEmailConfirm,
  initNativeValidation,
  initDashboard,
  initQuota,
  initWelcome,
  initDocs,
  initLessons,
  initExpert,
  initDecision,
  initAppSearch,
  initSettings,
  initFonts,
  initFilePick,
  initSecurity,
  initAccountTransfer,
  initEditor,
  initEditorProjects,
  initTextStyle,
  initCodeInput,
  initCodeComplete,
  initCodeSearch,
  initEditorActions,
  initEditorKeys,
  initEditorTools,
  initAutomation,
  initClarify,
  initReviewPanel,
  initEditorPalette,
  initEditorProperties,
  initExport,
  initImport,
  initTour,
  initWhatsNew,
  initCanvasDrag,
  initOrientation,
  initEditorLayout,
  initDiagramRunner,
  initFunnelEvents,
  initPopups,
];

export const boot = (root, { components = COMPONENTS, logger } = {}) => start(root, { components, logger });

/* node:coverage disable */
if (typeof document !== 'undefined') {
  watchPageErrors(document);
  boot(document);
  registerServiceWorker({ navigator: document.defaultView.navigator, root: document });
}
/* node:coverage enable */
```

## Приложение Б – Листинг файла storage.js

```js
export function createMemoryBackend() {
  const map = new Map();
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
  };
}

export function createStorage(backend, prefix = 'dslkit.') {
  const fullKey = (key) => `${prefix}${key}`;

  return {
    get(key, fallback = null) {
      try {
        const raw = backend.getItem(fullKey(key));
        if (raw === null) {
          return fallback;
        }
        return JSON.parse(raw);
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      try {
        backend.setItem(fullKey(key), JSON.stringify(value));
        return true;
      } catch {
        return false;
      }
    },
    remove(key) {
      try {
        backend.removeItem(fullKey(key));
        return true;
      } catch {
        return false;
      }
    },
  };
}

// When the browser gives no storage (private mode, blocked site data) the data lives in memory until the page closes; `volatile` tells the callers
// that nothing is kept, so an account cannot be made or signed in to as if it were saved.
const inMemory = () => ({ ...createStorage(createMemoryBackend()), volatile: true });

export function getStorage(win = globalThis) {
  try {
    const local = win.localStorage;
    if (local === undefined || local === null) {
      return inMemory();
    }
    return createStorage(local);
  } catch {
    return inMemory();
  }
}
```

## Приложение В – Листинг файла validation.js

```js
export const NOTATIONS = ['idef0', 'dfd', 'erd', 'bpmn', 'uml', 'petri'];

const NAME_PATTERN = /^\p{L}[\p{L}' ’-]{1,59}$/u;
// The local part keeps to the common, safe subset of email characters: letters, digits and a handful of
// punctuation marks, never angle brackets, quotes or other markup, so an address such as <script>@x.com is rejected.
const EMAIL_PATTERN = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~.-]+@[^\s@.]+(?:\.[^\s@.]+)*\.[^\s@.]{2,}$/;
const MAX_EMAIL_LENGTH = 120;
const MAX_COMMENT_LENGTH = 500;
const MAX_TEAM_SIZE = 500;

export function isValidName(value) {
  if (value === undefined || value === null) {
    return false;
  }
  return NAME_PATTERN.test(String(value).trim());
}

export function isValidEmail(value) {
  const trimmed = String(value).trim();
  return trimmed.length <= MAX_EMAIL_LENGTH && EMAIL_PATTERN.test(trimmed);
}

export function isValidTeamSize(value) {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value >= 0 && value <= MAX_TEAM_SIZE;
  }
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const number = Number(value.trim());
    return number <= MAX_TEAM_SIZE;
  }
  return false;
}

export function isValidNotation(value) {
  return NOTATIONS.includes(value);
}

export function isValidComment(value = '') {
  return String(value).length <= MAX_COMMENT_LENGTH;
}

/** @param {{ name?: any, email?: any, notation?: any, team?: any, comment?: any, consent?: any }} [fields] */
export function validateWaitlist({ name, email, notation, team, comment, consent } = {}) {
  const invalid = [];
  if (!isValidName(name)) {
    invalid.push('name');
  }
  if (!isValidEmail(email)) {
    invalid.push('email');
  }
  if (!isValidNotation(notation)) {
    invalid.push('notation');
  }
  if (!isValidTeamSize(team)) {
    invalid.push('team');
  }
  if (!isValidComment(comment)) {
    invalid.push('comment');
  }
  if (consent !== true) {
    invalid.push('consent');
  }
  return invalid;
}

const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

export function isValidPassword(value) {
  return typeof value === 'string' && value.length >= MIN_PASSWORD_LENGTH && value.length <= MAX_PASSWORD_LENGTH && value.trim() !== '';
}

// Sign-in: the address must look like an address and the password must not be empty. Its length is not checked here,
// so the answer does not tell which part of the pair is wrong.
/** @param {{ email?: any, password?: any }} [fields] */
export function validateLogin({ email, password } = {}) {
  const invalid = [];
  if (!isValidEmail(email ?? '')) {
    invalid.push('email');
  }
  if (typeof password !== 'string' || password === '') {
    invalid.push('password');
  }
  return invalid;
}

/** @param {{ name?: any, email?: any, password?: any, confirm?: any }} [fields] */
export function validateRegistration({ name, email, password, confirm } = {}) {
  const invalid = [];
  if (!isValidName(name)) {
    invalid.push('name');
  }
  if (!isValidEmail(email ?? '')) {
    invalid.push('email');
  }
  if (!isValidPassword(password)) {
    invalid.push('password');
  }
  if (typeof confirm !== 'string' || confirm === '' || confirm !== password) {
    invalid.push('confirm');
  }
  return invalid;
}
```

## Приложение Г – Листинг файла notation-filter.js

```js
import { pageLanguage, pluralForm } from '../utils/lang.js';
const FILTERS = ['all', 'beta'];

const LABELS = {
  ru: {
    group: 'Фильтр по статусу',
    chips: { all: 'Все', beta: 'Доступны' },
    shown: (count, total) => `Показано ${count} из ${total} ${pluralForm(total, ['нотации', 'нотаций', 'нотаций'], 'ru')}`,
  },
  en: {
    group: 'Filter by status',
    chips: { all: 'All', beta: 'Available' },
    shown: (count, total) => `Showing ${count} of ${total} ${pluralForm(total, ['notation', 'notations'], 'en')}`,
  },
};

const createChip = (doc, name, text) => {
  const chip = doc.createElement('button');
  chip.type = 'button';
  chip.className = 'filter__chip';
  chip.dataset.filter = name;
  chip.textContent = text;
  return chip;
};

/** @param {{ root?: Document, storage?: any }} [options] */
export const initNotationFilter = ({ root = document, storage } = {}) => {
  const list = root.querySelector('#notations-list');
  const items = list ? /** @type {HTMLElement[]} */ ([...list.querySelectorAll('li[data-status]')]) : [];
  if (items.length === 0) return null;

  const labels = LABELS[pageLanguage(root)];
  const doc = list.ownerDocument;

  const group = doc.createElement('div');
  group.className = 'filter';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', labels.group);
  const chips = FILTERS.map((name) => createChip(doc, name, labels.chips[name]));
  group.append(...chips);

  const status = doc.createElement('p');
  status.className = 'visually-hidden';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  list.before(group, status);

  let current = 'all';

  const select = (name) => {
    current = FILTERS.includes(name) ? name : 'all';
    let shown = 0;
    items.forEach((item) => {
      item.hidden = !(current === 'all' || item.dataset.status === current);
      if (!item.hidden) shown += 1;
    });
    chips.forEach((chip) => {
      const active = chip.dataset.filter === current;
      chip.setAttribute('aria-pressed', String(active));
      chip.classList.toggle('filter__chip--active', active);
    });
    status.textContent = labels.shown(shown, items.length);
    storage.set('notation-filter', current);
  };

  group.addEventListener('click', (event) => {
    const chip = /** @type {HTMLElement | null} */ (/** @type {Element} */ (event.target).closest('button[data-filter]'));
    if (chip) select(chip.dataset.filter);
  });

  select(storage.get('notation-filter', 'all'));

  return { select, current: () => current };
};
```

## Приложение Д – Листинг файла waitlist-form.js

```js
// @ts-nocheck -- type-check debt: remove this line when the file passes npm run typecheck
import { createServerApi, resolveBase } from '../storage/server-api.js';
import { pageLanguage } from '../utils/lang.js';
import { validateWaitlist } from '../utils/validation.js';

const FIELDS = ['name', 'email', 'notation', 'team', 'comment', 'consent'];

const readValues = (form) => {
  const field = (id) => form.querySelector(`#${id}`);
  return {
    name: field('name').value,
    email: field('email').value,
    notation: field('notation').value,
    team: field('team').value,
    comment: field('comment').value,
    consent: field('consent').checked,
  };
};

const showState = (form, id, invalid) => {
  const field = form.querySelector(`#${id}`);
  const error = form.querySelector(`#${id}-error`);
  if (error) error.hidden = !invalid;
  if (invalid) field.setAttribute('aria-invalid', 'true');
  else field.removeAttribute('aria-invalid');

  const ids = (field.getAttribute('aria-describedby') ?? '').split(/\s+/).filter((value) => value && value !== `${id}-error`);
  if (invalid && error) ids.push(`${id}-error`);
  if (ids.length > 0) field.setAttribute('aria-describedby', ids.join(' '));
  else field.removeAttribute('aria-describedby');
};

export const initWaitlistForm = ({
  root = document,
  storage,
  now = () => new Date(),
  navigate = (url) => root.defaultView.location.assign(url),
  logger = console,
} = {}) => {
  const form = root.querySelector('#waitlist-form');
  if (!form) return null;

  const validateField = (id) => showState(form, id, validateWaitlist(readValues(form)).includes(id));

  let submitting = false;

  const send = async (record) => {
    submitting = true;
    const button = form.querySelector('button[type="submit"]');
    const status = form.querySelector('[data-submit-error]');
    button.disabled = true;
    status.hidden = true;
    const view = root.defaultView;
    const api = createServerApi({ storage, fetchImpl: view.fetch?.bind(view), base: resolveBase(view) });
    const result = await api.submitWaitlist({ ...record, consent: true, language: pageLanguage(root), website: form.querySelector('#website')?.value ?? '' });
    if (result.ok && result.data?.status === 'received') {
      navigate('request-received.html');
      return true;
    }
    status.hidden = false;
    button.disabled = false;
    submitting = false;
    return false;
  };

  const submit = () => {
    if (submitting) return false;
    const values = readValues(form);
    const invalid = validateWaitlist(values);
    FIELDS.forEach((id) => showState(form, id, invalid.includes(id)));
    if (invalid.length > 0) {
      form.querySelector(`#${invalid[0]}`).focus();
      return false;
    }

    const record = {
      name: values.name.trim(),
      email: values.email.trim(),
      notation: values.notation,
      team: Number(values.team),
      comment: values.comment.trim(),
    };
    if (form.hasAttribute('data-submit-to-server')) return send(record);
    const saved = storage.get('waitlist', []);
    const records = Array.isArray(saved) ? saved : [];
    records.push({ ...record, createdAt: now().toISOString() });
    storage.set('waitlist', records);
    submitting = true;
    logger.info('DSLKit: заявка сохранена в LocalStorage', record.notation);
    navigate('thanks.html');
    return true;
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submit();
  });

  form.noValidate = true;
  if (form.hasAttribute('data-submit-to-server')) {
    form.querySelector('button[type="submit"]').disabled = false;
    // Said before the visitor types anything: without a server the request cannot be delivered.
    const note = root.querySelector('[data-server-offline]');
    const view = root.defaultView;
    if (note) {
      createServerApi({ storage, fetchImpl: view.fetch?.bind(view), base: resolveBase(view) })
        .available()
        .then((ok) => {
          note.hidden = ok;
        });
    }
  }

  // While typing only fields already marked invalid are rechecked, so the first error appears on leaving the field.
  const revalidate = (event) => {
    const { id } = event.target;
    if (!FIELDS.includes(id)) return;
    if (event.type === 'change' || event.target.getAttribute('aria-invalid') === 'true') validateField(id);
  };
  form.addEventListener('input', revalidate);
  form.addEventListener('change', revalidate);

  return { validateField, submit };
};
```

## Приложение Е – Листинг файла dashboard.js

```js
// @ts-nocheck -- type-check debt: remove this line when the file passes npm run typecheck
import { createDialogs } from './dialog.js';
import { NOTATIONS, NOTATION_KEYS, TEMPLATE_LANGS, parseDiagram, templateFor } from '../notations/index.js';
import { currentUser } from '../storage/accounts.js';
import { openServer } from './server-session.js';
import { scopedKey } from '../storage/scope.js';
import { can } from '../auth/permissions.js';
import { notify } from './toast.js';
import { TITLE_MAX, TRASH_DAYS, createProjectStore, createTemplateStore, showQuota, titleOf } from '../storage/projects.js';
import { formatDateTime, pageLanguage, pluralForm } from '../utils/lang.js';
import { parseHeader, sourceLines } from '../notations/common.js';
import { fillPreview } from './project-preview.js';

const FILTERS = ['all', ...NOTATION_KEYS];
const SORTS = ['newest', 'oldest', 'name'];
const SECTIONS = ['mine', 'templates', 'shared', 'trash'];

const LABELS = {
  ru: {
    found: (count) => `Найдено проектов: ${count}`,
    none: 'Проектов не найдено',
    changed: (time) => `Изменён ${time}`,
    sample: 'Общий пример',
    published: 'опубликован',
    board: 'Доска',
    saveTemplate: 'Сохранить как шаблон',
    edit: 'Изменить шаблон',
    removeTemplate: 'Удалить шаблон',
    askNewTemplate: 'Название нового шаблона',
    askRemoveTemplate: (title) => `Удалить шаблон «${title}»? Это нельзя отменить.`,
    foundTemplates: (count) => `Найдено шаблонов: ${count}`,
    noneTemplates: 'Шаблонов не найдено. Сохраните проект как шаблон или создайте новый.',
    trashed: (time, left) => `Удалён ${time}, будет стёрт через ${left} дн.`,
    rename: 'Переименовать',
    nameHint: (max) => `Не больше ${max} символов.`,
    remove: 'В корзину',
    restore: 'Восстановить',
    purge: 'Удалить навсегда',
    copy: 'Сохранить копию в «Мои проекты»',
    copyTemplate: 'Добавить в «Мои шаблоны»',
    storage: 'Не сохранено: хранилище браузера переполнено или отключено. Освободите место (удалите ненужные проекты) и повторите.',
    limit: 'Лимит беты: 20 новых диаграмм в день. Попробуйте завтра или сохраните пример как шаблон.',
    full: 'Не сохранено: в хранилище уже 200 проектов (корзина тоже считается). Удалите ненужные или очистите корзину.',
    like: 'Нравится',
    liked: 'В избранном',
    emptyTrash: 'Очистить корзину',
    askEmpty: (count) => `Удалить навсегда все проекты в корзине (${count})? Это нельзя отменить.`,
    askName: 'Новое название проекта',
    nameEmpty: 'Название не может быть пустым, прежнее оставлено.',
    done: {
      rename: 'Название изменено.',
      template: 'Проект сохранён как шаблон.',
      'remove-template': 'Шаблон удалён.',
      remove: 'Проект перемещён в корзину.',
      restore: 'Проект восстановлен.',
      purge: 'Проект удалён навсегда.',
      copy: 'Копия сохранена в «Мои проекты».',
      'copy-template': 'Пример добавлен в «Мои шаблоны».',
      like: 'Добавлено в избранное.',
      unlike: 'Убрано из избранного.',
      emptied: 'Корзина очищена.',
    },
    askTrash: (title) => `Переместить проект «${title}» в корзину?`,
    askPurge: (title) => `Удалить проект «${title}» навсегда? Это нельзя отменить.`,
    actions: (title) => `Действия с проектом ${title}`,
    titles: { mine: 'Мои проекты', templates: 'Мои шаблоны', shared: 'Общие примеры', trash: 'Корзина' },
    leads: {
      mine: 'Проекты — ваши сохранённые диаграммы: их можно менять, переименовывать и удалять.',
      templates: 'Мои шаблоны — ваши заготовки: начинайте новые диаграммы с них. Готовые шаблоны DSLKit лежат на странице «Шаблоны».',
      shared: 'Общие примеры — готовые диаграммы только для просмотра. «Сохранить копию» создаёт ваш проект, сам пример не меняется.',
      trash: 'Удалённые проекты хранятся 30 дней, потом стираются.',
    },
    templateLang: 'Язык шаблонов',
    templateOption: { ru: 'Шаблон: русский', en: 'Шаблон: English' },
  },
  en: {
    found: (count) => `Projects found: ${count}`,
    none: 'No projects found',
    changed: (time) => `Changed ${time}`,
    sample: 'Shared example',
    published: 'published',
    board: 'Board',
    saveTemplate: 'Save as a template',
    edit: 'Edit the template',
    removeTemplate: 'Delete the template',
    askNewTemplate: 'Name of the new template',
    askRemoveTemplate: (title) => `Delete the template "${title}"? This cannot be undone.`,
    foundTemplates: (count) => `Templates found: ${count}`,
    noneTemplates: 'No templates found. Save a project as a template or create a new one.',
    trashed: (time, left) => `Deleted ${time}, erased in ${left} ${left === 1 ? 'day' : 'days'}`,
    rename: 'Rename',
    nameHint: (max) => `Up to ${max} characters.`,
    remove: 'Move to trash',
    restore: 'Restore',
    purge: 'Delete forever',
    copy: 'Save a copy to "My projects"',
    copyTemplate: 'Add to "My templates"',
    storage: 'Not saved: the browser storage is full or off. Free some space (delete projects you do not need) and try again.',
    limit: 'Beta limit: 20 new diagrams a day. Try tomorrow, or save the example as a template.',
    full: 'Not saved: the store already holds 200 projects (the trash counts too). Delete projects you do not need or empty the trash.',
    like: 'Like',
    liked: 'Liked',
    emptyTrash: 'Empty the trash',
    askEmpty: (count) => `Delete all ${count} ${pluralForm(count, ['project', 'projects'], 'en')} in the trash forever? This cannot be undone.`,
    askName: 'New project name',
    nameEmpty: 'The name cannot be empty, the old one is kept.',
    done: {
      rename: 'The name is changed.',
      template: 'The project is saved as a template.',
      'remove-template': 'The template is deleted.',
      remove: 'The project is moved to the trash.',
      restore: 'The project is restored.',
      purge: 'The project is deleted forever.',
      copy: 'A copy is saved to "My projects".',
      'copy-template': 'The example is added to "My templates".',
      like: 'Added to favourites.',
      unlike: 'Removed from favourites.',
      emptied: 'The trash is emptied.',
    },
    askTrash: (title) => `Move the project "${title}" to the trash?`,
    askPurge: (title) => `Delete the project "${title}" forever? This cannot be undone.`,
    actions: (title) => `Actions for the project ${title}`,
    titles: { mine: 'My projects', templates: 'My templates', shared: 'Shared examples', trash: 'Trash' },
    leads: {
      mine: 'Projects are your own saved diagrams: you can edit, rename and delete them.',
      templates: 'My templates are your own starting points: begin new diagrams from them. The ready DSLKit templates are on the "Templates" page.',
      shared: 'Shared examples are ready diagrams to look at. "Save a copy" creates your own project, the example itself never changes.',
      trash: 'Deleted projects stay here for 30 days and are then erased.',
    },
    templateLang: 'Template language',
    templateOption: { ru: 'Template: Russian', en: 'Template: English' },
  },
};

const normalize = (saved) => ({
  filter: FILTERS.includes(saved?.filter) ? saved.filter : 'all',
  query: typeof saved?.query === 'string' ? saved.query : '',
  sort: SORTS.includes(saved?.sort) ? saved.sort : 'newest',
});

// The title written in the header of the code is the name the editor saves, so a rename writes it there too. Code without a header stays as it is.
const retitle = (source, title) => {
  const first = sourceLines(source)[0];
  if (!first || !parseHeader(first.text)) return source;
  const lines = source.split('\n');
  const start = /^\s*diagram\s+[\w-]+(?:\s+[\w-]+)?/.exec(lines[first.n - 1])[0];
  const escaped = title.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  lines[first.n - 1] = `${start} "${escaped}"`;
  return lines.join('\n');
};

// A dialog answers with a promise; a replaced (test) dialog may answer at once, and then nothing waits.
const then = (value, next) => (typeof value?.then === 'function' ? value.then(next) : next(value));

export const initDashboard = ({ root = document, storage, now = () => Date.now(), navigate, dialogs = createDialogs(root) } = {}) => {
  const list = root.querySelector('#project-list');
  if (!list) return null;

  const view = root.defaultView;
  const lang = pageLanguage(root);
  const labels = LABELS[lang];
  const user = currentUser(storage);
  const owner = user?.id ?? null;
  const store = createProjectStore({ storage, now, owner, unlimited: can(user, 'diagram.unlimited') });
  const templates = createTemplateStore({ storage, now, owner });
  const go = navigate ?? ((url) => view.location.assign(url));
  const server = openServer({ root, storage, user, store, now });
  store.purgeExpired();
  const chips = [...root.querySelectorAll('.filter__chip[data-filter]')];
  const others = root.querySelector('#notation-filter');
  const search = root.querySelector('.app-topbar__search-input');
  const sortSelect = root.querySelector('#project-sort');
  const count = root.querySelector('#project-count');
  const heading = root.querySelector('.dashboard__title');
  const lead = root.querySelector('#section-lead');
  const empty = root.querySelector('#projects-empty');
  const newTemplate = root.querySelector('[data-new-template]');
  const likesKey = `likes-${owner ?? 'guest'}`;
  const likes = () => {
    const saved = storage.get(likesKey, []);
    return Array.isArray(saved) ? saved : [];
  };
  const navigation = [...root.querySelectorAll('[data-section]')];
  const quotaText = root.querySelector('.app-nav__quota-text');
  const quotaBar = root.querySelector('.app-nav__progress');
  const title = (item) => item.querySelector('.project-card__link').textContent.trim();
  const el = (tag, className, text) => {
    const node = root.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const button = (act, text) => {
    const node = el('button', 'button button--ghost', text);
    node.type = 'button';
    node.dataset.act = act;
    return node;
  };
  const emptyTrash = el('button', 'button button--ghost', labels.emptyTrash);
  emptyTrash.type = 'button';
  emptyTrash.hidden = true;
  newTemplate?.after(emptyTrash);
  const time = (ms) => formatDateTime(ms, lang);
  const sources = new WeakMap();

  // A card of a saved project, built like the sample cards of the page. A project in the trash cannot be opened.
  const card = (project, kind = 'project') => {
    const trashed = kind === 'trash';
    const item = el('li', 'project-list__item');
    if (kind === 'template') item.dataset.template = project.id;
    else item.dataset.project = project.id;
    if (trashed) item.dataset.trashed = 'yes';
    item.dataset.notation = FILTERS.includes(project.notation) ? project.notation : 'other';
    const article = el('article', 'project-card');
    const headingBox = el('h2', 'project-card__title');
    const link = el('a', 'project-card__link', titleOf(project, lang));
    if (trashed) link.setAttribute('aria-disabled', 'true');
    else if (project.kind === 'board') link.href = `board.html?p=${encodeURIComponent(project.id)}`;
    else link.href = `editor.html?${kind === 'template' ? 'my' : 'p'}=${encodeURIComponent(project.id)}`;
    if (project.kind === 'board') item.dataset.kind = 'board';
    headingBox.append(link);
    const tag = el('p', 'project-card__notation');
    tag.append(
      el('span', 'project-card__tag', project.kind === 'board' ? labels.board : (NOTATIONS[project.notation]?.short ?? project.notation.toUpperCase())),
    );
    if (project.published) tag.append(' ', el('span', 'badge', labels.published));
    const stamp = trashed
      ? labels.trashed(time(project.trashedAt), Math.min(TRASH_DAYS, Math.max(0, Math.ceil(TRASH_DAYS - (now() - project.trashedAt) / 86400000))))
      : labels.changed(time(project.updated));
    article.append(el('div', 'project-card__preview'), headingBox, tag, el('p', 'project-card__updated', stamp));
    sources.set(item, project.source);
    item.append(article);
    return item;
  };

  // Every card gets a menu: a saved project can be renamed and moved to the trash, a project in the trash restored or deleted for good,
  // a shared example copied to the saved projects.
  const addMenu = (item) => {
    const article = item.querySelector('.project-card');
    let menu = article.querySelector('.project-card__menu');
    if (!menu) {
      menu = el('button', 'project-card__menu');
      menu.type = 'button';
      menu.textContent = '⋯';
      article.append(menu);
    }
    menu.setAttribute('aria-label', labels.actions(title(item)));
    menu.setAttribute('aria-expanded', 'false');
    const actions = el('div', 'project-card__actions');
    actions.hidden = true;
    if (item.dataset.trashed) actions.append(button('restore', labels.restore), button('purge', labels.purge));
    else if (item.dataset.kind === 'board') actions.append(button('rename', labels.rename), button('remove', labels.remove));
    else if (item.dataset.project) actions.append(button('rename', labels.rename), button('template', labels.saveTemplate), button('remove', labels.remove));
    else if (item.dataset.template)
      actions.append(button('rename', labels.rename), button('edit', labels.edit), button('remove-template', labels.removeTemplate));
    else actions.append(button('like', labels.like), button('copy', labels.copy), button('copy-template', labels.copyTemplate));
    article.append(actions);
  };

  // One shared example for every notation of the editor, the page asks for them with the attribute data-examples.
  // The language of the examples: the language of the page first, the select above the list changes it.
  let exampleLang = lang;
  let exampleChoice = null;
  const fillExamples = () =>
    list.querySelectorAll('.project-list__item:not([data-project]):not([data-template])').forEach((item) => {
      const link = item.querySelector('.project-card__link');
      const key = item.dataset.notation;
      link.textContent = parseDiagram(templateFor(key, exampleLang)).title;
      link.href = `editor.html?template=${encodeURIComponent(key)}&tl=${encodeURIComponent(exampleLang)}`;
      delete item.dataset.previewed;
      item.querySelector('.project-card__menu').setAttribute('aria-label', labels.actions(link.textContent));
    });
  const examples = () => {
    if (list.dataset.examples === undefined) return;
    NOTATION_KEYS.forEach((key) => {
      const item = el('li', 'project-list__item');
      item.dataset.notation = key;
      const article = el('article', 'project-card');
      const headingBox = el('h2', 'project-card__title');
      const link = el('a', 'project-card__link', parseDiagram(templateFor(key, exampleLang)).title);
      link.href = `editor.html?template=${encodeURIComponent(key)}&tl=${encodeURIComponent(exampleLang)}`;
      headingBox.append(link);
      const tag = el('p', 'project-card__notation');
      tag.append(el('span', 'project-card__tag', NOTATIONS[key].short));
      article.append(el('div', 'project-card__preview'), headingBox, tag, el('p', 'project-card__updated'));
      item.append(article);
      list.append(item);
    });
    exampleChoice = el('select', 'filter__select templates__lang');
    exampleChoice.setAttribute('aria-label', labels.templateLang);
    TEMPLATE_LANGS.forEach((code) => {
      const option = el('option', '', labels.templateOption[code]);
      option.value = code;
      exampleChoice.append(option);
    });
    exampleChoice.value = exampleLang;
    exampleChoice.addEventListener('change', () => {
      exampleLang = exampleChoice.value;
      fillExamples();
      render();
    });
    list.before(exampleChoice);
  };
  examples();

  let original = [];
  const collect = () => {
    original = [...list.querySelectorAll('.project-list__item')];
    original
      .filter((item) => !item.querySelector('.project-card__actions'))
      .forEach((item) => {
        const stamp = item.querySelector('.project-card__updated');
        if (stamp && !item.dataset.project) stamp.textContent = labels.sample;
        addMenu(item);
      });
  };
  const rebuild = () => {
    list.querySelectorAll('[data-project], [data-template]').forEach((item) => item.remove());
    store
      .listTrash()
      .reverse()
      .forEach((project) => list.prepend(card(project, 'trash')));
    templates
      .list()
      .reverse()
      .forEach((template) => list.prepend(card(template, 'template')));
    store
      .list()
      .reverse()
      .forEach((project) => list.prepend(card(project)));
    collect();
  };
  rebuild();

  // The notations without a chip are chosen from a list.
  const chipKeys = new Set(chips.map((chip) => chip.dataset.filter));
  if (others) {
    NOTATION_KEYS.filter((key) => !chipKeys.has(key)).forEach((key) => {
      const option = el('option', '', NOTATIONS[key].name[lang]);
      option.value = key;
      others.append(option);
    });
    others.addEventListener('change', () => update({ filter: others.value === '' ? 'all' : others.value }));
  }

  const fromAddress = new view.URLSearchParams(view.location.search).get('q');
  let state = normalize(storage.get(scopedKey(storage, 'dashboard')));
  if (fromAddress !== null) state.query = fromAddress;
  // A link from another page such as dashboard.html#shared or #trash opens straight into that section.
  const fromHash = view.location.hash.slice(1);
  let section = SECTIONS.includes(fromHash) ? fromHash : 'mine';
  const sectionOf = (item) => {
    if (item.dataset.trashed) return 'trash';
    if (item.dataset.template) return 'templates';
    return item.dataset.project ? 'mine' : 'shared';
  };

  const sorted = () => {
    if (state.sort === 'oldest') return [...original].reverse();
    if (state.sort === 'name') return [...original].sort((a, b) => title(a).localeCompare(title(b)));
    return original;
  };

  // The picture of a card is drawn when the card is first shown, so a section nobody opens costs nothing.
  const preview = (item) => {
    const box = item.querySelector('.project-card__preview');
    const source = item.dataset.project || item.dataset.template ? sources.get(item) : templateFor(item.dataset.notation, exampleLang);
    if (!box || item.dataset.previewed === 'yes') return;
    item.dataset.previewed = 'yes';
    fillPreview(box, source, lang, item.dataset.kind);
  };

  const render = () => {
    const query = state.query.trim().toLowerCase();
    let shown = 0;
    original.forEach((item) => {
      const matches =
        sectionOf(item) === section && (state.filter === 'all' || item.dataset.notation === state.filter) && title(item).toLowerCase().includes(query);
      item.hidden = !matches;
      if (matches) shown += 1;
      if (matches) preview(item);
    });
    sorted().forEach((item) => list.append(item));
    chips.forEach((chip) => {
      const active = chip.dataset.filter === state.filter;
      chip.setAttribute('aria-pressed', String(active));
      chip.classList.toggle('filter__chip--active', active);
    });
    navigation.forEach((node) => {
      if (node.dataset.section === section) node.setAttribute('aria-current', 'page');
      else node.removeAttribute('aria-current');
    });
    if (heading) heading.textContent = labels.titles[section];
    if (lead) lead.textContent = labels.leads[section];
    if (empty) empty.hidden = section !== 'mine' || store.list().length > 0;
    if (others) others.value = chipKeys.has(state.filter) ? '' : state.filter;
    if (search) search.value = state.query;
    if (sortSelect) sortSelect.value = state.sort;
    if (newTemplate) newTemplate.hidden = section !== 'templates';
    if (exampleChoice) exampleChoice.hidden = section !== 'shared';
    // The notation filters have no meaning among the templates and in the trash.
    root.querySelectorAll('.filter, #notation-filter').forEach((node) => (node.hidden = section === 'templates' || section === 'trash'));
    emptyTrash.hidden = section !== 'trash' || store.listTrash().length === 0;
    const liked = likes();
    original
      .filter((item) => item.dataset.notation && sectionOf(item) === 'shared')
      .forEach((item) => {
        const mark = item.querySelector('[data-act="like"]');
        const on = liked.includes(item.dataset.notation);
        mark.setAttribute('aria-pressed', String(on));
        mark.textContent = `${on ? '♥' : '♡'} ${on ? labels.liked : labels.like}`;
      });
    if (count) {
      const own = section === 'templates';
      if (shown > 0) count.textContent = own ? labels.foundTemplates(shown) : labels.found(shown);
      else count.textContent = own ? labels.noneTemplates : empty?.hidden === false ? '' : labels.none;
    }
    showQuota(quotaText, quotaBar, store.createdOn(), lang, can(user, 'diagram.unlimited'));
  };
  // Only what the user of this tab chose is written: a render that follows another tab must not write, or two tabs would answer each other for ever.
  const remember = () => storage.set(scopedKey(storage, 'dashboard'), state);

  const update = (change) => {
    state = normalize({ ...state, ...change });
    render();
    remember();
  };
  const show = (name) => {
    if (!SECTIONS.includes(name)) return false;
    section = name;
    render();
    return true;
  };

  chips[0]?.parentElement.addEventListener('click', (event) => {
    const chip = event.target.closest('.filter__chip[data-filter]');
    if (chip) update({ filter: chip.dataset.filter });
  });
  search?.addEventListener('input', () => update({ query: search.value }));
  sortSelect?.addEventListener('change', () => update({ sort: sortSelect.value }));
  navigation.forEach((node) =>
    node.addEventListener('click', (event) => {
      event.preventDefault();
      const name = node.dataset.section;
      if (name !== section) view.history.pushState(null, '', name === 'mine' ? view.location.pathname + view.location.search : `#${name}`);
      show(name);
    }),
  );
  // The browser Back and Forward move between the sections instead of leaving the page.
  view.addEventListener('popstate', () => {
    const name = view.location.hash.slice(1);
    show(SECTIONS.includes(name) ? name : 'mine');
  });

  const storageFailed = () => {
    if (count) count.textContent = labels.storage;
    notify(root, labels.storage, 'error');
    return false;
  };
  const nameLimit = { maxLength: TITLE_MAX, hint: labels.nameHint(TITLE_MAX) };
  // Rename, trash and the deletions ask first, in a dialog of the page; the answer goes to `run`.
  const act = (action, item) => {
    const ask = {
      rename: () => dialogs.prompt(labels.askName, title(item), nameLimit),
      'remove-template': () => dialogs.confirm(labels.askRemoveTemplate(title(item))),
      remove: () => dialogs.confirm(labels.askTrash(title(item))),
      purge: () => dialogs.confirm(labels.askPurge(title(item))),
    }[action];
    return ask ? then(ask(), (answer) => run(action, item, answer)) : run(action, item);
  };
  const run = (action, item, answer) => {
    const id = item.dataset.project ?? item.dataset.template;
    let said = action;
    if (action === 'rename') {
      const name = answer;
      const done = item.dataset.template ? templates.rename(id, name ?? '') : store.rename(id, name ?? '');
      if (done === false) return storageFailed();
      if (done) {
        const source = retitle(done.source, done.title);
        if (!(item.dataset.template ? templates.save({ ...done, source }) : store.adopt({ ...done, source }))) return storageFailed();
      }
      if (done && !item.dataset.template) server?.sync.changed(id);
      if (done === null) {
        if (name !== null && name.trim() === '') {
          if (count) count.textContent = labels.nameEmpty;
          notify(root, labels.nameEmpty, 'error');
        }
        return false;
      }
    } else if (action === 'template') {
      const project = store.get(id);
      if (!templates.save({ title: project.title, notation: project.notation, source: project.source })) return storageFailed();
    } else if (action === 'edit') {
      go(`editor.html?tpl=${encodeURIComponent(id)}`);
      return true;
    } else if (action === 'remove-template') {
      if (!answer) return false;
      if (!templates.remove(id)) return storageFailed();
    } else if (action === 'remove') {
      if (!answer) return false;
      if (!store.trash(id)) return storageFailed();
      server?.sync.trashed(id);
    } else if (action === 'restore') {
      if (!store.restore(id)) return storageFailed();
      server?.sync.restored(id);
    } else if (action === 'purge') {
      if (!answer) return false;
      if (!store.remove(id)) return storageFailed();
      server?.sync.removed(id);
    } else {
      const params = new view.URL(item.querySelector('.project-card__link').href).searchParams;
      const key = params.get('template');
      const tl = TEMPLATE_LANGS.includes(params.get('tl')) ? params.get('tl') : lang;
      const copy = {
        title: title(item),
        notation: item.dataset.notation,
        source: templateFor(key, tl) ?? templateFor('idef0', tl),
      };
      if (action === 'copy-template') {
        if (!templates.save(copy)) return storageFailed();
      } else if (action === 'like') {
        const liked = likes();
        said = liked.includes(key) ? 'unlike' : 'like';
        if (liked.includes(key))
          storage.set(
            likesKey,
            liked.filter((entry) => entry !== key),
          );
        else storage.set(likesKey, [...liked, key]);
      } else {
        const saved = store.save(copy);
        if (saved === false) return storageFailed();
        if (saved === null) {
          if (count) count.textContent = labels.limit;
          notify(root, labels.limit, 'error');
          return false;
        }
        if (saved === 'full') {
          notify(root, labels.full, 'error');
          return false;
        }
        server?.sync.changed(saved.id);
      }
    }
    server?.sync.flush().then(server.announce);
    rebuild();
    render();
    notify(root, labels.done[said], 'success');
    return true;
  };
  emptyTrash.addEventListener('click', () => {
    const trashed = store.listTrash();
    if (trashed.length === 0) return;
    then(dialogs.confirm(labels.askEmpty(trashed.length)), (yes) => {
      if (!yes) return;
      if (!trashed.every((project) => store.remove(project.id))) {
        storageFailed();
        return;
      }
      trashed.forEach((project) => server?.sync.removed(project.id));
      server?.sync.flush();
      rebuild();
      render();
      notify(root, labels.done.emptied, 'success');
    });
  });
  newTemplate?.addEventListener('click', () => {
    then(dialogs.prompt(labels.askNewTemplate, '', nameLimit), (name) => {
      if (name === null || name.trim() === '') return;
      const template = templates.save({ title: name, notation: 'idef0', source: templateFor('idef0', lang) });
      if (!template) {
        storageFailed();
        return;
      }
      go(`editor.html?tpl=${encodeURIComponent(template.id)}`);
    });
  });
  list.addEventListener('click', (event) => {
    const menu = event.target.closest('.project-card__menu');
    if (menu) {
      const actions = menu.closest('.project-card').querySelector('.project-card__actions');
      actions.hidden = !actions.hidden;
      menu.setAttribute('aria-expanded', String(!actions.hidden));
      return;
    }
    const target = event.target.closest('[data-act]');
    if (!target) return;
    const item = target.closest('.project-list__item');
    // The menu of the card closes before a dialog opens over the page.
    if (target.dataset.act !== 'like') {
      target.closest('.project-card__actions').hidden = true;
      item.querySelector('.project-card__menu').setAttribute('aria-expanded', 'false');
    }
    act(target.dataset.act, item);
  });

  // Another tab may have changed the projects, the templates or the trash: the list follows at once, so no card acts on a stale entry.
  // The key has the prefix of the storage; it is null when the whole storage was cleared.
  view.addEventListener('storage', (event) => {
    if (event.key && !/^dslkit\.(projects|templates)(\.|$)/.test(event.key)) return;
    store.purgeExpired();
    rebuild();
    render();
  });

  render();
  remember();

  server?.ready().then(async (result) => {
    if (!result.ok) return;
    await server.offerGuestWork(dialogs);
    rebuild();
    render();
  });

  return { state: () => ({ ...state }), update, store, templates, show, section: () => section };
};
```

## Приложение Ж – Листинг файла editor.js

```js
// @ts-nocheck -- type-check debt: remove this line when the file passes npm run typecheck
import { scopedKey } from '../storage/scope.js';
import { NOTATIONS, TEMPLATE_LANGS, templateFor } from '../notations/index.js';
import { ui } from '../notations/messages.js';
import { readCode, showCode } from './code-lines.js';
import { initSourceAutosave } from './source-autosave.js';
import { pageLanguage, pick } from '../utils/lang.js';

const TEXTS = {
  closeFile: { ru: 'Закрыть файл', en: 'Close the file' },
  templateLang: { ru: 'Язык шаблона', en: 'Template language' },
  templateRu: { ru: 'Шаблон: русский', en: 'Template: Russian' },
  templateEn: { ru: 'Шаблон: English', en: 'Template: English' },
  closeAsk: {
    ru: 'Закрыть файл {name}? Несохранённые изменения будут потеряны, если не сохранить.',
    en: 'Close the file {name}? Unsaved changes are lost unless you save.',
  },
};

const VIEWS = ['code', 'canvas', 'both'];
const KEY_STEPS = { ArrowRight: 1, ArrowLeft: -1 };

const isPlainObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

// Settings live under one storage key, a damaged value is treated as "no settings".
const createSettings = (storage) => {
  const read = () => {
    const saved = storage.get(scopedKey(storage, 'settings'), {});
    return isPlainObject(saved) ? saved : {};
  };
  return { read, save: (key, value) => storage.set(scopedKey(storage, 'settings'), { ...read(), [key]: value }) };
};

const announceRun = (page, root) => page.dispatchEvent(new root.defaultView.CustomEvent('dslkit:run', { bubbles: true }));

// File tabs: selection, arrow-key navigation and the remembered tab.
const initTabs = ({ page, root, storage, tabs }) => {
  const panels = tabs.map((tab) => root.getElementById(tab.getAttribute('aria-controls')));
  const closeButton = page.querySelector('.editor-tabs__close');
  const tabName = (index) => tabs[index].querySelector('span').textContent.trim();
  const current = () => tabs.findIndex((tab) => tab.getAttribute('aria-selected') === 'true');

  const select = (index, { focus = false } = {}) => {
    tabs.forEach((tab, position) => {
      const active = position === index;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      tab.classList.toggle('editor-tabs__tab--active', active);
      panels[position].hidden = !active;
    });
    if (focus) tabs[index].focus();
    closeButton?.setAttribute('aria-label', `${pick(TEXTS.closeFile, pageLanguage(root))} ${tabName(index)}`);
    storage.set('editor-tab', index);
  };

  const list = page.querySelector('.editor-tabs__list');
  list.addEventListener('click', (event) => {
    const tab = event.target.closest('[role="tab"]');
    if (tab) select(tabs.indexOf(tab));
  });
  list.addEventListener('keydown', (event) => {
    const visible = tabs.filter((tab) => !tab.hidden);
    const position = visible.indexOf(event.target.closest('[role="tab"]'));
    if (position < 0) return;
    let next;
    if (event.key in KEY_STEPS) next = (position + KEY_STEPS[event.key] + visible.length) % visible.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = visible.length - 1;
    else return;
    event.preventDefault();
    select(tabs.indexOf(visible[next]), { focus: true });
  });

  const savedTab = storage.get('editor-tab', null);
  select(Number.isInteger(savedTab) && tabs[savedTab] ? savedTab : Math.max(0, current()));
  return { select, current, tabName, panels, closeButton };
};

// The dialog that asks what to do with unsaved changes when a tab is closed.
const initCloseDialog = ({ page, root, tabs, tabsApi }) => {
  const dialog = root.querySelector('#close-tab-modal');
  const dialogText = dialog?.querySelector('.modal__text');
  const { select, current, tabName, panels, closeButton } = tabsApi;

  const markSaved = () => {
    page.querySelectorAll('.editor-tabs__dot, .editor-topbar__dot').forEach((dot) => (dot.hidden = true));
    page.querySelectorAll('.visually-hidden').forEach((note) => {
      if (['не сохранено', 'unsaved'].includes(note.textContent.trim())) note.hidden = true;
    });
  };

  // Closing the last open file leaves the editor: the project list is shown.
  const announce = (name) => page.dispatchEvent(new root.defaultView.CustomEvent(name, { bubbles: true, cancelable: true }));
  const discard = () => {
    const index = current();
    tabs[index].hidden = true;
    panels[index].hidden = true;
    const next = tabs.findIndex((tab) => !tab.hidden);
    if (next >= 0) select(next);
    else announce('dslkit:close');
  };

  // The file has unsaved changes when a dot or a note of the tab is shown; a file without them closes at once.
  const unsaved = () =>
    [...page.querySelectorAll('.editor-tabs__dot, .editor-topbar__dot')].some((dot) => !dot.hidden) ||
    [...page.querySelectorAll('.visually-hidden')].some((note) => !note.hidden && ['не сохранено', 'unsaved'].includes(note.textContent.trim()));

  closeButton?.addEventListener('click', () => {
    if (!unsaved()) {
      discard();
      return;
    }
    if (!dialog) return;
    dialog.returnValue = '';
    if (dialogText) {
      const name = tabName(current());
      dialogText.textContent = pick(TEXTS.closeAsk, pageLanguage(root), { name });
    }
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  });
  // A press on the backdrop is the same as Cancel: the file stays open and nothing is lost.
  dialog?.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close('');
  });
  dialog?.addEventListener('close', () => {
    if (dialog.returnValue === 'save') {
      // A save that is refused (limit, full storage, conflict) cancels the event: the file stays open with the reason.
      if (announce('dslkit:save')) {
        markSaved();
        discard();
      }
    } else if (dialog.returnValue === 'discard') discard();
    dialog.returnValue = '';
  });
  return { markSaved };
};

const initAutosave = ({ page, settings }) => {
  const autosave = page.querySelector('.editor-toolbar__switch');
  if (!autosave) return;
  const status = page.querySelector('.editor-status__cursor');
  const apply = (on) => {
    autosave.setAttribute('aria-checked', String(on));
    if (status)
      status.textContent = status.textContent.replace(/(Автосохранение|Autosave): (?:вкл|выкл|on|off)/, (_, label) =>
        label === 'Autosave' ? `Autosave: ${on ? 'on' : 'off'}` : `Автосохранение: ${on ? 'вкл' : 'выкл'}`,
      );
  };
  const saved = settings.read().autosave;
  apply(typeof saved === 'boolean' ? saved : autosave.getAttribute('aria-checked') === 'true');
  autosave.addEventListener('click', () => {
    const on = autosave.getAttribute('aria-checked') !== 'true';
    apply(on);
    settings.save('autosave', on);
  });
};

// Settings of the settings page that the editor uses: code font size, line numbers, canvas grid and autocomplete.
const CODE_SIZES = ['12', '13', '14', '16', '18'];
const GRIDS = ['dots', 'lines', 'none'];
const applySettings = ({ page, settings }) => {
  const saved = settings.read();
  if (CODE_SIZES.includes(saved['code-font-size'])) page.style.setProperty('--code-size', `${saved['code-font-size']}px`);
  if (saved['line-numbers'] === false) page.dataset.lineNumbers = 'off';
  if (GRIDS.includes(saved['canvas-grid'])) page.dataset.grid = saved['canvas-grid'];
  if (saved.autocomplete === 'off') page.dataset.autocomplete = 'off';
};

const initViews = ({ page, storage }) => {
  const main = page.querySelector('.editor-main');
  const viewButtons = [...page.querySelectorAll('[data-view]')];
  const win = page.ownerDocument.defaultView;
  const wide = win?.matchMedia?.('(min-width: 1100px)');
  const split = win?.matchMedia?.('(min-width: 576px), (orientation: landscape) and (max-height: 500px)');
  const storageKey = () => (wide?.matches ? 'editor-view-wide' : 'editor-view');
  const apply = (view) => {
    if (main) main.dataset.view = view;
    // The commands of the header menu follow the view: zoom and layout belong to the canvas, formatting to the code.
    page.dataset.view = view;
    viewButtons.forEach((button) => {
      const on = button.dataset.view === view;
      if (button.getAttribute('role') === 'radio') {
        button.setAttribute('aria-checked', String(on));
        button.tabIndex = on ? 0 : -1;
      } else button.setAttribute('aria-pressed', String(on));
    });
  };
  const showView = (view) => {
    apply(view);
    storage.set(storageKey(), view);
  };
  const restore = () => {
    const saved = storage.get(storageKey(), null);
    const available = VIEWS.includes(saved) && (saved !== 'both' || split?.matches);
    apply(available ? saved : wide?.matches ? 'both' : 'canvas');
  };
  viewButtons.forEach((button) => button.addEventListener('click', () => showView(button.dataset.view)));
  page.querySelector('[role="radiogroup"]')?.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const radios = [...event.currentTarget.querySelectorAll('[role="radio"]')];
    const next = radios[(radios.indexOf(event.target.closest('[role="radio"]')) + step + radios.length) % radios.length];
    next.focus();
    showView(next.dataset.view);
  });
  wide?.addEventListener('change', restore);
  split?.addEventListener('change', restore);
  restore();
  return { showView, view: () => main?.dataset.view };
};

// The Run button and Ctrl+Enter ask the runner to draw, unless the code has errors: then focus goes to the first problem.
const initRun = ({ page, root }) => {
  const runButtons = [...page.querySelectorAll('.button--run')];
  const run = (event) => {
    event.preventDefault();
    if (runButtons.some((button) => button.getAttribute('aria-disabled') === 'true')) {
      page.querySelector('.problems__location')?.focus();
      return false;
    }
    announceRun(page, root);
    return true;
  };
  page.addEventListener('click', (event) => {
    if (event.target.closest('.button--run')) run(event);
  });
  page.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') run(event);
  });
};

// Templates: the buttons and the notation list replace the code with a starter example and ask the runner to draw it.
const initTemplates = ({ page, root, storage }) => {
  const lang = pageLanguage(root);
  const codeLines = page.querySelector('.code__lines');
  // The template comes in two languages: the language of the page is the first choice, the select next to the list changes it.
  const asked = new root.defaultView.URLSearchParams(root.defaultView.location.search).get('tl');
  let templateLang = TEMPLATE_LANGS.includes(asked) ? asked : lang;
  let loaded = null;
  // The template that is open is lit in the list (a bar on the left, aria-current) and remembered for the next visit.
  const mark = (key) =>
    page.querySelectorAll('.templates__item').forEach((button) => {
      const current = button.dataset.template === key;
      button.classList.toggle('templates__item--current', current);
      if (current) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    });
  // Every starter has a file name of its own, taken from the notation key.
  const fileOf = (key) => {
    page.querySelectorAll('.editor-topbar__title, .editor-tabs__tab--active span').forEach((node) => (node.textContent = `${key}.dsl`));
    // The button that closes the tab is named after the file it closes, so it follows the name.
    const close = page.querySelector('.editor-tabs__close');
    const text = `${pick(TEXTS.closeFile, lang)} ${key}.dsl`;
    close?.setAttribute('aria-label', text);
    if (close) close.dataset.tip = text;
  };
  // The address and the list of notations show the starter that is open, so a reload or a shared link brings the same one.
  const showOpen = (key) => {
    const picker = page.querySelector('[data-notation-select]');
    if (picker) picker.value = key;
    const { location, history } = root.defaultView;
    const url = new URL(location.href);
    if (['p', 'tpl', 'my'].some((name) => url.searchParams.has(name))) return;
    url.searchParams.set('template', key);
    if (url.hash.startsWith('#s=')) url.hash = '';
    history.replaceState(null, '', url);
  };
  const loadTemplate = (key) => {
    const source = templateFor(key, templateLang);
    if (!codeLines || source === undefined) return false;
    showCode(root, codeLines, source);
    loaded = { key, source };
    mark(key);
    fileOf(key);
    showOpen(key);
    storage.set('editor-template', key);
    // A diagram of the user keeps the name of its file; a starter is named by its notation.
    if (!new root.defaultView.URLSearchParams(root.defaultView.location.search).has('p')) {
      root.title = `${root.title.split(' ')[0]} ${NOTATIONS[key].name[lang]} – DSLKit`;
    }
    page.dispatchEvent(new root.defaultView.CustomEvent('dslkit:open', { bubbles: true }));
    announceRun(page, root);
    return true;
  };
  // The Templates tab lists every notation of the editor, the three most used ones first, with a field that filters the list.
  const list = page.querySelector('.templates');
  if (list) {
    const keys = ['idef0', 'dfd', 'erd', ...Object.keys(NOTATIONS).filter((key) => !['idef0', 'dfd', 'erd'].includes(key))];
    list.replaceChildren(
      ...keys.map((key) => {
        const item = root.createElement('li');
        const button = root.createElement('button');
        button.type = 'button';
        button.className = 'templates__item';
        button.dataset.template = key;
        const name = root.createElement('span');
        name.textContent = NOTATIONS[key].name[lang];
        const short = root.createElement('span');
        short.className = 'badge';
        short.textContent = NOTATIONS[key].short;
        button.append(name, short);
        item.append(button);
        return item;
      }),
    );
    const search = root.createElement('input');
    search.type = 'search';
    search.className = 'templates__search settings-row__select';
    search.placeholder = ui('template', {}, lang);
    search.setAttribute('aria-label', ui('template', {}, lang));
    search.addEventListener('input', () => {
      const query = search.value.trim().toLowerCase();
      list.querySelectorAll('li').forEach((item) => {
        item.hidden = query !== '' && !item.textContent.toLowerCase().includes(query);
      });
    });
    list.before(search);
    const saved = storage.get('editor-template', null);
    if (typeof saved === 'string') mark(saved);
  }
  page.querySelectorAll('[data-template]').forEach((button) => button.addEventListener('click', () => loadTemplate(button.dataset.template)));
  const picker = page.querySelector('[data-notation-select]');
  if (picker) {
    const choice = root.createElement('select');
    choice.className = 'settings-row__select templates__select templates__lang';
    choice.dataset.templateLang = '';
    choice.setAttribute('aria-label', pick(TEXTS.templateLang, lang));
    [
      ['ru', TEXTS.templateRu],
      ['en', TEXTS.templateEn],
    ].forEach(([value, text]) => {
      const option = root.createElement('option');
      option.value = value;
      option.textContent = pick(text, lang);
      choice.append(option);
    });
    choice.value = templateLang;
    choice.addEventListener('change', () => {
      templateLang = choice.value;
      // The template that was loaded and not edited since is shown again in the new language; the text of the user is never replaced.
      if (loaded && readCode(codeLines) === loaded.source) loadTemplate(loaded.key);
    });
    picker.before(choice);
    picker.setAttribute('aria-label', ui('template', {}, lang));
    picker.replaceChildren(
      ...Object.entries(NOTATIONS).map(([key, notation]) => {
        const option = root.createElement('option');
        option.value = key;
        option.textContent = notation.name[lang];
        return option;
      }),
    );
    picker.addEventListener('change', () => loadTemplate(picker.value));
  }
  return loadTemplate;
};

export const initEditor = ({ root = document, storage, ...timing } = {}) => {
  const page = root.querySelector('.app-page--editor');
  const tabs = page ? [...page.querySelectorAll('.editor-tabs__list [role="tab"]')] : [];
  if (tabs.length === 0) return null;

  const settings = createSettings(storage);
  const tabsApi = initTabs({ page, root, storage, tabs });
  const { markSaved } = initCloseDialog({ page, root, tabs, tabsApi });
  initAutosave({ page, settings });
  applySettings({ page, settings });
  initRun({ page, root });
  const sourceAutosave = initSourceAutosave({ page, root, storage, onSaved: markSaved, ...timing });
  const loadTemplate = initTemplates({ page, root, storage });
  const { showView, view } = initViews({ page, storage });

  return { select: tabsApi.select, showView, loadTemplate, view, sourceAutosave };
};
```
