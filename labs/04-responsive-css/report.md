# Лабораторная работа №4. Создание адаптивного макета с использованием CSS

## 1 Цель работы

Освоить современные технологии CSS для создания адаптивных макетов: Flexbox, CSS Grid, медиазапросы, CSS-переменные и методологию БЭМ. Закрепить навыки на примере проекта DSLKit, веб-редактора диаграмм как кода, тематика которого соответствует направлению SaaS и будущему курсовому проекту.

## 2 Краткие теоретические сведения

**Адаптивная вёрстка.** Страница подстраивается под ширину экрана без отдельных версий для каждого устройства. Основой служат гибкие сетки, относительные единицы и медиазапросы.

**Mobile-first.** Базовые стили описывают телефон, а для более широких экранов добавляются правила в запросах `min-width`. Подход проще поддерживать, потому что мобильная версия не перекрывает десктопные правила.

**Flexbox и CSS Grid.** Flexbox выравнивает элементы в одном направлении: шапка, подвал, строки кнопок. Grid описывает двумерную сетку: колонки карточек, макет с боковой панелью, раскладку страницы.

**Медиазапросы.** Правила `@media` включают стили при заданных условиях: ширина окна, тип указателя, предпочтение пониженной анимации.

**БЭМ.** Методология делит интерфейс на блоки, элементы и модификаторы: `card`, `card__title`, `button--primary`. Имена классов описывают назначение, а не внешний вид.

**CSS-переменные.** Пользовательские свойства `--name` задают цвета, шрифты и отступы в одном месте, а тема переключается заменой значений.

## 3 Ход работы

### 3.1 Выбор макета и соответствие теме

Макеты проекта подготовлены в Figma и в виде SVG-файлов: прототипы главной страницы для трёх ширин, мудборд, палитра и типографика находятся в папке `site/design/figma`, экраны приложения в папке `docs/project/figma-svg`. Ссылка на файл Figma хранится в `site/design/figma-link.txt`. Тематика соответствует направлению SaaS: лендинг сервиса с тарифами Free и Pro, вопросами и ответами и списком ожидания, плюс экраны самого приложения.

Анализ макета показал такую структуру: шапка с логотипом, навигацией и действиями, главный блок с примером продукта, секции с карточками, тарифы, вопросы, форма и подвал. Цветовая палитра построена на синем основном цвете `#2563eb` с нейтральными тонами и зелёным акцентом, типографика на шрифтах Inter и JetBrains Mono. Сетка опирается на золотое сечение: колонки главного блока и тарифов относятся как 1 к 1,618, а размеры шрифтов растут с шагом корня из золотого сечения.

### 3.2 Организация CSS-файлов

Стили разделены по назначению. Основной файл `style.css` только подключает остальные в порядке каскада, как показано в таблице 1.

Таблица 1 – Файлы стилей проекта DSLKit

| Файл | Назначение |
|---|---|
| `variables.css` | Цвета, шрифты, шкала размеров, отступы, ширины и точки перелома |
| `base.css` | Сброс отступов, `box-sizing`, базовый шрифт, фокус, служебные классы |
| `components.css` | Кнопки, карточки, шаги, тарифы, вопросы и ответы, форма |
| `header.css` | Шапка, логотип, навигация, бургер-меню, переключатель темы |
| `main.css` | Главный блок и секции страницы |
| `footer.css` | Подвал |
| `pages.css` | Страницы ошибок и политика конфиденциальности |
| `app.css` | Оболочка приложения, дашборд, настройки, приветствие |
| `editor.css` | Экран редактора |
| `adaptive.css` | Медиазапросы mobile-first для публичных страниц |

### 3.3 Переменные CSS

В файле `variables.css` определены цвета светлой и тёмной тем, семейства шрифтов, шкала размеров текста, отступы, радиусы, тени и ширина контейнера. Имена из задания (`--font-family-main`, `--font-size-base`, `--spacing-small`, `--container-max-width`, `--breakpoint-mobile` и другие) заданы как псевдонимы к шкалам проекта. Отступы 8, 16, 24, 40, 64 и 104 пикселя соответствуют числам Фибоначчи, умноженным на 8, поэтому сетка по 8 пикселей совпадает с золотым сечением.

Выбор значений основных переменных объяснён в таблице 2.

Таблица 2 – Обоснование значений переменных CSS

| Переменные | Значение | Обоснование |
|---|---|---|
| `--phi`, `--phi-root` | 1,618 и 1,272 | Золотое сечение и его квадратный корень задают шкалу шрифтов: шаг √φ даёт мелкие ступени для подписей, шаг φ даёт заголовки |
| `--font-size-base` | 16 пикселей | Размер по умолчанию в браузерах: шрифт не мельче 12 пикселей, масштаб пользователя в `rem` сохраняется |
| `--font-size-h1`, `--font-size-h2` | около 53 и 42 пикселей | Ступени `--step-5` и `--step-4` шкалы: 16 × φ² × √φ и 16 × φ² |
| `--spacing-small` … `--spacing-xlarge` | 8, 16, 24 и 40 пикселей | Числа Фибоначчи 1, 2, 3 и 5, умноженные на 8, поэтому отступы кратны сетке 8 пикселей. В примере условия последний отступ равен 48, в проекте взято 40 ради ряда Фибоначчи |
| `--space-5`, `--space-6` | 64 и 104 пикселя | Числа 8 и 13 ряда Фибоначчи для вертикальных отступов секций |
| `--container-max-width` | 1200 пикселей | Значение из условия работы: строка текста остаётся в пределах `--measure` (62 символа), колонки главного блока получают около 458 и 742 пикселей |
| `--target-size` | 48 пикселей | Размер цели нажатия выше минимума 24 пикселя из WCAG 2.2 (критерий 2.5.8) и удобен для пальца |
| `--header-height` | 64 пикселя | Равен `--space-5`, чтобы шапка укладывалась в сетку 8 пикселей |

Точки перелома заданы в пикселях в переменных `--breakpoint-small`, `--breakpoint-medium` и `--breakpoint-large` и продублированы в псевдонимах из условия. Переменные CSS нельзя использовать внутри условия `@media`, поэтому числа 576, 768 и 1024 записаны в `adaptive.css` напрямую, а тест сверяет их со списком допустимых точек.

### 3.4 Базовые стили

Файл `base.css` сбрасывает внешние отступы, задаёт `box-sizing: border-box`, шрифт, цвет и межстрочный интервал текста. Интервал равен 1,618 для основного текста, заголовки используют 1,15. Для всех интерактивных элементов определено видимое кольцо фокуса, класс `visually-hidden` скрывает текст только визуально, а правило `prefers-reduced-motion` отключает анимацию для пользователей, которым она мешает.

### 3.5 Шапка и бургер-меню

Шапка закреплена через `position: sticky`. На экранах уже 1024 пикселей навигация скрыта, а кнопка «Меню» раскрывает её без JavaScript: скрытый флажок `burger__input` соседствует с меткой и списком, поэтому правило `.burger__input:checked ~ .nav` показывает меню. Флажок остаётся доступным с клавиатуры, фокус подсвечивается на метке. С ширины 1024 пикселей бургер исчезает, и навигация превращается в горизонтальное меню на Flexbox.

### 3.6 Сетки Flexbox и Grid

Flexbox и Grid решают разные задачи, поэтому в проекте они работают вместе: Flexbox выстраивает содержимое по одной оси, Grid задаёт двумерную сетку.

#### 3.6.1 Flexbox

Flexbox применён там, где элементы идут рядом или друг под другом и выравниваются по одной оси:

- логотип в шапке (`.header__logo`), строка навигации (`.nav__list`) и ряд инструментов (`.header__tools`);
- ряды кнопок главного блока (`.hero__actions`) и сами кнопки (`.button`), у которых значок и подпись выравниваются по центру;
- список ссылок подвала (`.footer__list`);
- заголовок и мета-строка карточки (`.card__title`, `.card__meta`), вопрос аккордеона (`.faq__question`).

На телефоне навигация идёт колонкой, с ширины 1024 пикселей одной строкой (`flex-flow: row nowrap`).

#### 3.6.2 CSS Grid

Grid применён для двумерных раскладок:

- каркас страницы `.page` описан областями `header`, `main` и `footer` через `grid-template-areas` с одной колонкой и строками `auto 1fr auto`. Строка `1fr` прижимает подвал к низу окна на коротких страницах, как это делал прежний каркас на Flexbox. Боковой панели у публичных страниц нет, поэтому область `sidebar` из примера условия не нужна, а оболочка приложения с панелью шириной 224 пикселя описана отдельно в `app.css`;
- главный блок `.hero`: одна колонка на телефоне, `1fr 1.618fr` с ширины 1024 пикселей;
- сетка карточек `.cards`: одна, две и три колонки через `repeat(n, minmax(0, 1fr))`, значение `minmax(0, 1fr)` не даёт длинному слову растянуть колонку;
- тарифы `.plans` и факты главного блока `.hero__facts`;
- экран редактора: именованные области `toolbar`, `activity`, `sidebar`, `main`, `problems` и `status`, на широком экране добавляется колонка `sidebar`.

После перевода `.page` с Flexbox на Grid положение и размеры всех элементов сравнены с прежними на шести страницах при ширинах 375, 500, 800 и 1440 пикселей: различий нет.

### 3.7 Адаптивность

Реализованы три состояния по подходу mobile-first, они перечислены в таблице 3.

Точки перелома выбраны по содержимому страницы и по типичным устройствам, а не по моделям телефонов:

- 576 пикселей: граница между узким и широким телефоном, например при повороте экрана. С неё карточкам хватает места на две колонки, а подпись бургера становится видимой;
- 768 пикселей: ширина планшета в портретной ориентации. Шапка остаётся в одну строку с кнопкой «Меню», так как пять пунктов, язык и кнопка не помещаются рядом с логотипом;
- 1024 пикселя: планшет в альбомной ориентации и ноутбук. Хватает места для трёх колонок карточек, для главного блока в пропорции 1 к 1,618 и для горизонтального меню, поэтому бургер заменяется им.

Выбран подход mobile-first: базовые стили описывают телефон, а каждый запрос `min-width` только добавляет правила. Телефон не получает десктопных правил, которые затем пришлось бы отменять, а число переопределений в каскаде меньше, чем при подходе desktop-first с `max-width`. Точки заданы в пикселях, так как зависимость от размера шрифта пользователя здесь не нужна. В описании условия для десктопа названа граница 992 пикселя, в проекте взято 1024 как значение из примера медиазапросов в том же условии. Каждый запрос записан в `adaptive.css` одним блоком, повторы запрещает тест.

Таблица 3 – Точки перелома и поведение страницы

| Ширина | Состояние | Поведение |
|---|---|---|
| менее 576 пикселей | Телефон (базовые стили) | Одна колонка карточек, бургер-меню, кнопки на всю ширину |
| от 576 пикселей | Большой телефон и планшет | Две колонки карточек |
| от 768 пикселей | Планшет | Бургер-меню в одной строке с логотипом, три факта в ряд, форма с увеличенными отступами |
| от 1024 пикселей | Десктоп | Горизонтальное меню, три колонки карточек, главный блок и тарифы в пропорции золотого сечения, переключатель темы |

Мобильная версия страницы показана на рисунке 1.

![Главная страница на ширине 375 пикселей](figures/mobile-375.jpg)

Рисунок 1 – Главная страница DSLKit на экране шириной 375 пикселей

Планшетная версия с горизонтальным меню показана на рисунке 2.

![Главная страница на ширине 768 пикселей](figures/tablet-768.jpg)

Рисунок 2 – Главная страница DSLKit на экране шириной 768 пикселей

Десктопная версия показана на рисунке 3.

![Главная страница на ширине 1280 пикселей](figures/desktop-1280.jpg)

Рисунок 3 – Главная страница DSLKit на экране шириной 1280 пикселей

### 3.8 Тёмная тема

Тёмная тема переключается без JavaScript: правило `:root:has(.theme__input:checked)` заменяет значения цветовых переменных. Контраст всех пар текста и фона проверяется автоматическим тестом для обеих тем и соответствует уровню AA стандарта WCAG 2.2.

### 3.9 Кросс-браузерная совместимость

Flexbox и Grid поддерживаются всеми современными браузерами, поэтому запасные варианты для них не нужны. Для `color-mix()` перед каждым объявлением указано запасное значение, поэтому браузер без поддержки функции использует обычный цвет. Для `backdrop-filter` добавлен префикс `-webkit-`. Автопрефиксер не подключён, так как проект ориентирован на актуальные версии браузеров.

Сайт открыт в реальных браузерах, управление шло через puppeteer-core. Результаты приведены в таблице 4, подробный протокол лежит в `docs/metrics/browsers/README.md`.

Таблица 4 – Результаты проверки в браузерах

| Браузер | Версия | Проверка | Результат |
|---|---|---|---|
| Google Chrome | текущая | осмотр на 375, 768 и 1280 пикселей | макет верный |
| Mozilla Firefox | 157.0.1 | 20 сценариев на лендинге, в приложении и редакторе | 20 из 20 |
| Microsoft Edge | 155.0.4283.45 | те же 20 сценариев | 20 из 20 |
| Safari | не проверялся | нет устройства Apple | остаётся задачей приёмки |

В каждом браузере проверены загрузка страницы, переключатель темы, бургер-меню, формы, отсутствие горизонтальной прокрутки на 375 пикселей и отсутствие ошибок в консоли. Проверка нашла дефект: на 375 пикселей страница прокручивалась вбок, он исправлен правилом `overflow-x: clip` для `html` в `base.css`. Снимок лендинга в Firefox на 375 пикселей показан на рисунке 4.

![Лендинг в Firefox на ширине 375 пикселей](figures/firefox-landing-375.png)

Рисунок 4 – Лендинг DSLKit в Firefox на экране шириной 375 пикселей

Снимок лендинга в Edge на 1280 пикселей показан на рисунке 5.

![Лендинг в Edge на ширине 1280 пикселей](figures/edge-landing-1280.png)

Рисунок 5 – Лендинг DSLKit в Edge на экране шириной 1280 пикселей

### 3.10 Проверка и тестирование

Автоматические проверки собраны в тестах `labs/04-responsive-css`. Они подтверждают, что каждый класс из HTML имеет правило в стилях, что токены следуют золотому сечению, что отступы кратны 8 пикселям и образуют ряд Фибоначчи, что цвета проходят контраст AA в светлой и тёмной темах, что нет цветов вне файла переменных, что размер шрифта не меньше 12 пикселей, что используются только запросы `min-width` и точки перелома 576, 768 и 1024 и что ни один файл не содержит двух одинаковых запросов `@media`.

Каждый файл стилей проверен валидатором W3C CSS (профиль CSS 3.0 с SVG, предупреждения включены). Результаты приведены в таблице 5, полные ответы валидатора сохранены в `docs/metrics/css-validator`.

Таблица 5 – Результаты проверки валидатором W3C CSS

| Файл | Ошибки | Предупреждения |
|---|---|---|
| `variables.css` | 0 | 0 |
| `base.css` | 0 | 29 |
| `components.css` | 0 | 98 |
| `header.css` | 0 | 35 |
| `main.css` | 0 | 34 |
| `footer.css` | 0 | 9 |
| `pages.css` | 0 | 26 |
| `app.css` | 0 | 236 |
| `editor.css` | 0 | 170 |
| `adaptive.css` | 0 | 14 |

Почти все предупреждения одного вида: валидатор не может вычислить значения с `var()`, потому что они зависят от среды выполнения. Остальные сообщают о префиксах производителей (`-webkit-appearance`, индикаторы `progress`), об устаревшем свойстве `clip` в классе `visually-hidden`, оставленном как запасной вариант рядом с `clip-path`, и о записи `rect(0 0 0 0)` без запятых, которую понимают браузеры.

Страницы проверены валидатором W3C Nu. Геометрия всех элементов сравнивалась до и после перехода на mobile-first при ширинах 500, 800 и 1440 пикселей: различий не найдено. Тот же приём применён после перевода каркаса `.page` на Grid.

### 3.11 Фиксация изменений

Работа выполнена в ветке `feature/responsive-layout`. Коммит с реализацией: https://github.com/KsushaKhadzhinova/DSLKit-Project/commit/eb70a59. Сообщение коммита: `feat: implement responsive layout according to Figma design`.

## Заключение

Стили проекта DSLKit разнесены по файлам согласно методологии БЭМ и построены по подходу mobile-first. Реализованы три состояния страницы, бургер-меню без JavaScript, сетки на Flexbox и Grid, переменные CSS и тёмная тема. Золотое сечение заложено в шкалу размеров, отступы и колонки, а автоматические тесты не позволяют отклониться от него. Страница проверена в Chrome, Firefox и Edge, остаётся проверка в Safari на устройстве Apple.

## Приложение А – Листинг файла variables.css

```css
/* Design tokens: the one place for colours, type, spacing, radii and control sizes (docs/project/DESIGN-TOKENS.md).
   Light theme first, dark theme overrides the colour tokens. The golden ratio is the base of the scales:
   type grows by the square root of phi from 16 px (13, 16, 20, 26, 33, 42), spacing follows the Fibonacci numbers times 4 px (4, 8, 12, 20, 32, 52),
   radii are 5, 8 and 13 px, the code and the canvas split the work area 1 : 1.618. Raw colours and off-scale px values stay out of the other files. */
:root {
  --phi: 1.618;
  --phi-inverse: 0.618;
  --phi-root: 1.272;
  --weight-strong: 600;
  --tracking-display: -0.02em;

  /* Motion (Material 3 easing, Apple HIG: short, meaningful, never decorative; 150 to 300 ms): short, calm, transform and opacity only. Reduced motion switches it all off (motion.css, base.css). */
  --duration-fast: 150ms;
  --duration-base: 200ms;
  --duration-slow: 300ms;
  --ease-standard: cubic-bezier(0.2, 0, 0, 1);
  --ease-decelerate: cubic-bezier(0, 0, 0, 1);
  --ease-accelerate: cubic-bezier(0.3, 0, 1, 1);
  --reveal-distance: 8px;

  --color-primary: #2563eb;
  --color-primary-hover: #1d4ed8;
  --color-on-primary: #ffffff;
  --color-primary-text: #1d4ed8;
  --color-diagram-paper: #ffffff;
  --color-board-sticky: #fde68a;
  --color-board-sticky-text: #1c1f2e;
  --color-secondary: #e8efff;
  --color-accent: #15803d;
  --color-accent-text: #13763a;
  --color-background: #f8f9fc;
  --color-surface: #ffffff;
  --color-border: #dde1e9;
  --color-border-strong: #7b839a;
  --color-text: #1c1f2e;
  --color-text-light: #4a5068;
  --color-muted: #566074;
  --color-link: #1d4ed8;
  --color-error: #c81e1e;
  --color-diff-add: #177232;
  --color-warning: #a64b08;
  --color-code-background: #eef1f8;
  --color-code-text: #1c1f2e;
  --color-glow: rgb(37 99 235 / 0.16);
  --color-scrim: rgb(0 0 0 / 0.45);
  --shadow-small: 0 1px 2px rgb(28 31 46 / 0.06), 0 1px 3px rgb(28 31 46 / 0.1);
  --shadow-large: 0 8px 24px rgb(28 31 46 / 0.08), 0 24px 64px rgb(28 31 46 / 0.12);

  /* Two families only: Inter for the interface and JetBrains Mono for code. The fallbacks are metric-adjusted so the text does not jump (fonts.css). */
  --font-sans: 'Inter', 'Inter Fallback', system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif;
  --font-mono: 'JetBrains Mono', 'JetBrains Mono Fallback', ui-monospace, 'Cascadia Code', Consolas, 'Courier New', monospace;

  /* Type scale: base 16 px, ratio the square root of phi, rounded to whole pixels. 13 px is for secondary labels only (see the exceptions). */
  --step--1: 0.8125rem;
  --step-0: 1rem;
  --step-1: 1.25rem;
  --step-2: 1.625rem;
  --step-3: 2.0625rem;
  --step-4: 2.625rem;
  --step-5: 3.3125rem;
  /* Display sizes for headings: one step smaller on a phone. */
  --display-1: var(--step-3);
  --display-2: var(--step-2);

  --columns-golden: 1fr 1.618fr;
  --columns-golden-reverse: 1.618fr 1fr;

  /* Smallest readable text: never below 14 px (WCAG and the interface rules). */
  --text-small: 0.875rem;
  --text-label: var(--text-small);
  --line-body: 1.618;
  --line-heading: 1.272;

  /* Spacing: the Fibonacci numbers 1, 2, 3, 5, 8, 13 times 4 px. */
  --space-1: 0.25rem;
  --space-2: 0.5rem;
  --space-3: 0.75rem;
  --space-4: 1.25rem;
  --space-5: 2rem;
  --space-6: 3.25rem;
  --space-md: 1rem;
  --space-lg: 1.5rem;
  --space-xl: 3rem;

  --radius-small: 5px;
  --radius-medium: 8px;
  --radius-large: 13px;

  /* A wide screen gets a wider column, so the page does not float as a narrow strip in the middle */
  --container: clamp(1200px, 75vw, 1920px);
  --measure: 62ch;
  --header-height: 3.25rem;
  /* Control heights: 34 px for a mouse, 55 px on the landing page, 44 px for a finger (touch devices and phones, WCAG 2.5.8 and the interface rules). */
  --control-height-mouse: 34px;
  --control-height-touch: 44px;
  --control-height: var(--control-height-touch);
  --control-height-large: 55px;
  --target-size-small: var(--control-height);
  --target-size: var(--control-height);
  --control-compact: var(--control-height);
  --control-regular: var(--control-height);
  --control-large: var(--control-height-large);
  /* One radius per kind of surface: controls, panels (cards, forms, dialogs), pills. */
  --radius-control: var(--radius-small);
  --radius-panel: var(--radius-medium);
  --radius-dialog: var(--radius-large);
  --radius-pill: 62.4375rem;
  --focus-ring: 0 0 0 3px var(--color-background), 0 0 0 5px var(--color-primary);

  --breakpoint-small: 576px;
  --breakpoint-medium: 768px;
  --breakpoint-large: 1024px;

  /* Names required by the lab assignment; they alias the golden-ratio scales above. */
  --font-family-main: var(--font-sans);
  --font-size-base: 1rem;
  --font-size-h1: var(--step-5);
  --font-size-h2: var(--step-4);
  --spacing-small: var(--space-2);
  --spacing-medium: var(--space-3);
  --spacing-large: var(--space-4);
  --spacing-xlarge: var(--space-5);
  --container-max-width: var(--container);
  --breakpoint-mobile: 576px;
  --breakpoint-tablet: 768px;
  --breakpoint-desktop: 1024px;
}

/* Wider screens: the display headings step up one step. */
@media (min-width: 576px) {
  :root {
    --display-1: var(--step-4);
    --display-2: var(--step-3);
  }
}

/* A mouse needs a 34 px control with a 40 px hit area; a finger needs 44 px, so touch devices and phones keep the touch size (WCAG 2.5.8). */
@media (min-width: 768px) and (pointer: fine) {
  :root {
    --control-height: var(--control-height-mouse);
    --target-size: 40px;
    --target-size-small: 40px;
  }
}

/* Dark theme: the checkbox in the header switches it without JavaScript. */
:root:has(.theme__input:checked),
:root[data-theme='dark'] {
  --color-primary: #8bb0ff;
  --color-primary-hover: #a8c4ff;
  --color-on-primary: #11111b;
  --color-primary-text: #8bb0ff;
  --color-secondary: #27304d;
  --color-accent: #22c55e;
  --color-accent-text: #4ade80;
  --color-background: #1e1e2e;
  --color-surface: #181825;
  --color-border: #313244;
  --color-border-strong: #7f849c;
  --color-text: #cdd6f4;
  --color-text-light: #a6adc8;
  --color-muted: #9399b2;
  --color-link: #8bb0ff;
  --color-error: #f38ba8;
  --color-diff-add: #a6e3a1;
  --color-warning: #fab387;
  --color-code-background: #11111b;
  --color-code-text: #cdd6f4;
  --color-glow: rgb(139 176 255 / 0.14);
  --shadow-small: 0 1px 2px rgb(0 0 0 / 0.3);
  --shadow-large: 0 8px 24px rgb(0 0 0 / 0.35), 0 24px 64px rgb(0 0 0 / 0.4);
  color-scheme: dark;
}

/* More contrast requested by the system (prefers-contrast: more): text and borders go to the strongest steps, the soft borders and the glow become solid. */
@media (prefers-contrast: more) {
  :root {
    --color-text-light: var(--color-text);
    --color-muted: var(--color-text);
    --color-border: var(--color-border-strong);
    --color-glow: transparent;
  }
}
```

## Приложение Б – Листинг файла base.css

```css
*,
*::before,
*::after {
  box-sizing: border-box;
}

html {
  /* The base of the scales is 16 px (the browser default), so rem values are the design pixels divided by 16. */
  font-size: 100%;
  overflow-x: clip;
  scroll-padding-top: calc(var(--header-height) + var(--space-3));
  -webkit-text-size-adjust: 100%;
  text-size-adjust: 100%;
}

body {
  margin: 0;
  background: var(--color-background);
  color: var(--color-text);
  font-family: var(--font-sans);
  font-size: var(--step-0);
  line-height: var(--line-body);
  text-rendering: optimizeLegibility;
  -webkit-font-smoothing: antialiased;
}

h1,
h2,
h3,
h4,
p,
ul,
ol,
figure,
dl,
dd,
blockquote,
fieldset {
  margin: 0;
}

ul,
ol {
  padding: 0;
  list-style: none;
}

h1 {
  font-size: var(--display-1);
  letter-spacing: var(--tracking-display);
}

h2 {
  font-size: var(--display-2);
  letter-spacing: var(--tracking-display);
}

h3 {
  font-size: var(--step-1);
}

h4 {
  font-size: var(--step-0);
}

h1,
h2,
h3,
h4 {
  font-weight: var(--weight-strong);
  overflow-wrap: break-word;
  hyphens: manual;
  line-height: var(--line-heading);
  text-wrap: balance;
}

p {
  text-wrap: pretty;
}

img,
svg {
  display: block;
  max-width: 100%;
}

a {
  color: var(--color-link);
  text-decoration-thickness: 1px;
  text-underline-offset: 0.2em;
}

a:hover {
  text-decoration-thickness: 2px;
}

button,
input,
select,
textarea {
  font: inherit;
  color: inherit;
}

button {
  cursor: pointer;
}

address {
  font-style: normal;
}

small {
  font-size: var(--text-small);
}

code,
kbd,
pre {
  font-family: var(--font-mono);
  font-size: var(--text-small);
  font-feature-settings: 'zero';
}

kbd {
  padding: 2px var(--space-2);
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-small);
  background: var(--color-surface);
  color: var(--color-text-light);
  font-size: var(--text-small);
  line-height: var(--line-heading);
}

progress {
  accent-color: var(--color-primary);
}

summary {
  cursor: pointer;
}

dialog {
  color: var(--color-text);
}

time {
  white-space: nowrap;
}

[hidden] {
  display: none !important;
}

::selection {
  background: var(--color-secondary);
  color: var(--color-text);
}

:focus-visible {
  outline: 2px solid transparent;
  box-shadow: var(--focus-ring);
  border-radius: var(--radius-small);
}

/* Utilities shared by every page */
.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  border: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  clip-path: inset(50%);
  white-space: nowrap;
}

.skip-link {
  position: fixed;
  top: var(--space-2);
  left: var(--space-2);
  z-index: 1000;
  display: inline-flex;
  align-items: center;
  min-height: var(--target-size-small);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-small);
  background: var(--color-primary);
  color: var(--color-on-primary);
  font-weight: 600;
  transform: translateY(-200%);
}

.skip-link:focus {
  transform: translateY(0);
}

.icon {
  flex: none;
  width: 1.25rem;
  height: 1.25rem;
}

.badge {
  display: inline-flex;
  align-items: center;
  padding: 0.125rem var(--space-2);
  border-radius: var(--radius-small);
  background: var(--color-secondary);
  color: var(--color-link);
  font-size: var(--text-small);
  font-weight: 600;
  line-height: var(--line-heading);
  white-space: nowrap;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  align-items: center;
}

.link {
  color: var(--color-link);
  font-weight: 600;
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    scroll-behavior: auto !important;
    transition-duration: 0.01ms !important;
  }
}

@media (prefers-reduced-motion: no-preference) {
  html {
    scroll-behavior: smooth;
  }
}

/* Elements that have no class of their own still get explicit rules. */
option {
  background: var(--color-surface);
  color: var(--color-text);
}

span {
  font: inherit;
}

button > span,
a > span,
label > span {
  line-height: inherit;
}

.file-tree > li,
.templates > li,
.canvas__history > li {
  margin: 0;
  list-style: none;
}

.icon path,
.icon g,
.icon circle,
.icon rect,
.icon line {
  stroke-linecap: round;
  stroke-linejoin: round;
}

/* Printing a page of the site: no navigation and no switches, dark text on white */
@media print {
  .header,
  .footer,
  .skip-link,
  .theme,
  .burger__button {
    display: none;
  }

  body {
    color: black;
    background: white;
  }
}

/* Text at 200% on a 375 px screen: long words wrap instead of widening the page, grid and form children may shrink */
h1,
h2,
h3,
h4,
p,
label,
dt,
dd,
summary,
.button {
  overflow-wrap: anywhere;
}

.hero__content,
.hero__figure,
.policy,
.plan,
.form,
.form__field,
.error {
  min-width: 0;
}

.form__input {
  max-width: 100%;
  min-width: 0;
}
```

## Приложение В – Листинг файла header.css

```css
.header {
  grid-area: header;
  position: sticky;
  top: 0;
  z-index: 100;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-surface);
}

.header__inner {
  display: grid;
  grid-template-columns: 1fr auto auto;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
  max-width: calc(var(--container) + var(--space-4) * 2);
  padding-inline: max(var(--space-4), env(safe-area-inset-left, 0px)) max(var(--space-4), env(safe-area-inset-right, 0px));
  min-height: var(--header-height);
  margin-inline: auto;
}

.header__logo {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--color-text);
  font-size: var(--step-1);
  font-weight: var(--weight-strong);
  letter-spacing: var(--tracking-display);
  text-decoration: none;
}

.header__logo-image {
  width: 2rem;
  height: 2rem;
}

.header__logo-text {
  line-height: 1;
}

/* Burger: a visually hidden checkbox keeps keyboard access */
.burger__input {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  opacity: 0;
  clip-path: inset(50%);
}

.burger__button {
  display: inline-flex;
  grid-column: 3;
  grid-row: 1;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--target-size);
  padding: 0 var(--space-3);
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-small);
  cursor: pointer;
  font-weight: 600;
}

.burger__input:focus-visible + .burger__button {
  outline: 2px solid transparent;
  box-shadow: var(--focus-ring);
}

.burger__icon,
.burger__icon::before,
.burger__icon::after {
  display: block;
  width: 1.125rem;
  height: 0.125rem;
  border-radius: var(--radius-small);
  background: currentColor;
  transition: transform 200ms ease;
}

.burger__icon {
  position: relative;
}

.burger__icon::before,
.burger__icon::after {
  content: '';
  position: absolute;
  left: 0;
}

.burger__icon::before {
  top: -6px;
}

.burger__icon::after {
  top: 0.375rem;
}

.burger__input:checked + .burger__button .burger__icon {
  background: transparent;
}

.burger__input:checked + .burger__button .burger__icon::before {
  top: 0;
  transform: rotate(45deg);
}

.burger__input:checked + .burger__button .burger__icon::after {
  top: 0;
  transform: rotate(-45deg);
}

.burger__label {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  line-height: 1;
}

/* Navigation: a collapsed panel on small screens, a row from 1024 px */
.nav {
  display: none;
  grid-column: 1 / -1;
  grid-row: 2;
  padding-bottom: var(--space-3);
}

.burger__input:checked ~ .nav {
  display: block;
}

.nav__list {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: var(--space-2);
}

.nav__link {
  display: inline-flex;
  align-items: center;
  min-height: var(--target-size);
  padding: 0 var(--space-3);
  border-radius: var(--radius-small);
  color: var(--color-text-light);
  font-size: var(--step-0);
  font-weight: 600;
  text-decoration: none;
  transition:
    background-color 160ms ease,
    color 160ms ease;
}

.nav__link:hover {
  background: var(--color-secondary);
  color: var(--color-text);
}

.header__tools {
  display: flex;
  grid-column: 2;
  grid-row: 1;
  align-items: center;
  gap: var(--space-2);
}

.header__lang {
  display: none;
  align-items: center;
  min-height: var(--target-size-small);
  padding: 0 var(--space-2);
  color: var(--color-text-light);
  font-size: var(--text-small);
  font-weight: 600;
  text-decoration: none;
}

.header__lang:hover {
  color: var(--color-text);
}

.theme__input {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  opacity: 0;
  clip-path: inset(50%);
}

.theme__button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--target-size);
  height: var(--target-size);
  padding: 0;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-pill);
  color: var(--color-text-light);
  cursor: pointer;
  font-size: var(--text-label);
  font-weight: 600;
  white-space: nowrap;
  transition:
    background-color 160ms ease,
    color 160ms ease;
}

.theme__button:hover {
  background: var(--color-secondary);
  color: var(--color-text);
}

.theme__input:focus-visible + .theme__button {
  outline: 2px solid transparent;
  box-shadow: var(--focus-ring);
}

.theme__input:checked + .theme__button {
  background: var(--color-secondary);
  color: var(--color-text);
}

.theme__icon {
  flex: none;
}

.theme__label {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.theme__icon--sun,
.theme__input:checked + .theme__button .theme__icon--moon {
  display: none;
}

.theme__input:checked + .theme__button .theme__icon--sun {
  display: block;
}

.header__cta {
  display: none;
  min-height: var(--target-size-small);
  padding: 0 var(--space-3);
  font-size: var(--text-small);
}
```

## Приложение Г – Листинг файла main.css

```css
.page {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto 1fr auto;
  grid-template-areas:
    'header'
    'main'
    'footer';
  min-height: 100vh;
  overflow-x: clip;
}

.main {
  grid-area: main;
  width: 100%;
  max-width: calc(var(--container) + var(--space-4) * 2);
  padding-inline: var(--space-4);
  margin-inline: auto;
}

/* Hero: text and product window are split by the golden ratio (1 : 1.618) */
.hero {
  position: relative;
  isolation: isolate;
  display: grid;
  grid-template-columns: 1fr;
  align-items: center;
  gap: var(--space-5);
  padding-block: var(--space-6) var(--space-5);
}

.hero__content {
  display: grid;
  justify-items: start;
  gap: var(--space-4);
}

.hero__badge {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  padding: 0.25rem var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-pill);
  background: var(--color-surface);
  color: var(--color-text-light);
  font-size: var(--text-small);
  font-weight: 600;
}

.hero__badge::before {
  content: '';
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: var(--color-accent);
}

.hero__title {
  font-size: var(--display-1);
  font-weight: var(--weight-strong);
  letter-spacing: var(--tracking-display);
}

.hero__lead {
  max-width: var(--measure);
  color: var(--color-text-light);
  font-size: var(--step-1);
}

.hero__cta {
  display: grid;
  gap: var(--space-3);
  justify-items: start;
}

.hero__cta-note {
  margin: 0;
  color: var(--color-text-light);
  font-size: var(--text-small);
}

.hero__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
}

.hero__note {
  color: var(--color-muted);
  font-size: var(--text-small);
}

.hero__facts {
  display: grid;
  grid-template-columns: 1fr;
  gap: var(--space-4);
  width: 100%;
  padding-top: var(--space-4);
  border-top: 1px solid var(--color-border);
}

.hero__fact {
  display: grid;
  gap: 0.25rem;
}

.hero__fact-value {
  color: var(--color-link);
  font-size: var(--display-2);
  font-weight: var(--weight-strong);
  letter-spacing: var(--tracking-display);
  line-height: 1;
}

.hero__fact-label {
  color: var(--color-text-light);
  font-size: var(--text-small);
}

.hero__figure {
  display: grid;
  gap: var(--space-3);
}

.hero__image {
  width: 100%;
  height: auto;
  aspect-ratio: 1.618;
  border-radius: var(--radius-medium);
  box-shadow: var(--shadow-large);
}

.hero__caption {
  color: var(--color-muted);
  font-size: var(--text-small);
  text-align: center;
}

/* Sections */
.section {
  padding-block: var(--space-5);
}

.section__title {
  margin-bottom: var(--space-3);
  font-size: var(--display-2);
  font-weight: var(--weight-strong);
  letter-spacing: var(--tracking-display);
}

.section__lead {
  max-width: var(--measure);
  margin-bottom: var(--space-5);
  color: var(--color-text-light);
  font-size: var(--step-1);
}

.section > .cards,
.section > .steps,
.section > .plans {
  margin-top: var(--space-5);
}

.section > .section__lead + .cards {
  margin-top: 0;
}

/* The link under a list of cards: the list is not the whole set, the link leads to the rest. */
.section__more {
  margin-top: var(--space-4);
}

.section__more .card__link {
  display: inline-flex;
  align-items: center;
  min-block-size: var(--control-height-touch);
}
```

## Приложение Д – Листинг файла footer.css

```css
.footer {
  grid-area: footer;
  margin-top: var(--space-5);
  border-top: 1px solid var(--color-border);
  background: var(--color-surface);
}

.footer__inner {
  display: grid;
  gap: var(--space-2);
  width: 100%;
  max-width: calc(var(--container) + var(--space-4) * 2);
  padding-inline: max(var(--space-4), env(safe-area-inset-left, 0px)) max(var(--space-4), env(safe-area-inset-right, 0px));
  margin-inline: auto;
  padding-block: var(--space-4) max(var(--space-4), env(safe-area-inset-bottom, 0px));
}

.footer__list {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-4);
}

.footer__link {
  display: inline-flex;
  align-items: center;
  min-height: 1.5rem;
  color: var(--color-text-light);
  text-decoration: none;
}

.footer__link:hover {
  color: var(--color-link);
  text-decoration: underline;
}

.footer__address,
.footer__copy {
  color: var(--color-muted);
  font-size: var(--text-small);
}
```

## Приложение Е – Листинг файла adaptive.css

```css
/* Mobile first: the base styles describe a phone, wider screens add to them.
   Breakpoints: 576, 768 and 1024 px. */
@media (min-width: 576px) {
  .plans--four {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .error {
    margin-inline: auto;
  }

  .error .button {
    justify-self: start;
  }

  .hero__actions .button {
    flex: 0 0 auto;
  }

  .cards {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .burger__label {
    position: static;
    width: auto;
    height: auto;
    overflow: visible;
    clip-path: none;
  }
}

@media (min-width: 768px) {
  .header__lang,
  .header__cta {
    display: inline-flex;
  }

  .hero__facts {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .section {
    padding-block: var(--space-6);
  }

  .form {
    padding: var(--space-5);
  }

  .form__submit {
    justify-self: start;
  }
}

@media (min-width: 1024px) {
  .page {
    --header-height: 4rem;
  }

  html:has(.page) {
    scroll-padding-top: 6rem;
  }

  /* From 1024 px the navigation joins the header in one row; below that it is the collapsed panel behind the Menu button, so the header is one row */
  /* the menu keeps its distance from the logo on a 1024 px screen */
  .header__inner .nav__list {
    gap: 0;
  }

  .header__inner .nav__link {
    padding: 0 var(--space-1);
    font-size: var(--text-small);
  }

  .header__inner {
    grid-template-columns: auto 1fr auto;
    gap: var(--space-4);
  }

  .burger__input,
  .burger__button {
    display: none;
  }

  .header__tools {
    grid-column: 3;
    grid-row: 1;
  }

  .nav {
    display: block;
    grid-column: auto;
    grid-row: auto;
    padding-bottom: 0;
  }

  .nav__list {
    flex-flow: row nowrap;
    align-items: center;
    gap: 0;
    justify-content: center;
  }

  .nav__link {
    min-height: var(--target-size-small);
    padding: 0 var(--space-1);
    font-size: var(--text-small);
    white-space: nowrap;
  }

  .hero {
    grid-template-columns: var(--columns-golden);
    gap: var(--space-6);
    padding-block: var(--space-6) var(--space-6);
  }

  .plans {
    grid-template-columns: var(--columns-golden);
  }

  .plans--four {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .cards {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

/* Touch targets: every control is at least 44 x 44 px (WCAG 2.5.8 asks 24 px, the interface rules of the project ask 44 px). */
.header__logo,
.nav__link,
.footer__link,
.card__link,
.template-card__link,
.project-card__link,
.app-topbar__logo,
.editor-toolbar__logo,
.canvas__engine-link,
.problems__location,
.review__location {
  display: inline-flex;
  align-items: center;
  min-height: var(--target-size-small);
}

.filter__chip,
.app-topbar__new,
.app-topbar__search-input,
.sort__select,
.settings-row__select,
.editor-tabs__tab,
.problems__tab,
.editor-segmented__button,
.canvas__history-item {
  min-height: var(--target-size-small);
}

.app-topbar__avatar,
.app-topbar__search-button,
.project-card__menu,
.editor-activity__button,
.editor-tabs__close {
  min-width: var(--target-size-small);
  min-height: var(--target-size-small);
}

.app-topbar__logo {
  min-width: var(--target-size-small);
  justify-content: center;
}

.problems__location {
  align-self: center;
  min-width: var(--target-size-small);
  justify-content: center;
}

.template-card__link {
  min-width: var(--target-size-small);
}

/* Below 1024 px the header of the site takes two rows: a control scrolled into view must stop under it, not behind its links. */

/* A group of settings is already a panel: a form inside it has no second frame. */
.settings-group .form {
  padding: 0;
  border: 0;
  box-shadow: none;
}

.docs__article {
  padding-block: var(--space-3) var(--space-5);
}

.settings-row__select {
  max-width: 100%;
  min-width: min(14rem, 100%);
}

.decision__head,
.decision__row-head {
  overflow-wrap: anywhere;
}

/* Titles of inner pages are calmer than the first screen, so long words do not break. */
.page h1.section__title {
  font-size: var(--display-2);
}
```

## Приложение Ж – Листинг файла style.css

```css
@import url('variables.css');
@import url('fonts.css');
@import url('base.css');
@import url('components.css');
@import url('header.css');
@import url('main.css');
@import url('footer.css');
@import url('pages.css');
@import url('app.css');
@import url('auth.css');
@import url('editor.css');
@import url('expert.css');
@import url('board.css');
@import url('report-issue.css');
@import url('share.css');
@import url('comments.css');
@import url('clarify.css');
@import url('review.css');
@import url('adaptive.css');
@import url('orientation.css');
@import url('phone.css');
@import url('navigation.css');
@import url('spacing.css');
@import url('motion.css');
```
