# Лабораторная работа №3. Создание семантической HTML-разметки

## 1 Цель работы

Освоить принципы семантической HTML-разметки, основы веб-доступности и микроразметку Schema.org. Сформировать навыки создания валидной структурированной разметки на примере проекта DSLKit, веб-редактора диаграмм как кода, тематика которого соответствует направлению SaaS и будущему курсовому проекту.

## 2 Краткие теоретические сведения

**Семантическая разметка.** Теги описывают смысл содержимого, а не внешний вид: `header`, `nav`, `main`, `article`, `section`, `aside`, `footer`. Такая структура понятна поисковым системам, программам чтения с экрана и разработчикам, а стили добавляются отдельно.

**Иерархия заголовков.** На странице один заголовок первого уровня, остальные уровни вложены без пропусков. Программы чтения с экрана строят по заголовкам оглавление, а поисковые системы определяют по ним тему разделов.

**Основы доступности.** Каждое изображение получает текстовую альтернативу `alt`, декоративные изображения помечаются пустым значением, ссылки имеют осмысленный текст, поля форм связаны с подписями, а ссылка пропуска навигации (skip-link) позволяет сразу перейти к основному содержимому.

**Микроразметка Schema.org.** Атрибуты `itemscope`, `itemtype` и `itemprop` описывают объект и его свойства словарём Schema.org. Поисковые системы используют эти данные для расширенных результатов выдачи.

**Валидация.** Проверка валидатором W3C показывает нарушения синтаксиса и модели содержимого. Валидная разметка одинаково обрабатывается разными браузерами.

## 3 Ход работы

### 3.1 Выбор и анализ макета

Макет подготовлен в Figma и сохранён в виде SVG-файлов в папке `site/design/figma`. Ссылка на файл хранится в `site/design/figma-link.txt`, цвета и шрифты записаны в `site/design/design-tokens.txt`. Макет соответствует теме SaaS: главная страница сервиса с примером продукта, нотациями, тарифами, вопросами и ответами и формой записи в бету.

Анализ выделил семантические блоки: шапка с логотипом, навигацией и действиями, главный блок с изображением продукта, секции «Нотации», «Как это работает», «Для кого», «Тарифы», «Вопросы и ответы», форма записи и подвал. Изображения экспортированы в папку `site/images`.

### 3.2 Структура документа

Страница `site/index.html` начинается с ссылки пропуска навигации, которая ведёт к элементу `main` с идентификатором `main`. Далее идут `header`, `main` и `footer`. Для языковых версий создана страница `site/en/index.html` с той же структурой, переключатель языка и атрибуты `hreflang`. Для кодов ответа 400, 403, 404, 405 и 500 подготовлены страницы в папке `site/errors`, а для списка ожидания страницы `thanks.html` и `privacy.html`.

### 3.3 Семантические теги

Главная страница использует 15 разных семантических тегов, перечисленных в таблице 1. Условие требовало не менее восьми.

Таблица 1 – Семантические теги главной страницы

| Тег | Назначение | Пример на странице |
|---|---|---|
| `header` | Шапка сайта | Логотип, навигация, действия |
| `nav` | Блок навигации | Основное и нижнее меню |
| `main` | Основное содержимое | Все секции страницы |
| `section` | Тематический раздел с заголовком | «Нотации», «Тарифы» |
| `article` | Самостоятельный блок | Карточка нотации, тариф |
| `aside` | Второстепенная информация | Примечание к тарифам |
| `footer` | Подвал | Ссылки и контакты |
| `figure`, `figcaption` | Иллюстрация с подписью | Изображение редактора |
| `time` | Дата в машиночитаемом виде | Дата обновления тарифов |
| `address` | Контактная информация | Адрес электронной почты |
| `details`, `summary` | Раскрывающийся блок | Вопросы и ответы |
| `fieldset`, `legend` | Группа полей формы | «Контакты», «Ваш проект» |

### 3.4 Иерархия заголовков

Каждая страница содержит один заголовок первого уровня. На главной это «Пишите код — получайте диаграмму», секции получают заголовки второго уровня, карточки и шаги заголовки третьего. Пропусков уровней нет, это проверяет автоматический тест для всех 16 страниц сайта.

### 3.5 Доступность

Все изображения имеют атрибут `alt`: изображение редактора описано полным предложением, декоративные значки нотаций имеют пустое значение. Тексты ссылок осмысленные, например «Записаться в бету: UML». Каждое поле формы связано с подписью через `label` и `for`, группы полей оформлены через `fieldset` и `legend`, подсказки подключены атрибутом `aria-describedby`. Кнопки со значками имеют текстовые названия `aria-label`. Ссылка пропуска навигации есть на каждой странице и ведёт к существующему элементу `main`.

### 3.6 БЭМ

Классы построены по методологии БЭМ: блок `card`, элемент `card__title`, модификатор `button--primary`. Тест проверяет, что все имена классов на всех страницах соответствуют схеме «блок, элемент, модификатор» в нижнем регистре через дефис.

### 3.7 Микроразметка Schema.org

Для проекта выбран тип `SoftwareApplication`, потому что страница описывает программный продукт. В разметке используются свойства из таблицы 2.

Таблица 2 – Микроразметка Schema.org главной страницы

| Тип | Свойства |
|---|---|
| `SoftwareApplication` | `name`, `applicationCategory`, `operatingSystem`, `url`, `description`, `image`, `offers` |
| `Offer` | `price`, `priceCurrency`, `availability`, `url` |
| `FAQPage` | `mainEntity` |
| `Question` | `name`, `acceptedAnswer` |
| `Answer` | `text` |

Отзывы и оценки в разметку не добавлены, так как реальных отзывов пока нет, а выдумывать их недопустимо. Поэтому расширенный результат Google для программных приложений недоступен.

### 3.8 Проверка валидности

Страница проверена валидатором W3C Nu Html Checker (версия vnu 26.10.12, указана на снимке) в режиме «Check by text input»: исходный код вставлен в поле ввода, потому что сайт не опубликован и проверка по адресу невозможна. Показаны только ошибки и предупреждения. Дата проверки на снимке не отображается, файл снимка добавлен в репозиторий 14 октября 2026 года. Результат показан на рисунке 1: ошибок и предупреждений нет. Код передан в валидатор без отступов, на содержимое это не влияет.

![Результат проверки главной страницы в валидаторе W3C](figures/w3c-validator.jpg)

Рисунок 1 – Результат проверки W3C Nu Html Checker: ошибок и предупреждений нет

Все 15 страниц сайта проверены тем же сервисом и тем же способом, вставкой кода, с нулевым числом ошибок и предупреждений. Остаются только информационные сообщения о слэше в пустых элементах, на работу страниц они не влияют.

### 3.9 Проверка микроразметки

Для проверки микроразметки использован валидатор Schema.org (validator.schema.org), код страницы вставлен в поле ввода. Результат показан на рисунке 2: обнаружены 2 элемента, SoftwareApplication и FAQPage, ошибок 0 и предупреждений 0. Интерфейс на снимке польский, дата проверки на нём не отображается, файл снимка добавлен в репозиторий 14 октября 2026 года.

![Результат проверки микроразметки в валидаторе Schema.org](figures/schema-org-validator.jpg)

Рисунок 2 – Результат проверки микроразметки: объекты SoftwareApplication и FAQPage без ошибок

Google Rich Results Test не запускался: сайт не опубликован, домен `dslkit.io` пока не куплен. Проверка в этом инструменте остаётся задачей после публикации, результатов по нему в отчёте нет.

### 3.10 Автоматические тесты

Для разметки написаны тесты, проверяющие на всех страницах: наличие языка, заголовка и метатегов, один заголовок первого уровня без пропусков, атрибуты `alt`, ссылку пропуска навигации, уникальность идентификаторов, целостность якорей и ссылок на элементы, подписи полей, осмысленные тексты ссылок, имена классов по БЭМ, обязательные свойства микроразметки, соответствие русской и английской версий, атрибуты `hreflang` и `canonical`, карту сайта и файл `robots.txt`. Покрытие кода проверок равно 100 процентов.

### 3.11 Структура проекта

Файлы проекта находятся в папках `site` (страницы, стили, скрипты, изображения, макеты), `labs` (лабораторные работы) и `tools` (инструменты). Страницы приложения для следующих работ лежат в `site/app`. Структура папки `site` и семантические блоки главной страницы показаны на рисунке 3, он построен по фактическим файлам и разметке `site/index.html`.

![Структура проекта и семантические блоки главной страницы](figures/project-structure.svg)

Рисунок 3 – Структура папки site и семантические блоки страницы index.html

### 3.12 Фиксация изменений

Работа выполнена в ветке `feature/semantic-markup`. Коммит: https://github.com/KsushaKhadzhinova/DSLKit-Project/commit/a2b85e0. Сообщение коммита: `feat: add semantic HTML markup with Schema.org for a SaaS diagram editor`.

## Заключение

Создана семантическая разметка главной страницы DSLKit и сопутствующих страниц: русская и английская версии, страницы ошибок, политика и подтверждение записи. Использовано 15 семантических тегов, соблюдены иерархия заголовков и требования доступности, добавлена микроразметка SoftwareApplication, Offer и FAQPage. Валидаторы W3C и Schema.org не нашли ошибок, автоматические тесты проверяют разметку на всех страницах. Google Rich Results Test не запускался, так как сайт не опубликован и домен не куплен.

## Приложение А – Листинг файла index.html

```html
<!doctype html>
<html lang="ru">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <title>DSLKit: диаграммы как код. UML, BPMN, ERD, DFD, IDEF0</title>
    <meta
      name="description"
      content="DSLKit – веб-редактор диаграмм как кода. Опишите схему текстом на DSL и получите UML, BPMN, ERD, DFD, IDEF0 и сети Петри. Пробуйте без регистрации и бесплатно."
    />
    <meta name="theme-color" content="#2563eb" />
    <link rel="canonical" href="https://dslkit.app/" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="DSLKit" />
    <meta property="og:title" content="DSLKit: диаграммы как код. UML, BPMN, ERD, DFD, IDEF0" />
    <meta
      property="og:description"
      content="DSLKit – веб-редактор диаграмм как кода. Опишите схему текстом на DSL и получите UML, BPMN, ERD, DFD, IDEF0 и сети Петри. Пробуйте без регистрации и бесплатно."
    />
    <meta property="og:url" content="https://dslkit.app/" />
    <meta property="og:locale" content="ru_RU" />
    <meta property="og:locale:alternate" content="en_US" />
    <link rel="alternate" hreflang="ru" href="https://dslkit.app/" />
    <link rel="alternate" hreflang="en" href="https://dslkit.app/en/" />
    <link rel="alternate" hreflang="x-default" href="https://dslkit.app/" />
    <link rel="icon" href="images/favicon.svg" type="image/svg+xml" />
    <link rel="manifest" href="manifest.webmanifest" />
    <meta name="theme-color" content="#2563eb" />
    <link rel="stylesheet" href="css/style.css" />
  </head>
  <body class="page">
    <a class="skip-link" href="#main">Перейти к основному содержимому</a>
    <header class="header">
      <div class="header__inner">
        <a class="header__logo" href="./">
          <img class="header__logo-image" src="images/logo.svg" alt="" width="32" height="32" />
          <span class="header__logo-text">DSLKit</span>
        </a>
        <input class="burger__input" type="checkbox" id="burger-toggle" />
        <label class="burger__button" for="burger-toggle">
          <span class="burger__label">Меню</span>
          <span class="burger__icon" aria-hidden="true"></span>
        </label>
        <nav class="nav" aria-label="Основная навигация">
          <ul class="nav__list">
            <li class="nav__item"><a class="nav__link" href="#notations">Нотации</a></li>
            <li class="nav__item"><a class="nav__link" href="#how">Как это работает</a></li>
            <li class="nav__item"><a class="nav__link" href="#tools">Разделы</a></li>
            <li class="nav__item"><a class="nav__link" href="#pricing">Тарифы</a></li>
            <li class="nav__item"><a class="nav__link" href="#faq">Вопросы и ответы</a></li>
            <li class="nav__item nav__item--auth">
              <div class="auth" data-auth data-home="./">
                <a class="button auth__button" href="app/login.html" data-auth-guest>Войти</a>
                <a class="button auth__button" href="app/register.html" data-auth-guest>Регистрация</a>
                <a class="auth__link" href="app/dashboard.html" data-auth-user hidden><span data-auth-name>Аккаунт</span></a>
                <button type="button" class="button auth__button" data-auth-logout data-auth-user hidden>Выйти</button>
              </div>
            </li>
          </ul>
        </nav>
        <div class="header__tools">
          <a class="header__lang" href="en/" hreflang="en" lang="en">English</a>
          <input class="theme__input" type="checkbox" id="theme-toggle" />
          <label class="theme__button" for="theme-toggle" title="Тёмная тема"
            ><svg class="theme__icon theme__icon--moon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
              <path
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"
              /></svg
            ><svg class="theme__icon theme__icon--sun" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
              <circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2" />
              <path
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"
              /></svg
            ><span class="theme__label">Тёмная тема</span></label
          >
          <a class="button header__cta" href="app/editor.html">Создать</a>
        </div>
      </div>
    </header>
    <main class="main" id="main">
      <section class="hero" aria-labelledby="hero-title" itemscope itemtype="https://schema.org/SoftwareApplication">
        <meta itemprop="name" content="DSLKit" />
        <meta itemprop="applicationCategory" content="DeveloperApplication" />
        <meta itemprop="operatingSystem" content="Web" />
        <meta itemprop="url" content="https://dslkit.app/" />
        <div class="hero__content">
          <h1 class="hero__title" id="hero-title">Пишите код, получайте диаграмму</h1>
          <p class="hero__lead" itemprop="description">
            Веб-редактор диаграмм как кода: опишите схему текстом на DSL, а DSLKit проверит её по правилам нотации и нарисует.
          </p>
          <div class="hero__cta">
            <a class="button button--primary button--hero" href="app/editor.html">Создать диаграмму</a>
            <p class="hero__cta-note">
              Откроется редактор: на широком экране код слева, диаграмма справа, на телефоне два режима, «Код» и «Холст». Регистрация не нужна.
            </p>
          </div>
          <p class="hero__note" itemprop="offers" itemscope itemtype="https://schema.org/Offer">
            <meta itemprop="price" content="0" />
            <meta itemprop="priceCurrency" content="USD" />
            <link itemprop="availability" href="https://schema.org/PreOrder" />
            Бесплатно: до 5 диаграмм в день.
          </p>
        </div>
        <figure class="hero__figure">
          <img
            class="hero__image"
            src="images/hero-diagram.svg"
            alt="Редактор DSLKit: слева код на DSL, справа диаграмма IDEF0 с блоками A0 и A1"
            width="809"
            height="500"
            itemprop="image"
          />
          <figcaption class="visually-hidden">Редактор DSLKit: код и диаграмма</figcaption>
        </figure>
      </section>

      <section class="section" id="notations" aria-labelledby="notations-title">
        <h2 class="section__title" id="notations-title">Нотации</h2>
        <p class="section__lead">В редакторе 34 нотации, здесь показаны основные. SysML, ArchiMate и DMN в планах.</p>
        <ul class="cards" id="notations-list">
          <li class="cards__item" data-status="beta">
            <article class="card">
              <img class="card__icon" src="images/notations/uml.svg" alt="" width="48" height="48" />
              <h3 class="card__title">UML</h3>
              <p class="card__meta"><span class="badge">доступно</span></p>
              <p class="card__text">Классы, последовательности и другие диаграммы объектной модели.</p>
              <a class="card__link" href="app/editor.html?template=uml-class">Открыть в редакторе: UML</a>
            </article>
          </li>
          <li class="cards__item" data-status="beta">
            <article class="card">
              <img class="card__icon" src="images/notations/bpmn.svg" alt="" width="48" height="48" />
              <h3 class="card__title">BPMN</h3>
              <p class="card__meta"><span class="badge">доступно</span></p>
              <p class="card__text">Бизнес-процессы: события, задачи и шлюзы.</p>
              <a class="card__link" href="app/editor.html?template=bpmn">Открыть в редакторе: BPMN</a>
            </article>
          </li>
          <li class="cards__item" data-status="beta">
            <article class="card">
              <img class="card__icon" src="images/notations/erd.svg" alt="" width="48" height="48" />
              <h3 class="card__title">ERD</h3>
              <p class="card__meta"><span class="badge">в бете</span></p>
              <p class="card__text">Сущности и связи для проектирования баз данных.</p>
              <a class="card__link" href="app/editor.html?template=erd">Открыть в редакторе: ERD</a>
            </article>
          </li>
          <li class="cards__item" data-status="beta">
            <article class="card">
              <img class="card__icon" src="images/notations/dfd.svg" alt="" width="48" height="48" />
              <h3 class="card__title">DFD</h3>
              <p class="card__meta"><span class="badge">в бете</span></p>
              <p class="card__text">Диаграммы потоков данных: процессы, хранилища и связи между ними.</p>
              <a class="card__link" href="app/editor.html?template=dfd">Открыть в редакторе: DFD</a>
            </article>
          </li>
          <li class="cards__item" data-status="beta">
            <article class="card">
              <img class="card__icon" src="images/notations/idef0.svg" alt="" width="48" height="48" />
              <h3 class="card__title">IDEF0</h3>
              <p class="card__meta"><span class="badge">в бете</span></p>
              <p class="card__text">Функциональное моделирование: блоки, входы, управление, выходы и механизмы.</p>
              <a class="card__link" href="app/editor.html?template=idef0">Открыть в редакторе: IDEF0</a>
            </article>
          </li>
          <li class="cards__item" data-status="beta">
            <article class="card">
              <img class="card__icon" src="images/notations/petri.svg" alt="" width="48" height="48" />
              <h3 class="card__title">Сети Петри</h3>
              <p class="card__meta"><span class="badge">доступно</span></p>
              <p class="card__text">Параллельные процессы: позиции, переходы и фишки.</p>
              <a class="card__link" href="app/editor.html?template=petri">Открыть в редакторе: сети Петри</a>
            </article>
          </li>
          <li class="cards__item" data-status="planned">
            <article class="card">
              <h3 class="card__title">SysML</h3>
              <p class="card__meta"><span class="badge badge--planned">в планах</span></p>
              <p class="card__text">Требования, блоки и параметры технических систем.</p>
            </article>
          </li>
          <li class="cards__item" data-status="planned">
            <article class="card">
              <h3 class="card__title">ArchiMate</h3>
              <p class="card__meta"><span class="badge badge--planned">в планах</span></p>
              <p class="card__text">Архитектура предприятия: бизнес, приложения и инфраструктура.</p>
            </article>
          </li>
          <li class="cards__item" data-status="planned">
            <article class="card">
              <h3 class="card__title">DMN</h3>
              <p class="card__meta"><span class="badge badge--planned">в планах</span></p>
              <p class="card__text">Диаграммы требований к решениям и таблицы решений.</p>
            </article>
          </li>
        </ul>
      </section>

      <section class="section" id="how" aria-labelledby="how-title">
        <h2 class="section__title" id="how-title">Как это работает</h2>
        <ol class="steps">
          <li class="steps__item">
            <h3 class="steps__title">Пишете код</h3>
            <p class="steps__text">Описываете диаграмму на DSL, подсказки и шаблоны помогают начать.</p>
          </li>
          <li class="steps__item">
            <h3 class="steps__title">Видите схему</h3>
            <p class="steps__text">Холст обновляется сразу, а ошибки подсвечиваются с пояснением.</p>
          </li>
          <li class="steps__item">
            <h3 class="steps__title">Экспортируете</h3>
            <p class="steps__text">
              Сохраняете результат в SVG или PNG. Текст PlantUML и Mermaid доступен для девяти нотаций: блок-схема ГОСТ, активность, BPMN, IDEF3, DFD,
              последовательность, классы, ERD и состояния.
            </p>
          </li>
        </ol>
      </section>

      <section class="section" id="tools" aria-labelledby="tools-title">
        <h2 class="section__title" id="tools-title">Что ещё внутри</h2>
        <p class="section__lead">
          Редактор открыт без регистрации: попробуйте, а когда понадобится сохранить проекты, создайте аккаунт. Остальные разделы доступны так же.
        </p>
        <ul class="cards">
          <li class="cards__item">
            <article class="card">
              <h3 class="card__title">Документация</h3>
              <p class="card__text">Как писать код диаграмм, какие есть нотации и что означают сообщения об ошибках.</p>
              <a class="card__link" href="app/docs.html">Открыть документацию</a>
            </article>
          </li>
          <li class="cards__item">
            <article class="card">
              <h3 class="card__title">Эксперт</h3>
              <p class="card__text">Помощник проверяет диаграмму по правилам нотации, задаёт уточняющие вопросы и подсказывает, что исправить.</p>
              <a class="card__link" href="app/expert.html">Открыть помощника</a>
            </article>
          </li>
          <li class="cards__item">
            <article class="card">
              <h3 class="card__title">Решения</h3>
              <p class="card__text">Помогает выбрать подходящую нотацию и сравнить варианты по понятным критериям.</p>
              <a class="card__link" href="app/decision.html">Открыть выбор решений</a>
            </article>
          </li>
        </ul>
      </section>

      <section class="section" id="pricing" aria-labelledby="pricing-title">
        <h2 class="section__title" id="pricing-title">Тарифы</h2>
        <div class="plans plans--four">
          <article class="plan">
            <h3 class="plan__title">Free</h3>
            <p class="plan__price"><span class="plan__amount">0 USD</span> <span class="plan__period">бесплатно, с квотами</span></p>
            <ul class="plan__list">
              <li>До 5 диаграмм в день</li>
              <li>Все доступные нотации</li>
              <li>Экспорт в SVG и PNG</li>
            </ul>
          </article>
          <article class="plan">
            <h3 class="plan__title">Pro</h3>
            <p class="plan__price"><span class="plan__amount">5 USD</span> <span class="plan__period">за пользователя в месяц</span></p>
            <p class="plan__price"><span class="plan__amount">36 USD</span> <span class="plan__period">за пользователя в год при оплате за год</span></p>
            <ul class="plan__list">
              <li>Без дневного лимита</li>
              <li>История версий</li>
            </ul>
          </article>
          <article class="plan">
            <h3 class="plan__title">Team <span class="badge badge--planned">в планах</span></h3>
            <p class="plan__price"><span class="plan__amount">5 USD</span> <span class="plan__period">за место в месяц</span></p>
            <ul class="plan__list">
              <li>Для команд</li>
              <li>Оплата по числу мест</li>
            </ul>
          </article>
          <article class="plan">
            <h3 class="plan__title">Enterprise <span class="badge badge--planned">в планах</span></h3>
            <p class="plan__price"><span class="plan__amount">12 USD</span> <span class="plan__period">за место в месяц</span></p>
            <ul class="plan__list">
              <li>Для компаний</li>
              <li>Лицензия на компанию</li>
              <li>Оплата по числу мест</li>
            </ul>
          </article>
          <article class="plan">
            <h3 class="plan__title">Для студентов</h3>
            <p class="plan__price"><span class="plan__amount">2,50 USD</span> <span class="plan__period">за пользователя в месяц</span></p>
            <ul class="plan__list">
              <li>На 50% дешевле помесячного Pro</li>
            </ul>
          </article>
        </div>
        <aside class="note" aria-label="Примечание к тарифам">
          <p class="note__text">Условия тарифов могут измениться. Обновлено <time datetime="2026-10-11">11 октября 2026</time>.</p>
          <p class="note__text"><a class="form__link" href="pricing.html">Все тарифы и цены в USD, EUR и BYN</a></p>
        </aside>
      </section>

      <section class="section" id="faq" aria-labelledby="faq-title" itemscope itemtype="https://schema.org/FAQPage">
        <h2 class="section__title" id="faq-title">Вопросы и ответы</h2>
        <details class="faq__item" itemprop="mainEntity" itemscope itemtype="https://schema.org/Question">
          <summary class="faq__question" itemprop="name">Что такое DSLKit?</summary>
          <div class="faq__answer" itemprop="acceptedAnswer" itemscope itemtype="https://schema.org/Answer">
            <p itemprop="text">
              DSLKit – веб-редактор диаграмм как кода. Вы описываете схему текстом на DSL, а редактор проверяет её по правилам нотации и рисует диаграмму.
            </p>
          </div>
        </details>
        <details class="faq__item" itemprop="mainEntity" itemscope itemtype="https://schema.org/Question">
          <summary class="faq__question" itemprop="name">Нужно ли уметь программировать?</summary>
          <div class="faq__answer" itemprop="acceptedAnswer" itemscope itemtype="https://schema.org/Answer">
            <p itemprop="text">
              Нет. Синтаксис короткий, а шаблоны нотаций и подсказки помогают написать первую диаграмму. Для тех, кто не пишет код, планируется режим
              редактирования кликами.
            </p>
          </div>
        </details>
        <details class="faq__item" itemprop="mainEntity" itemscope itemtype="https://schema.org/Question">
          <summary class="faq__question" itemprop="name">Какие нотации будут поддерживаться?</summary>
          <div class="faq__answer" itemprop="acceptedAnswer" itemscope itemtype="https://schema.org/Answer">
            <p itemprop="text">Уже работают UML, BPMN, ERD, DFD, IDEF0, сети Петри и другие нотации. В планах SysML, ArchiMate и DMN.</p>
          </div>
        </details>
        <details class="faq__item" itemprop="mainEntity" itemscope itemtype="https://schema.org/Question">
          <summary class="faq__question" itemprop="name">Сколько это стоит?</summary>
          <div class="faq__answer" itemprop="acceptedAnswer" itemscope itemtype="https://schema.org/Answer">
            <p itemprop="text">
              Бесплатно в бете, до пяти новых диаграмм в день. Платные тарифы на странице цен пока прототип: купить их сейчас нельзя, оплата появится в
              следующей версии. Попробовать можно без регистрации; аккаунт нужен, чтобы проекты были привязаны к вам, а не только к этому браузеру.
            </p>
          </div>
        </details>
      </section>
      <section class="policy" data-analytics-consent hidden aria-labelledby="analytics-title">
        <h2 class="policy__heading" id="analytics-title">Аналитика сайта</h2>
        <p class="policy__text">Разрешить Google Analytics измерять посещения главной страницы? Вы можете изменить выбор здесь в любое время.</p>
        <button class="button" type="button" data-analytics-allow aria-pressed="false">Разрешить</button>
        <button class="button" type="button" data-analytics-deny aria-pressed="false">Отклонить</button>
        <p
          class="policy__status"
          data-analytics-status
          role="status"
          aria-live="polite"
          data-granted="Выбор сохранён: измерение разрешено."
          data-denied="Выбор сохранён: измерение отключено."
        ></p>
      </section>
    </main>
    <footer class="footer">
      <div class="footer__inner">
        <nav class="footer__nav" aria-label="Нижняя навигация">
          <ul class="footer__list">
            <li class="footer__item"><a class="footer__link" href="#notations">Нотации</a></li>
            <li class="footer__item"><a class="footer__link" href="app/docs.html">Документация</a></li>
            <li class="footer__item"><a class="footer__link" href="#pricing">Тарифы</a></li>
            <li class="footer__item"><a class="footer__link" href="compare.html">Сравнение с PlantUML, Mermaid и draw.io</a></li>
            <li class="footer__item"><a class="footer__link" href="#faq">Вопросы и ответы</a></li>
            <li class="footer__item"><a class="footer__link" href="request.html">Заявка на связь</a></li>
            <li class="footer__item"><a class="footer__link" href="privacy.html">Политика конфиденциальности</a></li>
            <li class="footer__item"><a class="footer__link" href="en/" hreflang="en" lang="en">English version</a></li>
          </ul>
        </nav>
        <address class="footer__address">
          Контакты: <a class="footer__link" href="https://github.com/KsushaKhadzhinova/DSLKit-Project/issues">обращения на GitHub</a>
        </address>
        <p class="footer__copy"><small>© 2026 DSLKit.</small></p>
      </div>
    </footer>
    <script type="module" src="js/script.js"></script>
  </body>
</html>
```

## Приложение Б – Листинг файла site-checks.js

```js
import { JSDOM } from 'jsdom';

export const SEMANTIC_TAGS = [
  'header',
  'nav',
  'main',
  'article',
  'section',
  'aside',
  'footer',
  'figure',
  'figcaption',
  'time',
  'address',
  'details',
  'summary',
  'fieldset',
  'legend',
];

export const MICRODATA_REQUIRED = {
  'https://schema.org/SoftwareApplication': ['name', 'applicationCategory', 'operatingSystem'],
  'https://schema.org/Offer': ['price', 'priceCurrency'],
  'https://schema.org/FAQPage': ['mainEntity'],
  'https://schema.org/Question': ['name', 'acceptedAnswer'],
  'https://schema.org/Answer': ['text'],
};

const BEM = /^[a-z][a-z0-9]*(-[a-z0-9]+)*(__[a-z0-9]+(-[a-z0-9]+)*)?(--[a-z0-9]+(-[a-z0-9]+)*)?$/;
const VAGUE_LINK_TEXT = /^(здесь|тут|ссылка|подробнее|here|click here|link|more)$/i;
const FIELD_SELECTOR = 'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="image"]), select, textarea';
const IDREF_ATTRIBUTES = ['aria-controls', 'aria-labelledby', 'aria-describedby'];

export const parse = (html) => new JSDOM(html).window.document;

const all = (doc, selector) => [...doc.querySelectorAll(selector)];
const text = (element) => element.textContent.replace(/\s+/g, ' ').trim();
const hasId = (doc, id) => doc.getElementById(id) !== null;

export const usedSemanticTags = (doc) => SEMANTIC_TAGS.filter((tag) => doc.querySelector(tag) !== null);

export const documentProblems = (doc) => {
  const problems = [];
  if (!doc.documentElement.getAttribute('lang')) problems.push('html has no lang');
  if (!text(doc.querySelector('title') ?? doc.createElement('title'))) problems.push('title is missing or empty');
  if (!doc.querySelector('meta[charset]')) problems.push('meta charset is missing');
  if (!doc.querySelector('meta[name="viewport"]')) problems.push('meta viewport is missing');
  return problems;
};

export const headingProblems = (doc) => {
  const levels = all(doc, 'h1, h2, h3, h4, h5, h6').map((heading) => Number(heading.tagName[1]));
  const problems = [];
  const h1Count = levels.filter((level) => level === 1).length;
  if (h1Count !== 1) problems.push(`expected exactly one h1, found ${h1Count}`);
  levels.forEach((level, index) => {
    const previous = levels[index - 1] ?? 0;
    if (level > previous + 1) problems.push(`heading level jumps from h${previous} to h${level}`);
  });
  return problems;
};

export const imagesWithoutAlt = (doc) => all(doc, 'img:not([alt])').map((img) => img.getAttribute('src') ?? '(no src)');

export const skipLinkProblems = (doc) => {
  const first = doc.querySelector('body a[href]');
  if (!first?.classList.contains('skip-link')) return ['the first link is not a skip-link'];
  const target = first.getAttribute('href');
  if (target !== '#main') return [`skip-link points to ${target}, expected #main`];
  return doc.querySelector('main#main') ? [] : ['skip-link target main#main does not exist'];
};

export const duplicateIds = (doc) => {
  const seen = new Set();
  const duplicates = new Set();
  all(doc, '[id]').forEach(({ id }) => (seen.has(id) ? duplicates.add(id) : seen.add(id)));
  return [...duplicates];
};

export const missingIdReferences = (doc) => {
  const problems = [];
  all(doc, 'a[href^="#"]').forEach((link) => {
    const id = link.getAttribute('href').slice(1);
    if (id && !hasId(doc, id)) problems.push(`anchor #${id} has no target`);
  });
  all(doc, 'label[for]').forEach((label) => {
    if (!hasId(doc, label.getAttribute('for'))) problems.push(`label for="${label.getAttribute('for')}" has no control`);
  });
  IDREF_ATTRIBUTES.forEach((attribute) => {
    all(doc, `[${attribute}]`).forEach((element) => {
      element
        .getAttribute(attribute)
        .split(/\s+/)
        .forEach((id) => {
          if (!hasId(doc, id)) problems.push(`${attribute} points to missing id ${id}`);
        });
    });
  });
  return problems;
};

export const unlabeledFields = (doc) =>
  all(doc, FIELD_SELECTOR)
    .filter((field) => {
      const labelled = field.id && doc.querySelector(`label[for="${field.id}"]`);
      return !labelled && !field.closest('label') && !field.getAttribute('aria-label') && !field.getAttribute('aria-labelledby');
    })
    .map((field) => field.getAttribute('name') ?? field.tagName.toLowerCase());

export const bemProblems = (doc) => {
  const names = new Set();
  all(doc, '[class]').forEach((element) => element.classList.forEach((name) => names.add(name)));
  return [...names].filter((name) => !BEM.test(name));
};

export const unnamedControls = (doc) =>
  all(doc, 'a[href], button')
    .filter((control) => !text(control) && !control.getAttribute('aria-label') && !control.getAttribute('aria-labelledby'))
    .map((control) => control.outerHTML.slice(0, 60));

export const vagueLinks = (doc) =>
  all(doc, 'a[href]')
    .filter((link) => VAGUE_LINK_TEXT.test(text(link)))
    .map((link) => text(link));

const ownProperties = (scope) => all(scope, '[itemprop]').filter((property) => property.parentElement.closest('[itemscope]') === scope);

export const microdataProblems = (doc, required = MICRODATA_REQUIRED) => {
  const problems = [];
  all(doc, '[itemscope]').forEach((scope) => {
    const type = scope.getAttribute('itemtype');
    if (!type) {
      problems.push('itemscope without itemtype');
      return;
    }
    const present = new Set(ownProperties(scope).map((property) => property.getAttribute('itemprop')));
    (required[type] ?? []).forEach((name) => {
      if (!present.has(name)) problems.push(`${type} lacks property ${name}`);
    });
  });
  return problems;
};

export const alternateProblems = (doc) => {
  const problems = [];
  const canonical = doc.querySelector('link[rel="canonical"]');
  if (!canonical) problems.push('canonical link is missing');
  else if (!canonical.getAttribute('href').startsWith('https://')) problems.push('canonical is not an absolute https URL');
  ['ru', 'en', 'x-default'].forEach((lang) => {
    const alternate = doc.querySelector(`link[rel="alternate"][hreflang="${lang}"]`);
    if (!alternate) problems.push(`hreflang ${lang} is missing`);
    else if (!alternate.getAttribute('href').startsWith('https://')) problems.push(`hreflang ${lang} is not an absolute https URL`);
  });
  return problems;
};

export const structureSignature = (doc) =>
  all(doc, 'body *').map((element) => (element.id ? `${element.tagName.toLowerCase()}#${element.id}` : element.tagName.toLowerCase()));

export const parityProblems = (first, second) => {
  const a = structureSignature(first);
  const b = structureSignature(second);
  if (a.length !== b.length) return [`element count differs: ${a.length} and ${b.length}`];
  const index = a.findIndex((item, position) => item !== b[position]);
  return index === -1 ? [] : [`element ${index} differs: ${a[index]} and ${b[index]}`];
};
```

## Приложение В – Листинг файла site.test.js

```js
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { stampSeo } from '../../tools/seo.js';
import {
  alternateProblems,
  bemProblems,
  documentProblems,
  duplicateIds,
  headingProblems,
  imagesWithoutAlt,
  microdataProblems,
  missingIdReferences,
  parityProblems,
  parse,
  skipLinkProblems,
  unlabeledFields,
  unnamedControls,
  usedSemanticTags,
  vagueLinks,
} from './site-checks.js';

const SITE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'site');
const walk = (dir) =>
  readdirSync(dir)
    .filter((name) => name !== 'design')
    .flatMap((name) => (statSync(join(dir, name)).isDirectory() ? walk(join(dir, name)) : [join(dir, name)]));
const files = walk(SITE);
const pages = Object.fromEntries(
  files.filter((file) => file.endsWith('.html')).map((file) => [relative(SITE, file).replaceAll('\\', '/'), parse(readFileSync(file, 'utf8'))]),
);
const names = Object.keys(pages);
const landing = ['index.html', 'en/index.html'];

const eachPage = (title, check, subset = names) =>
  test(title, () => {
    for (const name of subset) assert.deepEqual(check(pages[name]), [], name);
  });

test('the site has the landing pages in both languages, error pages and application screens', () => {
  for (const page of [
    'index.html',
    'en/index.html',
    'thanks.html',
    'privacy.html',
    'pricing.html',
    'en/pricing.html',
    'errors/404.html',
    'app/editor.html',
    'en/app/editor.html',
    'app/dashboard.html',
    'en/app/dashboard.html',
    'app/settings.html',
    'en/app/settings.html',
    'app/welcome.html',
    'en/app/welcome.html',
    'app/login.html',
    'en/app/login.html',
    'app/reset.html',
    'en/app/reset.html',
    'app/register.html',
    'en/app/register.html',
    'app/docs.html',
    'en/app/docs.html',
    'app/expert.html',
    'en/app/expert.html',
    'app/decision.html',
    'en/app/decision.html',
    'request.html',
    'en/request.html',
    'request-received.html',
    'en/request-received.html',
  ])
    assert.ok(names.includes(page), page);
  assert.equal(names.length, 42);
});

eachPage('every page has lang, title, charset and viewport', documentProblems);
eachPage('every page has one h1 and no skipped heading levels', headingProblems);
eachPage('every image has an alt attribute', imagesWithoutAlt);
eachPage('every page starts with a skip-link to main#main', skipLinkProblems);
eachPage('ids are unique on every page', duplicateIds);
eachPage('anchors, labels and aria references point to existing ids', missingIdReferences);
eachPage('every form field has a label or an aria name', unlabeledFields);
eachPage('every link and button has an accessible name', unnamedControls);
eachPage('link texts are descriptive', vagueLinks);
eachPage('class names follow the BEM naming scheme', bemProblems);
eachPage('microdata has an itemtype and the required properties', microdataProblems);

test('the main pages use at least eight different semantic tags', () => {
  for (const name of landing) assert.ok(usedSemanticTags(pages[name]).length >= 8, name);
});

test('the main pages use the tags the assignment lists', () => {
  for (const name of landing)
    for (const tag of ['header', 'nav', 'main', 'article', 'section', 'aside', 'footer', 'figure', 'figcaption', 'time'])
      assert.ok(usedSemanticTags(pages[name]).includes(tag), `${name}: ${tag}`);
});

test('the landing title and description keep the lengths recommended by the course', () => {
  for (const name of landing) {
    const title = pages[name].querySelector('title').textContent.length;
    const description = pages[name].querySelector('meta[name="description"]').getAttribute('content').length;
    assert.ok(title >= 50 && title <= 60, `${name} title ${title}`);
    assert.ok(description >= 150 && description <= 160, `${name} description ${description}`);
  }
});

test('the landing pages declare canonical and ru, en, x-default alternates', () => {
  for (const name of landing) assert.deepEqual(alternateProblems(pages[name]), [], name);
});

test('the Russian and English versions have the same element structure', () => {
  for (const [ru, en] of [
    ['index.html', 'en/index.html'],
    ['thanks.html', 'en/thanks.html'],
    ['privacy.html', 'en/privacy.html'],
    ['pricing.html', 'en/pricing.html'],
    ['app/dashboard.html', 'en/app/dashboard.html'],
    ['app/settings.html', 'en/app/settings.html'],
    ['app/welcome.html', 'en/app/welcome.html'],
    ['app/login.html', 'en/app/login.html'],
    ['app/register.html', 'en/app/register.html'],
    ['app/docs.html', 'en/app/docs.html'],
    ['app/expert.html', 'en/app/expert.html'],
    ['app/decision.html', 'en/app/decision.html'],
  ])
    assert.deepEqual(parityProblems(pages[ru], pages[en]), [], ru);
});

test('the Russian pages declare lang ru and the English pages declare lang en', () => {
  for (const name of names.filter((page) => page.startsWith('en/'))) assert.equal(pages[name].documentElement.lang, 'en', name);
  for (const name of names.filter((page) => !page.startsWith('en/') && !page.startsWith('errors/'))) assert.equal(pages[name].documentElement.lang, 'ru', name);
});

test('the generated sitemap lists existing indexable pages and the generated robots.txt points to it', () => {
  const built = mkdtempSync(join(tmpdir(), 'sitemap-'));
  cpSync(SITE, built, { recursive: true });
  stampSeo({ to: built, from: SITE });
  const sitemap = readFileSync(join(built, 'sitemap.xml'), 'utf8');
  const locations = [...sitemap.matchAll(/<loc>https:\/\/dslkit\.app\/([^<]*)<\/loc>/g)].map((match) => match[1] || 'index.html');
  assert.ok(locations.length >= 4);
  for (const location of locations) assert.ok(names.includes(location.endsWith('/') ? `${location}index.html` : location), location);
  for (const name of names.filter((page) => !page.startsWith('errors/')))
    if (parse(readFileSync(join(built, name), 'utf8')).querySelector('meta[name="robots"][content="noindex"]')) assert.ok(!locations.includes(name), name);
  assert.match(readFileSync(join(built, 'robots.txt'), 'utf8'), /Sitemap: https:\/\/dslkit\.app\/sitemap\.xml/);
});

test('every local href and src resolves to an existing file', () => {
  const missing = [];
  for (const file of files.filter((name) => name.endsWith('.html'))) {
    const html = readFileSync(file, 'utf8');
    for (const [, url] of html.matchAll(/\b(?:href|src)="([^"#?]*)(?:[?#][^"]*)?"/g)) {
      if (!url || /^(https?:|mailto:)/.test(url)) continue;
      const target = url.startsWith('/') ? join(SITE, url) : join(dirname(file), url);
      const resolved = statSync(target, { throwIfNoEntry: false })?.isDirectory() ? join(target, 'index.html') : target;
      if (!statSync(resolved, { throwIfNoEntry: false })) missing.push(`${relative(SITE, file)} -> ${url}`);
    }
  }
  assert.deepEqual(missing, []);
});
```

## Приложение Г – Токены дизайна

```txt
Макет: https://www.figma.com/design/HYmcqqGdcszOt7dGnKrvZg/bsuir-diploma

Шрифты
Интерфейс: Inter, 400 / 500 / 600 / 700
Код: JetBrains Mono, 400
Размеры: H1 48/56, H2 32/40, H3 20/28, основной текст 16/24, малый 14/20

Цвета светлой темы
primary #2563eb
secondary #e8efff
accent #16a34a
background #f8f9fc
surface #ffffff
border #dde1e9
text #1c1f2e
text-light #4a5068
muted #6b7285
link #1d4ed8
error #dc2626
warning #d97706

Цвета тёмной темы
primary #2563eb
secondary #27304d
accent #16a34a
background #1e1e2e
surface #181825
border #313244
text #cdd6f4
text-light #a6adc8
muted #8a8fa8
link #8bb0ff
error #f38ba8
warning #fab387

Сетка и отступы: базовая единица 8 px, отступы 8 / 16 / 24 / 48 px, максимальная ширина контейнера 1200 px
Точки перелома: 576 px, 768 px, 1024 px
```
