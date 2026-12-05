# Лабораторная работа №2. Работа с базами данных и ORM Sequelize

## 1 Цель работы

Цель работы состоит в освоении подключения реляционной базы данных `PostgreSQL` к приложению на Node.js, использования `ORM` `Sequelize` для описания моделей и операций создания, чтения, изменения и удаления, миграций и связей между таблицами. Предметная область продолжает лабораторную работу №1: это диаграммы проекта DSLKit, веб-редактора диаграмм как кода. Вариант четный, поэтому журнал запросов записывается в таблицу базы данных. Исходный код находится в репозитории https://github.com/KsushaKhadzhinova/DSLKit-Project в ветке lab12.

В ходе работы требуется подключить сервер к базе, описать модели предметной области, заменить хранение в оперативной памяти постоянным хранением, добавить поле отдельной миграцией и заполнить базу начальными записями. Результат проверяется запросами к серверу и автоматическими тестами, поэтому каждое утверждение отчета подтверждается наблюдаемым ответом.

Проект DSLKit хранит диаграммы, заданные текстом. Пользователь создает диаграмму, выбирает нотацию и приоритет, изменяет текст и удаляет ненужные записи. В предыдущей работе записи находились в оперативной памяти и пропадали при перезапуске сервера. Перенос в базу устраняет этот недостаток и позволяет нескольким копиям сервера работать с общими данными.

Для достижения цели решаются следующие задачи: установка и настройка сервера базы, подключение библиотеки, описание моделей диаграммы и проекта, замена операций над временным хранилищем вызовами библиотеки, добавление поля отдельной миграцией и заполнение таблиц начальными записями.

К результату предъявляются требования. Адреса и формат ответов предыдущей работы сохраняются. Неверный ввод не приводит к сбою сервера. Отказ базы дает понятный ответ без внутренних подробностей. Схема воспроизводится на пустой базе одними миграциями.

Вариант определяет место хранения журнала запросов. Для четного варианта это таблица базы данных. Отказ записи в журнал считается отказом всего запроса, поскольку работа без журнала не допускается.

## 2 Краткие теоретические сведения

**Отображение.** Объектно-реляционное отображение связывает таблицы базы с объектами языка. Модель `Sequelize` описывает таблицу и ее колонки, а методы `findAll`, `findByPk`, `create`, `update` и `destroy` преобразуются в запросы SQL. Значения подставляются безопасно, проверки находятся рядом с моделью. Недостаток состоит в том, что сложные запросы приходится выражать средствами библиотеки.

**Миграции и начальные данные.** Миграция содержит функцию `up`, изменяющую схему, и функцию `down`, отменяющую изменение. Примененные миграции фиксируются в служебной таблице, поэтому схема воспроизводится на любом компьютере. Сид заполняет таблицы начальными записями.

**Связи.** Связь один-ко-многим означает, что одна запись родительской таблицы объединяет несколько записей дочерней. Она хранится внешним ключом в дочерней таблице, а база запрещает ссылку на отсутствующую запись. Правило удаления определяет, что происходит с дочерними записями при удалении родительской.

**Ограничения базы.** Проверки в приложении дают клиенту понятное сообщение, но не защищают данные от записи в обход сервера. Поэтому длины, допустимые значения и уникальность повторены в самой базе. Два уровня дополняют друг друга и не заменяют один другого.

**Коды ответов.** Успешное чтение и изменение отмечаются кодом 200, создание кодом 201, удаление кодом 204. Неверные данные приводят к коду 400, отсутствие записи к коду 404, повтор уникального значения к коду 409, а недоступность базы к коду 503.

**Пул соединений.** Библиотека держит несколько открытых соединений с сервером базы и выдает их запросам по очереди. Поэтому соединение не устанавливается заново на каждый запрос, а после перезапуска базы новые соединения создаются без перезапуска приложения.

**Транзакции и целостность.** Каждый отдельный запрос выполняется базой как неделимое действие. Ограничения проверяются в тот же момент, поэтому одновременные запросы не создают двух проектов с одним именем.

**Пагинация.** Большие выборки отдаются страницами. Размер страницы и смещение задаются в запросе и проверяются сервером.

## 3 Ход работы

В данном разделе описаны подготовка базы, модели, маршруты и проверка отказов. Листинги вынесены в приложения: «Настройки» в приложении А, «Модели» в приложении Б, «Миграции» в приложении В, «Сиды» в приложении Г, «Контроллеры» в приложении Д, «Журнал» в приложении Е.

### 3.1 База данных и подключение

Все параметры подключения читаются из окружения, поэтому пароль не попадает в исходный код и репозиторий. Если не задана ни строка подключения, ни путь к временной базе тестов, запуск завершается понятным сообщением о том, какую переменную следует задать.

Использован `PostgreSQL` 16, запускаемый в контейнере командой `docker compose up -d db`. Строка подключения задается переменной `DATABASE_URL` в файле `.env`, образец находится в файле `.env.example`. Для облачных служб `Neon` и `Supabase` включается шифрование с проверкой сертификата сервера. Файл `.sequelizerc` указывает инструменту каталоги миграций и начальных данных. Быстрые модульные тесты используют временный файл SQLite, а основные сценарии проверяются на `PostgreSQL` командой `npm run test:pg`.

Контейнер базы публикует порт только на локальном компьютере, а данные хранит в отдельном томе, поэтому они переживают перезапуск контейнера. Готовность сервера базы определяется встроенной проверкой.

Порядок запуска состоит из пяти действий: установить зависимости, заполнить файл окружения, запустить контейнер, выполнить миграции и начальное заполнение, запустить сервер. Настройки инструмента миграций и приложения берутся из одного файла, поэтому они не расходятся.

Маршрут проверки состояния обращается к базе и отвечает кодом 200 при доступной базе и кодом 503 при недоступной. Строки о таких проверках в журнал не записываются, иначе частые опросы заполнили бы таблицу.

Сервер запускается и без доступной базы. В этом случае он сообщает о причине в консоль и отвечает клиентам кодом недоступности, а после появления базы начинает работать обычным образом. При получении сигнала остановки новые соединения не принимаются, начатые запросы завершаются, соединение с базой закрывается.

### 3.2 Модели и миграции

Модель диаграммы содержит название, нотацию, исходный текст, приоритет, владельца, номер редакции и внешний ключ проекта. Схема создается только миграциями, метод `sync` не применяется. Изменение существующей таблицы показано миграцией, добавляющей колонку `priority` вызовом `addColumn`. Допустимые значения и длины защищены ограничениями `CHECK`. Структура таблицы диаграмм с добавленными колонками показана на рисунке 1.

![Структура таблицы диаграмм](figures-pg/pg-02-diagrams-structure.png)

Рисунок 1 – Структура таблицы диаграмм в `PostgreSQL`

Колонка `projectId` связана с таблицей проектов правилом `ON DELETE SET NULL`. Строение таблиц проектов и журнала показано на рисунке 2.

![Таблицы проектов и журнала](figures-pg/pg-03-projects-logs-structure.png)

Рисунок 2 – Таблицы проектов и журнала запросов

Каждая миграция имеет обратную функцию. Откат удаляет только добавленное этой миграцией, поэтому остальные ограничения таблицы сохраняются. Тесты отменяют миграции по одной и выполняют их повторно, что подтверждает воспроизводимость схемы.
Примененные миграции и версия сервера показаны на рисунке 3.

![Версия и таблицы](figures-pg/pg-01-version-tables.png)

Рисунок 3 – Версия сервера и список таблиц

Начальные данные содержат 32 диаграммы и четыре проекта, повторный запуск не создает копий. Записи после заполнения показаны на рисунке 4.

![Начальные записи](figures-pg/pg-04-seed-rows.png)

Рисунок 4 – Записи таблицы после заполнения

Среди начальных записей есть название на разных языках, строка с разметкой, строка, похожая на запрос к базе, и название предельной длины. Все они сохраняются как обычный текст, поскольку значения передаются в запрос отдельно от его текста.

Во время проверки на `PostgreSQL` обнаружен дефект: запрос заполнения проектов обращался к таблицам без кавычек, и сервер не находил их. Имена заключены в кавычки, проверка добавлена в автоматический тест.

### 3.3 Операции с записями

Маршруты и формат ошибок сохранены из лабораторной работы №1, изменен слой контроллеров. Соответствие маршрутов методам приведено в таблице 1.

Таблица 1 – Маршруты и методы Sequelize

| Маршрут | Метод | Ответ |
|---|---|---|
| `GET /diagrams` | `findAndCountAll` | 200 |
| `GET /diagrams/:id` | `findByPk` | 200 или 404 |
| `POST /diagrams` | `create` | 201 или 400 |
| `PUT /diagrams/:id` | `update` | 200 или 404 |
| `PATCH /diagrams/:id` | `update` экземпляра | 200 или 404 |
| `DELETE /diagrams/:id` | `destroy` | 204 или 404 |

Список поддерживает постраничный вывод, сортировку, отбор по нотации и поиск по названию. Полное число записей передается в заголовке `X-Total-Count`. Ответ на запрос списка показан на рисунке 5.

![Список](figures-pg/pg-05-get-list.png)

Рисунок 5 – Получение списка диаграмм

Без параметров список возвращается целиком по возрастанию идентификатора. Размер страницы ограничен сотней записей, а смещение миллионом, поэтому слишком большие числа отклоняются до обращения к базе.

Запрос одной записи возвращает ее поля, включая уникальное время создания, как показано на рисунке 6.

![Одна запись](figures-pg/pg-06-get-one.png)

Рисунок 6 – Получение одной диаграммы

Идентификатор и оба времени назначаются сервером и базой, переданные клиентом значения этих полей не принимаются. Время создания позволяет различить записи с одинаковым содержимым.

Обращение к отсутствующей записи дает ответ с кодом 404, показанный на рисунке 7.

![Ответ 404](figures-pg/pg-07-get-404.png)

Рисунок 7 – Отсутствующая запись

Сообщение называет номер отсутствующей записи. Таким же кодом отвечает неизвестный адрес, поэтому клиент получает единый формат ошибки.

Идентификатор неверного вида отклоняется до обращения к базе, что показано на рисунке 8.

![Ответ 400](figures-pg/pg-08-get-400.png)

Рисунок 8 – Неверный идентификатор

Идентификатор проверяется как строка из цифр, не превышающая предел целого типа базы. Без этой проверки слишком большое число вызвало бы ошибку сервера.

Создание записи возвращает код 201 и заголовок с адресом, как показано на рисунке 9.

![Создание](figures-pg/pg-09-post-201.png)

Рисунок 9 – Создание диаграммы

Заголовок с адресом позволяет сразу прочитать созданную запись. Неизвестные поля тела отбрасываются и в базу не попадают.

Пустые и состоящие из пробелов значения, слишком длинные строки и числа вне диапазона отклоняются с перечнем полей. Пример показан на рисунке 10.

![Проверка](figures-pg/pg-10-post-400.png)

Рисунок 10 – Отклонение неверных данных

Перечень содержит каждое неверное поле и причину отказа, поэтому клиент исправляет все значения за один раз.

Полная замена записи показана на рисунке 11.

![Замена](figures-pg/pg-11-put-200.png)

Рисунок 11 – Замена диаграммы

Метод `PUT` заменяет запись целиком, и пропущенные необязательные поля получают значения по умолчанию. Метод `PATCH` изменяет только присланные поля, причем каждое проходит ту же проверку, а пустое тело отклоняется.

Удаление возвращает ответ без тела, показанный на рисунке 12.

![Удаление](figures-pg/pg-12-delete-204.png)

Рисунок 12 – Удаление диаграммы

Повторный запрос чтения удаленной записи дает ответ об отсутствии. Связанный проект при удалении диаграммы не изменяется.

Повторное удаление дает код 404, как показано на рисунке 13.

![Повторное удаление](figures-pg/pg-13-delete-404.png)

Рисунок 13 – Повторное удаление

Повтор удаления не меняет состояние базы, отличается только ответ. Это свойство позволяет клиенту безопасно повторять запрос после обрыва связи.

Пределы длины и размера тела запроса вынесены в файл `limits.json`.

### 3.4 Связь и ошибка уникальности

Один проект содержит много диаграмм, диаграмма относится не более чем к одному проекту. Связь задана вызовами `hasMany` и `belongsTo`. При удалении проекта диаграммы сохраняются, а ссылка на проект очищается. Имя проекта уникально, повтор приводит к ответу 409, что показано на рисунке 14.

![Ответ 409](figures/14-projects-conflict.png)

Рисунок 14 – Запросы к проектам и повтор имени

Предварительный поиск не заменяет ограничение базы, поскольку два одновременных запроса проходят такой поиск оба.

Маршруты проектов повторяют устройство маршрутов диаграмм: список с постраничным выводом, создание, чтение одного проекта, список его диаграмм и удаление. Имя проекта проверяется на пустое значение и предельную длину еще до обращения к базе.

Диаграмму нельзя привязать к отсутствующему проекту. Сначала это проверяет приложение и отвечает кодом 400 с названием поля, а внешний ключ базы защищает таблицу от записи в обход приложения. При удалении проекта его диаграммы остаются и становятся не привязанными ни к одному проекту.

Список диаграмм проекта принимает те же параметры страницы и сортировки, что и общий список. Для отсутствующего проекта возвращается код 404, а для проекта без диаграмм пустой список.

### 3.5 Журнал запросов и отказы

Строка журнала записывается до выполнения действия. Если запись не удалась, действие не выполняется, а клиент получает ошибку сервера в едином формате без внутренних подробностей. Подробности выводятся в консоль сервера. Для воспроизведения при работающем сервере удаляется таблица журнала или отменяются миграции командой `npx sequelize-cli db:migrate:undo:all`. Полученный ответ показан на рисунке 15.

![Ответ 500](figures/11-real-500.png)

Рисунок 15 – Ответ после настоящего сбоя базы

Порядок действий выбран намеренно: сначала фиксируется строка журнала, и только затем выполняется обращение к данным. Поэтому изменение без записи в журнале невозможно, а сведения о неудачном запросе сохраняются. Код состояния дописывается в строку после отправки ответа, и сбой этой дописки только выводится в консоль.

При остановке контейнера базы маршруты и проверка состояния отвечают кодом 503, после запуска контейнера работа восстанавливается без перезапуска сервера. Строки журнала старше 30 суток удаляются.

### 3.6 Проверка

Команда `npm test` выполняет модульные проверки с полным покрытием строк, ветвей и функций. Команда `npm run test:pg` на `PostgreSQL` выполняет миграции с откатом, повторное заполнение, операции с записями, связь, ответ 409 и отказ журнала.

Модульные проверки охватывают значения из пробелов, предельные длины, отрицательные и огромные числа, неверный формат тела, превышение его размера и неподдерживаемые методы. Отдельная проверка ломает журнал и убеждается, что ни создание, ни изменение, ни удаление не выполнены.

## 4 Ответы на контрольные вопросы

5. Как реализовать связь один-ко-многим между моделями? Приведите пример из своего проекта.

Родительская модель вызывает `hasMany`, дочерняя вызывает `belongsTo`, обе называют общий внешний ключ. В проекте вызовы `Project.hasMany(Diagram)` и `Diagram.belongsTo(Project)` используют ключ `projectId`. Колонку со ссылкой на таблицу проектов создает миграция, а связь сообщает о ней библиотеке. После этого записи загружаются вместе параметром `include`.

6. Как выполнить пагинацию (limit, offset) в Sequelize?

Метод `findAndCountAll` получает параметры `limit`, `offset` и `order` и возвращает страницу в поле `rows` и полное число в поле `count`. Порядок обязателен, иначе страницы пересекаются, поэтому равные значения упорядочиваются по идентификатору. Страница с номером n начинается со смещения `(n - 1) * limit`. На больших таблицах большое смещение работает медленно, тогда применяют отбор по последнему полученному идентификатору.

7. Как обработать ошибку уникальности (duplicate entry) при создании записи?

Уникальность задается ограничением `UNIQUE` в миграции. Нарушение вызывает исключение `SequelizeUniqueConstraintError`, в котором указано имя поля. Общий обработчик ошибок преобразует его в ответ 409, поскольку причиной является повторное значение, а не отказ сервера.

Дополнительно к вопросу 5: загрузка связанных записей одним запросом избавляет от отдельного обращения к базе на каждую запись списка. Для связи многие-ко-многим применяется метод `belongsToMany` с промежуточной таблицей, а для связи один-к-одному метод `hasOne`.

Дополнительно к вопросу 6: параметры страницы приходят от клиента строками, поэтому перед передачей в метод они проверяются и преобразуются в целые числа в допустимых границах. Полное число записей позволяет клиенту вычислить количество страниц.

Дополнительно к вопросу 7: подробности исключения клиенту не передаются, в ответе указывается только поле, значение которого уже занято.

## Заключение

Для проекта DSLKit хранение диаграмм переведено на `PostgreSQL` с использованием Sequelize. Описаны модели диаграмм, проектов и журнала запросов, созданы пять миграций и начальные данные, реализованы операции с записями, связь один-ко-многим, ответ 409 и обязательный журнал запросов. Миграции, начальные данные, операции и отказы проверены на `PostgreSQL` 16.

## Приложение А (обязательное) Настройки

```js
const { readFileSync } = require('node:fs');

try {
  process.loadEnvFile();
} catch {
  // .env is optional, the settings may come from the environment
}

// PostgreSQL is the database of the work: DATABASE_URL points to it (a local one from docker-compose.yml, Neon, Supabase).
// SQLITE_STORAGE selects a SQLite file instead, the tests use it with a temporary file so that they need no server.
// With DATABASE_SSL=true the server certificate is verified; only DATABASE_SSL_REJECT_UNAUTHORIZED=false turns that off.
// DATABASE_SSL_CA is a path to a PEM file with the certificate authority, the safe way to trust a private or self-signed server.
const fromEnv = () => {
  const { DATABASE_URL, DATABASE_SSL, DATABASE_SSL_REJECT_UNAUTHORIZED, DATABASE_SSL_CA, SQLITE_STORAGE, NODE_ENV } = process.env;
  if (!DATABASE_URL) {
    if (SQLITE_STORAGE) return { dialect: 'sqlite', storage: SQLITE_STORAGE, logging: false };
    throw new Error('DATABASE_URL is not set: copy .env.example to .env and start the database (docker compose up -d db), or set SQLITE_STORAGE to use a SQLite file');
  }
  if (NODE_ENV === 'production' && (DATABASE_SSL !== 'true' || DATABASE_SSL_REJECT_UNAUTHORIZED === 'false')) {
    throw new Error('In production DATABASE_SSL=true is required and certificate checks cannot be turned off, use DATABASE_SSL_CA instead');
  }
  return {
    use_env_variable: 'DATABASE_URL',
    dialect: 'postgres',
    logging: false,
    ...(DATABASE_SSL === 'true' && { dialectOptions: { ssl: { require: true, rejectUnauthorized: DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false', ...(DATABASE_SSL_CA && { ca: readFileSync(DATABASE_SSL_CA, 'utf8') }) } } }),
  };
};

// The settings are read when a block is asked for, so a missing setting is reported where the database is needed
// and not at the moment this file is loaded. The same block serves every environment, the tests set SQLITE_STORAGE.
module.exports = {
  get development() {
    return fromEnv();
  },
  get test() {
    return fromEnv();
  },
  get production() {
    return fromEnv();
  },
};
```

## Приложение Б (обязательное) Модели

```js
const { Sequelize } = require('sequelize');
const { defineDiagram } = require('./diagram');
const { defineRequestLog } = require('./request-log');
const { defineProject } = require('./project');
const allConfigs = require('../../config/config');

// Builds the connection from config/config.js; NODE_ENV picks the block.
const createModels = (config = allConfigs[process.env.NODE_ENV || 'development']) => {
  const { use_env_variable: urlVariable, ...options } = config;
  const sequelize = urlVariable ? new Sequelize(process.env[urlVariable], options) : new Sequelize(options);
  const Diagram = defineDiagram(sequelize);
  const Project = defineProject(sequelize);
  // One-to-many: a project has many diagrams, a diagram belongs to one project. Deleting a project clears projectId of its diagrams.
  Project.hasMany(Diagram, { foreignKey: 'projectId', as: 'diagrams', onDelete: 'SET NULL' });
  Diagram.belongsTo(Project, { foreignKey: 'projectId', as: 'project' });
  return { sequelize, Diagram, Project, RequestLog: defineRequestLog(sequelize) };
};

module.exports = { createModels };
```

```js
const { DataTypes } = require('sequelize');
const { NOTATIONS, PRIORITIES, DEFAULT_PRIORITY, LIMITS } = require('./diagram.constants');

// The table is created by migrations, never by sequelize.sync().
const defineDiagram = (sequelize) =>
  sequelize.define('Diagram', {
    title: { type: DataTypes.STRING(LIMITS.title), allowNull: false, validate: { len: [1, LIMITS.title] } },
    notation: { type: DataTypes.STRING(10), allowNull: false, validate: { isIn: [NOTATIONS] } },
    sourceCode: { type: DataTypes.TEXT, allowNull: false, validate: { len: [1, LIMITS.sourceCode] } },
    priority: { type: DataTypes.STRING(10), allowNull: false, defaultValue: DEFAULT_PRIORITY, validate: { isIn: [PRIORITIES] } },
    owner: { type: DataTypes.STRING(LIMITS.owner), allowNull: false, validate: { len: [1, LIMITS.owner] } },
    // A counter that is never negative, the same range as the CHECK in the migration.
    revision: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, validate: { isInt: true, min: 0, max: LIMITS.revisionMax } },
    // Foreign key of the one-to-many link, see the associations in index.js.
    projectId: { type: DataTypes.INTEGER, allowNull: true },
  });

module.exports = { defineDiagram };
```

## Приложение В (обязательное) Миграции

```js
// A migration is a snapshot, so the allowed values and limits are copied here instead of imported.
const NOTATIONS = ['UML', 'BPMN', 'ERD', 'DFD', 'IDEF0', 'Petri'];
const LIMITS = { title: 80, owner: 60 };

module.exports = {
  async up(queryInterface, Sequelize) {
    const { fn, col, where, Op } = Sequelize;
    await queryInterface.createTable('Diagrams', {
      id: { allowNull: false, autoIncrement: true, primaryKey: true, type: Sequelize.INTEGER },
      title: { allowNull: false, type: Sequelize.STRING(LIMITS.title) },
      notation: { allowNull: false, type: Sequelize.STRING(10) },
      sourceCode: { allowNull: false, type: Sequelize.TEXT },
      owner: { allowNull: false, type: Sequelize.STRING(LIMITS.owner) },
      createdAt: { allowNull: false, type: Sequelize.DATE },
      updatedAt: { allowNull: false, type: Sequelize.DATE },
    });
    await queryInterface.addConstraint('Diagrams', {
      type: 'check',
      fields: ['notation'],
      name: 'diagrams_notation_check',
      where: { notation: { [Op.in]: NOTATIONS } },
    });
    // The API trims and checks every text, these checks keep the table clean for any other writer (SQLite does not enforce VARCHAR length).
    for (const column of ['title', 'owner', 'sourceCode']) {
      await queryInterface.addConstraint('Diagrams', {
        type: 'check',
        fields: [column],
        name: `diagrams_${column}_not_blank`,
        where: where(fn('length', fn('trim', col(column))), { [Op.gt]: 0 }),
      });
    }
    for (const column of ['title', 'owner']) {
      await queryInterface.addConstraint('Diagrams', {
        type: 'check',
        fields: [column],
        name: `diagrams_${column}_length`,
        where: where(fn('length', col(column)), { [Op.lte]: LIMITS[column] }),
      });
    }
  },

  async down(queryInterface) {
    await queryInterface.dropTable('Diagrams');
  },
};
```

```js
const PRIORITIES = ['low', 'normal', 'high'];

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('Diagrams', 'priority', {
      allowNull: false,
      type: Sequelize.STRING(10),
      defaultValue: 'normal',
    });
    await queryInterface.addConstraint('Diagrams', {
      type: 'check',
      fields: ['priority'],
      name: 'diagrams_priority_check',
      where: { priority: { [Sequelize.Op.in]: PRIORITIES } },
    });
  },

  async down(queryInterface) {
    await queryInterface.removeConstraint('Diagrams', 'diagrams_priority_check');
    if (queryInterface.sequelize.getDialect() === 'sqlite') {
      // The generic removeColumn rebuilds a SQLite table from its columns only and loses every CHECK,
      // while the native DROP COLUMN (SQLite 3.35+) leaves the rest of the table as it was.
      await queryInterface.sequelize.query('ALTER TABLE `Diagrams` DROP COLUMN `priority`');
    } else {
      await queryInterface.removeColumn('Diagrams', 'priority');
    }
  },
};
```

```js
// A migration is a snapshot, so the limit is copied here instead of imported.
const NAME_MAX = 80;

// One project has many diagrams (one-to-many). The name is unique, a second project with the same name is a database error
// that the API turns into 409. Deleting a project keeps its diagrams and clears their projectId.
module.exports = {
  async up(queryInterface, Sequelize) {
    const { fn, col, where, Op } = Sequelize;
    await queryInterface.createTable('Projects', {
      id: { allowNull: false, autoIncrement: true, primaryKey: true, type: Sequelize.INTEGER },
      name: { allowNull: false, unique: true, type: Sequelize.STRING(NAME_MAX) },
      createdAt: { allowNull: false, type: Sequelize.DATE },
      updatedAt: { allowNull: false, type: Sequelize.DATE },
    });
    await queryInterface.addConstraint('Projects', {
      type: 'check',
      fields: ['name'],
      name: 'projects_name_not_blank',
      where: where(fn('length', fn('trim', col('name'))), { [Op.gt]: 0 }),
    });
    await queryInterface.addColumn('Diagrams', 'projectId', {
      allowNull: true,
      type: Sequelize.INTEGER,
      references: { model: 'Projects', key: 'id' },
      onDelete: 'SET NULL',
    });
    await queryInterface.addIndex('Diagrams', ['projectId'], { name: 'diagrams_project_id' });
  },

  async down(queryInterface) {
    await queryInterface.removeIndex('Diagrams', 'diagrams_project_id');
    if (queryInterface.sequelize.getDialect() === 'sqlite') {
      // The generic removeColumn would rebuild the table and lose every CHECK, see the priority migration.
      await queryInterface.sequelize.query('ALTER TABLE `Diagrams` DROP COLUMN `projectId`');
    } else {
      await queryInterface.removeColumn('Diagrams', 'projectId');
    }
    await queryInterface.dropTable('Projects');
  },
};
```

## Приложение Г (обязательное) Сиды

```js
const { ROWS } = require('../seed-data/diagrams');

// Every seeded row has this owner, so the seed can tell its rows from the ones users created.
const MARKER = 'demo';

// Idempotent per row: a row that is already there is left alone, a deleted one comes back, nothing is duplicated.
module.exports = {
  async up(queryInterface) {
    const now = new Date();
    for (const row of ROWS) {
      const exists = await queryInterface.rawSelect('Diagrams', { where: { owner: MARKER, title: row.title } }, ['id']);
      if (!exists) await queryInterface.bulkInsert('Diagrams', [{ ...row, owner: MARKER, createdAt: now, updatedAt: now }]);
    }
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.bulkDelete('Diagrams', { owner: MARKER, title: { [Sequelize.Op.in]: ROWS.map((row) => row.title) } });
  },
};
```

```js
const { ROWS } = require('../seed-data/diagrams');
const { PROJECTS, projectFor } = require('../seed-data/projects');

const MARKER = 'demo';

// Runs after the diagram seeder. Idempotent: a project that exists is reused, a diagram is linked only when it has no project yet,
// so a diagram the user moved to another project stays there.
module.exports = {
  async up(queryInterface) {
    const now = new Date();
    for (const project of PROJECTS) {
      const exists = await queryInterface.rawSelect('Projects', { where: { name: project.name } }, ['id']);
      if (!exists) await queryInterface.bulkInsert('Projects', [{ name: project.name, createdAt: now, updatedAt: now }]);
    }
    const sequelize = queryInterface.sequelize;
    for (const row of ROWS) {
      const name = projectFor(row);
      if (!name) continue;
      await sequelize.query(
        'UPDATE "Diagrams" SET "projectId" = (SELECT id FROM "Projects" WHERE name = :name) WHERE owner = :owner AND title = :title AND "projectId" IS NULL',
        { replacements: { name, owner: MARKER, title: row.title } },
      );
    }
  },

  // Deleting a project clears projectId of its diagrams (ON DELETE SET NULL), only the demo projects are removed.
  async down(queryInterface, Sequelize) {
    await queryInterface.bulkDelete('Projects', { name: { [Sequelize.Op.in]: PROJECTS.map((project) => project.name) } });
  },
};
```

## Приложение Д (обязательное) Контроллеры

```js
const { notFound, badRequest } = require('../errors');
const { Op, fn, col, where } = require('sequelize');
const { parseListQuery } = require('../middleware/list-query');
const { NOTATIONS, LIMITS } = require('../models/diagram.constants');

const missing = (id) => notFound(`Diagram ${id} not found`);

const SORTABLE = ['id', 'title', 'notation', 'priority', 'owner', 'revision', 'createdAt'];

// A part of the title is searched with instr (SQLite) or strpos (PostgreSQL) on the lowercased title, not with LIKE,
// so the characters % and _ in the search text are plain characters and need no escaping.
const filterFor = (dialect, { notation, q }) => {
  const conditions = [];
  if (notation !== undefined) conditions.push({ notation });
  if (q !== undefined) conditions.push(where(fn(dialect === 'sqlite' ? 'instr' : 'strpos', fn('lower', col('title')), q), { [Op.gt]: 0 }));
  return conditions.length > 0 ? { [Op.and]: conditions } : {};
};

// Express 5 forwards a rejected promise to the error handler, so no try/catch is needed here.
const createDiagramsController = ({ Diagram, Project }) => {
  // The foreign key is also guarded by the database, but a clear 400 beats a database error for a project that does not exist.
  const ensureProject = async (projectId) => {
    if (projectId === undefined || projectId === null || (await Project.findByPk(projectId))) return;
    throw badRequest('Invalid diagram data', [{ field: 'projectId', message: `project ${projectId} does not exist` }]);
  };

  return {
    // ?limit=&offset=&sort=&order= (see list-query.js). The answer stays an array, the full size comes in X-Total-Count.
    list: async (req, res) => {
      const { limit, offset, sort, order, notation, q } = parseListQuery(req.query, SORTABLE, { notations: NOTATIONS, maxQuery: LIMITS.title });
      const { count, rows } = await Diagram.findAndCountAll({
        where: filterFor(Diagram.sequelize.getDialect(), { notation, q }),
        order: [
          [sort, order.toUpperCase()],
          ['id', 'ASC'],
        ],
        limit,
        offset,
      });
      res.set('X-Total-Count', String(count));
      res.json(rows);
    },

    get: async (req, res, next) => {
      const diagram = await Diagram.findByPk(req.diagramId);
      return diagram ? res.json(diagram) : next(missing(req.diagramId));
    },

    create: async (req, res) => {
      await ensureProject(req.diagramFields.projectId);
      const diagram = await Diagram.create(req.diagramFields);
      res.status(201).location(`/diagrams/${diagram.id}`).json(diagram);
    },

    replace: async (req, res, next) => {
      await ensureProject(req.diagramFields.projectId);
      const [updated] = await Diagram.update(req.diagramFields, { where: { id: req.diagramId } });
      return updated ? res.json(await Diagram.findByPk(req.diagramId)) : next(missing(req.diagramId));
    },

    // PATCH: only the sent fields change, the model validators still run on them.
    update: async (req, res, next) => {
      const diagram = await Diagram.findByPk(req.diagramId);
      if (!diagram) return next(missing(req.diagramId));
      await ensureProject(req.diagramFields.projectId);
      await diagram.update(req.diagramFields);
      return res.json(diagram);
    },

    remove: async (req, res, next) => {
      const removed = await Diagram.destroy({ where: { id: req.diagramId } });
      return removed ? res.status(204).end() : next(missing(req.diagramId));
    },
  };
};

module.exports = { createDiagramsController };
```

```js
const { notFound } = require('../errors');
const { parseListQuery } = require('../middleware/list-query');

const PROJECT_SORTABLE = ['id', 'name', 'createdAt'];
const DIAGRAM_SORTABLE = ['id', 'title', 'notation', 'priority', 'owner', 'revision', 'createdAt'];

const missing = (id) => notFound(`Project ${id} not found`);

// A project groups diagrams. Creating a project with a name that already exists breaks the UNIQUE constraint,
// Sequelize throws SequelizeUniqueConstraintError and the error handler answers 409.
const createProjectsController = ({ Project, Diagram }) => ({
  list: async (req, res) => {
    const { limit, offset, sort, order } = parseListQuery(req.query, PROJECT_SORTABLE);
    const { count, rows } = await Project.findAndCountAll({
      order: [
        [sort, order.toUpperCase()],
        ['id', 'ASC'],
      ],
      limit,
      offset,
    });
    res.set('X-Total-Count', String(count));
    res.json(rows);
  },

  get: async (req, res, next) => {
    const project = await Project.findByPk(req.projectId);
    return project ? res.json(project) : next(missing(req.projectId));
  },

  // The many side of the one-to-many link: all diagrams of one project, with the same paging as /diagrams.
  listDiagrams: async (req, res, next) => {
    const project = await Project.findByPk(req.projectId);
    if (!project) return next(missing(req.projectId));
    const { limit, offset, sort, order } = parseListQuery(req.query, DIAGRAM_SORTABLE);
    const { count, rows } = await Diagram.findAndCountAll({
      where: { projectId: project.id },
      order: [
        [sort, order.toUpperCase()],
        ['id', 'ASC'],
      ],
      limit,
      offset,
    });
    res.set('X-Total-Count', String(count));
    return res.json(rows);
  },

  create: async (req, res) => {
    const project = await Project.create(req.projectFields);
    res.status(201).location(`/projects/${project.id}`).json(project);
  },

  // The diagrams of the project stay, the database clears their projectId (ON DELETE SET NULL).
  remove: async (req, res, next) => {
    const removed = await Project.destroy({ where: { id: req.projectId } });
    return removed ? res.status(204).end() : next(missing(req.projectId));
  },
});

module.exports = { createProjectsController };
```

## Приложение Е (обязательное) Журнал

```js
const MAX_PATH = 200;

// Request-controlled text is written to the log, so control characters (a new line would forge a log line)
// are replaced and the length is capped. The query string is dropped: it may carry tokens.
const clean = (text, max) =>
  String(text)
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, '?')
    .slice(0, max);

// Even variant: the log goes to a database table, not to a file.
// The row is written before the route runs. If that fails the error goes to the error handler, so the client gets 500.
// The status is added after the response is sent, on a best-effort basis.
const createRequestLogger =
  ({ RequestLog }) =>
  async (req, res, next) => {
    let row;
    try {
      row = await RequestLog.create({
        method: clean(req.method, 10),
        path: clean(req.path, MAX_PATH),
        ip: clean(req.ip ?? 'unknown', 64),
      });
    } catch (error) {
      return next(error);
    }
    res.on('finish', () => {
      row.update({ status: res.statusCode }).catch((error) => console.error('Cannot save the response status to the request log:', error.message));
    });
    return next();
  };

// Personal data (the address of the client, the time and the path of a request) is kept for a limited time only:
// rows older than the retention period are deleted at the start and then once an hour.
const DEFAULT_RETENTION_DAYS = 30;
const HOUR_MS = 60 * 60 * 1000;

const purgeOldLogs = async ({ RequestLog }, days = DEFAULT_RETENTION_DAYS, now = Date.now) => {
  const { Op } = require('sequelize');
  return RequestLog.destroy({ where: { createdAt: { [Op.lt]: new Date(now() - days * 24 * HOUR_MS) } } });
};

// Returns the timer, so a test or a graceful stop can clear it. A failed purge is reported and tried again next hour.
const startLogRetention = (models, days = DEFAULT_RETENTION_DAYS) => {
  const run = () => purgeOldLogs(models, days).catch((error) => console.error('Cannot delete old request log rows:', error.message));
  run();
  return setInterval(run, HOUR_MS).unref();
};

module.exports = { createRequestLogger, clean, purgeOldLogs, startLogRetention };
```
