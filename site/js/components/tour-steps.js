// The texts and targets of the page tours. `targets` are tried in order and the first one on the screen is outlined;
// `open` are the buttons that bring a hidden target onto the screen (the code and canvas switch of a phone).
const step = (targets, ru, en, open, exercise) => ({ targets, ru, en, open, exercise });
// An exercise step asks the visitor to do the thing once (a click on the part); the step then shows the done mark. It never blocks Next.
const RUN = ['.editor-toolbar__run .button--run', '.editor-topbar .button--run'];
const CODE = ['button[data-view="code"]'];
const CANVAS = ['button[data-view="canvas"]', 'button[data-view="both"]'];

export const TOURS = {
  editor: {
    page: '.app-page--editor',
    // The short tour opens by default (write the code, see the diagram, a template, save and export); `steps` is the extended one.
    quick: [
      step(['.code'], ['Код', 'Пишите диаграмму текстом: одна строка — один элемент.'], ['Code', 'Write the diagram as text: one line, one element.'], CODE),
      step(
        RUN,
        ['Попробуйте', 'Нажмите «Запустить» (Ctrl+Enter): диаграмма появится на холсте.'],
        ['Try it', 'Press Run (Ctrl+Enter): the diagram appears on the canvas.'],
        CODE,
        'click',
      ),
      step(
        ['.problems__strictness'],
        ['Строгий режим', 'Строгий режим не пропускает ошибки нотации. Мягкий и «советы» только подсказывают.'],
        ['Strict mode', 'Strict mode lets no notation error pass. Relaxed and advice only hint.'],
        CODE,
      ),
      step(
        ['[data-notation-select]', '[data-panel="templates"]', '.editor-menu__summary'],
        ['Шаблоны', 'Выберите нотацию, и редактор подставит готовый пример.'],
        ['Templates', 'Choose a notation and the editor puts in a ready example.'],
        CODE,
      ),
      step(
        ['.editor-menu--export .editor-menu__summary'],
        ['Сохранение и экспорт', 'Ctrl+S сохраняет проект, меню «Экспорт» выгружает SVG и PNG.'],
        ['Saving and export', 'Ctrl+S saves the project, the Export menu gives SVG and PNG.'],
      ),
    ],
    steps: [
      step(
        ['.code'],
        ['Код диаграммы', 'Пишите диаграмму текстом: одна строка описывает один элемент или связь.'],
        ['Diagram code', 'Write the diagram as text: one line describes one element or link.'],
        CODE,
      ),
      step(
        ['[data-notation-select]', '[data-panel="templates"]', '.editor-menu__summary'],
        ['Шаблоны', 'Выберите нотацию, и редактор подставит готовый пример, который можно изменить.'],
        ['Templates', 'Choose a notation and the editor puts in a ready example that you can change.'],
        CODE,
      ),
      step(RUN, ['Запуск', 'Нажмите «Запустить» или Ctrl+Enter, и диаграмма будет нарисована.'], ['Run', 'Press Run or Ctrl+Enter and the diagram is drawn.']),
      step(
        ['.canvas__zoom', '.canvas', '.editor-menu:not(.editor-menu--export) .editor-menu__summary'],
        ['Холст и масштаб', 'Блоки можно перетаскивать. Кнопки увеличивают, уменьшают и вписывают рисунок.'],
        ['Canvas and zoom', 'Blocks can be dragged. The buttons zoom in, zoom out and fit the drawing.'],
        CANVAS,
      ),
      step(
        ['.problems__tabs'],
        ['Проблемы и вывод', 'Ошибки и предупреждения с номером строки, результат запуска и версии.'],
        ['Problems and output', 'Errors and warnings with line numbers, the run output and the versions.'],
        CODE,
      ),
      step(
        ['.problems__strictness'],
        ['Строгий режим', 'Строгий режим не пропускает ошибки нотации. Мягкий и «советы» только подсказывают.'],
        ['Strict mode', 'Strict mode lets no notation error pass. Relaxed and advice only hint.'],
        CODE,
      ),
      step(
        ['[data-problems-tab="ai"]', '[data-panel="ai"]', '.editor-menu__summary'],
        ['Помощник', 'Выполняет команды над открытым кодом: исправить, объяснить, форматировать.'],
        ['Assistant', 'Runs commands on the open code: fix, explain, format.'],
        CODE,
      ),
      step(
        ['[data-problems-tab="expert"]', '.editor-menu__summary'],
        ['Эксперт', 'Проверяет качество диаграммы по правилам и объясняет каждое замечание.'],
        ['Expert', 'Checks the quality of the diagram by rules and explains every remark.'],
        CODE,
      ),
      step(['[data-action="save"]'], ['Сохранение', 'Кнопка или Ctrl+S сохраняют проект.'], ['Saving', 'The button or Ctrl+S saves the project.']),
      step(
        ['.editor-menu--export .editor-menu__summary'],
        ['Экспорт', 'SVG, PNG, JPEG, draw.io, HTML, PlantUML и Mermaid.'],
        ['Export', 'SVG, PNG, JPEG, draw.io, HTML, PlantUML and Mermaid.'],
      ),
      step(
        ['.editor-menu:not(.editor-menu--export) .editor-menu__summary'],
        ['Остальные действия', 'В меню «⋯» отмена и повтор, импорт, автоматическое построение, автосохранение и этот тур.'],
        ['Other actions', 'The "⋯" menu has undo and redo, import, automatic building, autosave and this tour.'],
      ),
    ],
  },
  dashboard: {
    page: 'main.dashboard',
    steps: [
      step(['.app-topbar__new'], ['Новая диаграмма', 'Открывает редактор с пустой диаграммой.'], ['New diagram', 'Opens the editor with a new diagram.']),
      step(['.app-nav__list'], ['Разделы', 'Проекты, шаблоны, общие примеры и корзина.'], ['Sections', 'Projects, templates, shared examples and the trash.']),
      step(
        ['.dashboard__toolbar'],
        ['Фильтр и порядок', 'Отберите проекты по нотации и отсортируйте.'],
        ['Filter and order', 'Pick a notation and sort the list.'],
      ),
      step(
        ['.app-topbar__search'],
        ['Поиск', 'Находит проект по названию, Ctrl+K переносит сюда.'],
        ['Search', 'Finds a project by its name, Ctrl+K jumps here.'],
      ),
      step(
        ['.project-card__menu', '#projects-empty', '#project-list'],
        ['Проекты', 'Меню «⋯» на карточке переименует проект, сделает из него шаблон или уберёт в корзину.'],
        ['Projects', 'The "⋯" menu of a card renames a project, makes a template of it or moves it to the trash.'],
      ),
    ],
  },
  templates: {
    page: 'main.welcome',
    steps: [
      step(
        ['.template-list'],
        ['Готовые шаблоны', 'Шаблон открывается в редакторе как ваша копия, сам он не меняется.'],
        ['Ready templates', 'A template opens in the editor as your copy, the template itself does not change.'],
      ),
      step(['.welcome__actions'], ['Начать без шаблона', 'Можно открыть пустую диаграмму.'], ['Start without one', 'You can open an empty diagram.']),
      step(
        ['.app-nav__list', '.welcome__skip'],
        ['Свои шаблоны', 'Заготовки, которые вы сохранили, лежат в разделе «Мои шаблоны».'],
        ['Your templates', 'The templates you saved are in the "My templates" section.'],
      ),
    ],
  },
  docs: {
    page: 'main.docs',
    steps: [
      step(
        ['.docs__kinds', '.docs__toggle'],
        ['Три раздела', 'О программе, гайды и устройство кода.'],
        ['Three parts', 'The program, the guides and the code.'],
      ),
      step(['.docs__filter', '.docs__toggle'], ['Поиск раздела', 'Начните вводить название.'], ['Find a section', 'Start typing its name.']),
      step(['.docs__article'], ['Статья', 'Здесь открывается выбранный раздел.'], ['Article', 'The chosen section opens here.']),
    ],
  },
  expert: {
    page: 'main.expert',
    steps: [
      step(
        ['.expert__kinds'],
        ['Что сделать', 'Подобрать нотацию или получить рецензию готовой диаграммы.'],
        ['What to do', 'Choose a notation or get a review of a ready diagram.'],
      ),
      step(['#expert-text'], ['Описание', 'Опишите задачу или вставьте код диаграммы.'], ['Description', 'Describe the task or paste the diagram code.']),
      step(['[data-expert-run]'], ['Запуск', 'Эксперт задаст вопросы, если сведений мало.'], ['Run', 'The expert asks questions when it needs more.']),
      step(
        ['.expert__results', '.expert__work'],
        ['Результат', 'Каждый вывод показывает, по какому правилу он получен.'],
        ['Result', 'Every conclusion shows the rule behind it.'],
      ),
      step(['.expert__rules'], ['Правила', 'Здесь можно прочитать все правила эксперта.'], ['Rules', 'All the rules of the expert can be read here.']),
    ],
  },
  decision: {
    page: 'main.decision',
    steps: [
      step(
        ['.decision__setup'],
        ['Задача и метод', 'Возьмите готовый шаблон задачи и выберите метод расчёта.'],
        ['Task and method', 'Take a ready task and pick the method.'],
      ),
      step(
        ['.decision__tablebox'],
        ['Таблица', 'Строки: варианты. Столбцы: критерии с весом. В ячейках оценки.'],
        ['Table', 'Rows are options, columns are weighted criteria, cells hold the scores.'],
      ),
      step(
        ['.decision__resultbox'],
        ['Результат', 'Лучший вариант и то, насколько вывод зависит от весов.'],
        ['Result', 'The best option and how much it depends on the weights.'],
      ),
      step(['.decision__exportbox'], ['Экспорт', 'Отчёт в Markdown или диаграмма в редакторе.'], ['Export', 'A Markdown report or a diagram in the editor.']),
      step(['.decision__savedbox'], ['Сохранение', 'Задачу можно сохранить и открыть позже.'], ['Saving', 'A task can be saved and opened later.']),
    ],
  },
  settings: {
    page: 'main.settings:not(.decision):not(.docs):not(.expert):not(.lessons)',
    steps: [
      step(['#editor-settings'], ['Редактор', 'Тема, шрифт и поведение редактора.'], ['Editor', 'Theme, font and the behavior of the editor.']),
      step(['[data-fonts]'], ['Шрифты', 'Свой шрифт для диаграмм.'], ['Fonts', 'Your own font for diagrams.']),
      step(['#account-security'], ['Аккаунт', 'Пароль, вход и данные аккаунта.'], ['Account', 'Password, sign-in and account data.']),
    ],
  },
  lessons: {
    page: 'main.lessons',
    steps: [
      step(['.lessons__list'], ['Уроки', 'Выберите урок: он откроется рядом.'], ['Lessons', 'Pick a lesson: it opens next to the list.']),
      step(
        ['.lessons__view', '.lessons__list'],
        ['Практика', 'Каждый урок заканчивается упражнением в редакторе.'],
        ['Practice', 'Every lesson ends with an exercise in the editor.'],
      ),
    ],
  },
  board: {
    page: 'main.board',
    steps: [
      step(['.board__tools'], ['Инструменты', 'Стикер, текст, фигуры и вставка диаграммы.'], ['Tools', 'Sticky, text, shapes and a diagram insert.']),
      step(['.board__canvas'], ['Холст доски', 'Пробел и перетаскивание двигают холст.'], ['Board canvas', 'Space and dragging move the canvas.']),
      step(['.board__zoom'], ['Масштаб', 'Увеличить, уменьшить и показать всё.'], ['Zoom', 'Zoom in, zoom out and show everything.']),
    ],
  },
};
