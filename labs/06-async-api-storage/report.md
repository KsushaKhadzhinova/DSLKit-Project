# Лабораторная работа №6. Работа с API браузера и асинхронными операциями

## 1 Цель работы

Освоить асинхронное программирование в JavaScript, работу с Fetch API, форматом JSON и клиентским хранением данных на примере интеграции внешнего API в проект DSLKit, веб-редактор диаграмм как кода, тематика которого соответствует направлению SaaS и будущему курсовому проекту.

## 2 Краткие теоретические сведения

**Асинхронность.** JavaScript выполняется в одном потоке, а долгие операции (сеть, таймеры) передаются браузеру. Когда операция завершается, цикл событий ставит её обработчик в очередь и вызывает его, когда стек вызовов пуст.

**Promise и async/await.** Promise представляет результат, который появится позже, и находится в одном из состояний: ожидание, выполнен или отклонён. Запись `async/await` позволяет писать асинхронный код как последовательный, а ошибки ловить блоком `try/catch`.

**Fetch API.** Функция `fetch` отправляет HTTP-запрос и возвращает Promise с объектом `Response`. Она отклоняется только при сетевой ошибке, поэтому статус ответа нужно проверять через `response.ok`. Тело читается методами `json()` и `text()`, отмена запроса выполняется через `AbortController`.

**JSON и LocalStorage.** Объекты превращаются в строки методом `JSON.stringify` и восстанавливаются методом `JSON.parse`. LocalStorage хранит строки по ключам, работает синхронно и вмещает несколько мегабайт, поэтому для кэша нужны срок жизни и ограничение размера.

**Безопасность.** Ключи в клиентском коде видны всем, поэтому секреты не хранят в репозитории, а чужой ответ считают недоверенным. Браузер разрешает запрос к другому домену только тогда, когда сервер отвечает заголовками CORS.

## 3 Ход работы

### 3.1 Выбор API и структура файлов

Работа выполнена в ветке `feature/async-api-storage`. Для проекта выбрано открытое API Kroki (`https://kroki.io`): оно по тексту рисует диаграммы, то есть решает ту же задачу, что и DSLKit, поэтому его можно использовать и в курсовом проекте. Ключ и регистрация не нужны. Применяются два запроса: `GET /health` проверяет доступность сервиса, а `POST /graphviz/svg` принимает текст Graphviz DOT и возвращает изображение SVG. Структура файлов соответствует условию и показана в таблице 1.

Таблица 1 – Структура кода интеграции с API в проекте DSLKit

| Файл | Назначение |
|---|---|
| `js/api/config.js` | Адрес сервиса, формат ответа, таймаут, число повторов, срок жизни кэша |
| `js/api/apiService.js` | Запросы `fetchData`, `postData`, `checkHealth`, `renderDiagram` и класс ошибок `ApiError` |
| `js/storage/localStorage.js` | Обёртки чтения и записи, кэш с сроком жизни, история запусков |
| `js/utils/dataParser.js` | Разбор DSL, построение DOT, ключ кэша, очистка SVG |
| `js/engines/engines.js`, `js/engines/local-engine.js` | Список движков генерации и собственный движок, который рисует в браузере |
| `js/components/diagram-runner.js` | Выбор движка из настроек, кнопки, индикатор загрузки, сообщения об ошибках, офлайн-режим |
| `js/script.js` | Точка входа, подключает компонент вместе с остальными |

### 3.2 Сервис запросов

Функция `createApi` принимает конфигурацию, функцию `fetch` и функцию паузы, поэтому в тестах сеть заменяется подставными ответами. Каждая попытка запроса получает свой `AbortController`: он срабатывает по таймауту в десять секунд или по сигналу вызывающего кода. Ошибки приводятся к классу `ApiError` с видом `network`, `timeout`, `aborted`, `http` или `invalid`, и по виду код выбирает сообщение для пользователя.

Сетевые ошибки, код 429 и коды 5xx повторяются до трёх раз с паузой, которая растёт вдвое после каждой попытки, а при коде 429 учитывается заголовок `Retry-After`. Таймаут не повторяется: попытка уже израсходовала весь лимит времени, поэтому ошибка вида `timeout` возвращается сразу. Ошибки клиента, например 400 и 404, не повторяются. Одинаковые параллельные запросы без сигнала отмены используют один общий Promise. Функция `renderDiagram` дополнительно проверяет, что в ответе есть разметка `svg`, иначе возвращает ошибку вида `invalid`.

### 3.3 Хранилище

Кэш диаграмм хранит вместе с данными момент сохранения, поэтому срок жизни в 24 часа проверяется при чтении, а при переполнении удаляются самые старые записи. История запусков хранит последние пять результатов без повторов. Оба модуля работают через общий слой `storage.js` из лабораторной работы 5, который оборачивает запись и чтение в `try/catch` и возвращает запасное значение при повреждённых данных. Ключи называются `diagram_cache`, `run_history` и `favorites`.

### 3.4 Преобразование данных

Модуль `dataParser.js` читает код из редактора: заголовок `diagram`, блоки `box` с портами `input`, `control`, `output`, `mechanism` и стрелки `arrow`. Незнакомые строки не останавливают запуск, а попадают в список пропущенных. Из модели строится текст Graphviz DOT с экранированием кавычек, обратных косых черт и переводов строк. Ответ сервера считается недоверенным, поэтому перед показом из SVG удаляются теги `script`, `foreignObject`, `style`, `use`, `image` и анимации, атрибуты `on*`, небезопасные стили и любые ссылки `href`, кроме внутренних и `http(s)`. Перед проверкой ссылки из неё убираются управляющие символы, потому что браузеры их игнорируют.

Генерация не ограничена картинкой от сервера. Движок выбирается на странице настроек (поле «Движок генерации диаграмм») и читается при каждом запуске. Три движка работают через Kroki (Graphviz, Mermaid, PlantUML), а собственный движок `local-engine.js` сам размещает блоки по столбцам, рисует стрелки, подписи и всплывающие подсказки и возвращает живой SVG с отдельными элементами `g`, `rect` и `text`. Он не отправляет запросов, поэтому работает без интернета. Для остальных движков из той же модели строятся тексты DOT, Mermaid и PlantUML, а выбор хранится в настройках сайта в LocalStorage.

### 3.5 Интеграция с интерфейсом

Запуск идёт одной кнопкой «Запустить» в шапке редактора, а пункт «Обновить с сервера» лежит в меню «⋯». Движок отрисовки выбирается на странице настроек, а его название выводится в строке состояния внизу редактора. На холсте добавлены строка состояния с `aria-live`, строка о доступности сервиса и список последних запусков. Пока идёт запрос, на холсте стоит `aria-busy`, а в строке состояния показан текст загрузки; кнопки остаются доступными, чтобы фокус клавиатуры не терялся, а новый запуск отменяет предыдущий запрос. Страница сама запускает диаграмму при открытии, а новый движок, выбранный в настройках, применяется со следующего запуска. Успешный результат показан на рисунке 1.

![Диаграмма, полученная от Kroki](figures/kroki-diagram.jpg)

Рисунок 1 – Редактор: диаграмма получена от сервиса Kroki и сохранена, в истории появилась запись

Повторный запуск с тем же кодом берёт сохранённую копию без запроса, а кнопка «Обновить с сервера» игнорирует кэш. Если запрос не удался, а копия есть, холст показывает её с пометкой «Кэшированные данные». Без копии пользователь видит понятное сообщение: сервер недоступен, время ожидания вышло, слишком много запросов или неожиданный ответ. Офлайн-режим показан на рисунке 2.

![Сохранённая копия без соединения](figures/offline-cache.jpg)

Рисунок 2 – Офлайн-режим: диаграмма показана из LocalStorage с пометкой «Кэшированные данные»

Новый запуск отменяет предыдущий запрос через `AbortController`, а отменённый запрос не выводит ошибку и не снимает индикатор загрузки нового.

### 3.6 Безопасность и ошибки

Ключ для Kroki не нужен, поэтому в репозитории нет секретов. Для будущих API в `.gitignore` добавлены файлы `.env.local` и `site/js/api/config.local.js`. Все запросы обёрнуты в обработку ошибок, подробности попадают в консоль, а пользователь получает короткое сообщение. Браузерный запрос к Kroki разрешён политикой CORS самого сервиса, на странице работает проверка доступности через `GET /health`.

### 3.7 Тестирование

Для сервиса запросов, хранилища, разбора данных и компонента написаны автоматические тесты. Сеть заменяется подставным `fetch`, поэтому тесты проверяют успех, коды 404, 429 и 503, повторы с паузами, таймаут, отмену, объединение одинаковых запросов, неверный ответ и повреждённое хранилище. Покрытие всех файлов JavaScript равно 100 процентов по строкам, ветвлениям и функциям. Интеграция дополнительно проверена в браузере Chrome с настоящим сервисом Kroki: диаграмма получена, запись попала в LocalStorage, офлайн-режим показал сохранённую копию. Отдельно без браузера проверено поведение при таймауте скриптом `tools/evidence/l6-timeout.mjs`: он вызывает клиент `createApi` с диаграммой Mermaid и считает вызовы `fetch`. Сервис kroki.io был доступен: обычный запрос выполнен за один вызов, а запрос с таймаутом 1 мс дал ровно один вызов и ошибку `timeout` с текстом «Request timed out» за 13 мс. Код 5xx настоящий сервис по требованию не выдаёт, поэтому остальные случаи проверены на локальной заглушке: при зависшем ответе и таймауте 300 мс получен один запрос и ошибка `timeout` за 335 мс; при двух ответах 503 и затем 200 сделано три запроса с паузами 50 и 100 мс, результат получен; при постоянном 503 сделано четыре запроса (первый и три повтора) с паузами 50, 100 и 200 мс, затем ошибка `http` со статусом 503. Снимки вкладок Network и Application и проверка в Firefox и Edge остаются задачей на этап приёмки.

### 3.8 Фиксация изменений

Коммит с реализацией: https://github.com/KsushaKhadzhinova/DSLKit-Project/commit/2102742. Сообщение коммита: `feat: integrate external API, caching and localStorage for SaaS diagram editor`.

### 3.9 Проверка в DevTools

Работа проверена в Chrome 155: запросы на вкладке Network, хранилище на панели Application. Ключи хранилища названы по смыслу данных (`diagram_cache`, `run_history`) вместо названий `cached_products` и `search_history` из примера задания, потому что проект хранит диаграммы, а не товары.

Запрос к сервису показан на рисунке 3: метод POST на адрес kroki.io/graphviz/svg, статус 200 и тип ответа image/svg+xml.

![Снимок DevTools](figures/devtools-01-kroki-request.png)

Рисунок 3 – Вкладка Network: запрос к Kroki

Отправленное тело запроса показано на рисунке 4: это текст DOT, построенный из DSL.

![Снимок DevTools](figures/devtools-02-kroki-payload.png)

Рисунок 4 – Вкладка Payload: текст DOT, отправленный в Kroki

Хранилище показано на рисунке 5: кэш диаграмм dslkit.diagram_cache и журнал запусков dslkit.run_history, и ещё вкладка с режимом редактора.

![Снимок DevTools](figures/devtools-03-local-storage.png)

Рисунок 5 – Панель Application: LocalStorage редактора

Состояние ошибки показано на рисунке 6: при недоступном сервисе и пустом кэше редактор сообщает о проблеме и не теряет рабочую область.

![Снимок DevTools](figures/error-no-cache.png)

Рисунок 6 – Редактор при недоступном сервисе и пустом кэше

## Заключение

Для проекта DSLKit подключено открытое API Kroki: код диаграммы из редактора превращается в Graphviz DOT, отправляется запросом `POST`, а полученный SVG очищается и рисуется на холсте. Запросы выполняются с таймаутом, повторами и отменой, результаты сохраняются в LocalStorage на 24 часа, а без связи показывается сохранённая копия с пометкой. Автоматические тесты покрывают весь код, а интеграция проверена в браузере с настоящим сервисом. Остаётся приложить снимки инструментов разработчика и проверить страницы в Firefox и Edge.

## Приложение А – Листинг файла config.js

```js
// Kroki renders diagrams from text and needs no API key, so nothing secret lives in the repository.
export const API_CONFIG = {
  baseUrl: 'https://kroki.io',
  diagramType: 'graphviz',
  outputFormat: 'svg',
  // The own rendering API of DSLKit lives on the same server as the pages.
  ownBaseUrl: '',
  ownPath: '/api/render',
  timeoutMs: 10000,
  retries: 3,
  retryDelayMs: 300,
  maxRetryDelayMs: 5000,
  cacheTtlMs: 24 * 60 * 60 * 1000,
};
```

## Приложение Б – Листинг файла apiService.js

```js
import { API_CONFIG } from './config.js';
import { apiOrigin } from '../storage/server-api.js';

export class ApiError extends Error {
  /**
   * @param {string} message
   * @param {{ kind?: string, status?: number | null }} [details]
   */
  constructor(message, { kind, status = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.kind = kind;
    this.status = status;
    /** @type {Response | undefined} */
    this.response = undefined;
  }
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const isRetryable = (error) => error.kind === 'network' || error.status === 429 || (error.status !== null && error.status >= 500);

const retryAfterMs = (response, fallback, max) => {
  const seconds = Number(response?.headers?.get?.('Retry-After'));
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds * 1000, max) : fallback;
};

export const createApi = ({ config = API_CONFIG, fetchImpl = globalThis.fetch?.bind(globalThis), sleep = defaultSleep } = {}) => {
  const inflight = new Map();

  // One attempt: the caller's signal and the timeout both abort the same fetch.
  const attempt = async (url, { method, body, headers, signal, timeoutMs }) => {
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    if (signal?.aborted) controller.abort();
    signal?.addEventListener('abort', onAbort, { once: true });
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };
    let response;
    try {
      response = await fetchImpl(url, { method, body, headers, signal: controller.signal });
    } catch {
      cleanup();
      if (timedOut) throw new ApiError('Request timed out', { kind: 'timeout' });
      if (signal?.aborted) throw new ApiError('Request was cancelled', { kind: 'aborted' });
      throw new ApiError('Network error', { kind: 'network' });
    }
    cleanup();
    if (!response.ok) {
      const error = new ApiError(`HTTP ${response.status}`, { kind: 'http', status: response.status });
      error.response = response;
      throw error;
    }
    return response;
  };

  // Retries network failures, 429 and 5xx (a timeout is final, it already took the whole time limit) up to `retries` times with exponential backoff.
  /** @type {(path: string, options?: { method?: string, body?: any, headers?: Record<string, string>, baseUrl?: string, signal?: AbortSignal, timeoutMs?: number, retries?: number, parse?: string }) => Promise<any>} */
  const send = async (
    path,
    { method = 'GET', body, headers = {}, baseUrl, signal, timeoutMs = config.timeoutMs, retries = config.retries, parse = 'text' } = {},
  ) => {
    const url = `${baseUrl ?? config.baseUrl}${path}`;
    const tryOnce = async (attemptNumber) => {
      try {
        const response = await attempt(url, { method, body, headers, signal, timeoutMs });
        try {
          return parse === 'json' ? await response.json() : await response.text();
        } catch {
          throw new ApiError('The response could not be read', { kind: 'invalid' });
        }
      } catch (error) {
        if (!isRetryable(error) || attemptNumber >= retries) throw error;
        const backoff = Math.min(config.retryDelayMs * 2 ** attemptNumber, config.maxRetryDelayMs);
        await sleep(retryAfterMs(error.response, backoff, config.maxRetryDelayMs));
        if (signal?.aborted) throw new ApiError('Request was cancelled', { kind: 'aborted' });
        return tryOnce(attemptNumber + 1);
      }
    };
    return tryOnce(0);
  };

  // Identical parallel requests without a signal share one promise; requests with a signal stay separate so cancelling one cannot break another.
  const request = (path, options = {}) => {
    if (options.signal) return send(path, options);
    const key = `${options.method ?? 'GET'} ${options.parse ?? 'text'} ${path} ${options.body ?? ''}`;
    if (!inflight.has(key)) {
      const promise = send(path, options).finally(() => inflight.delete(key));
      inflight.set(key, promise);
    }
    return inflight.get(key);
  };

  /** @param {string} path @param {{ params?: Record<string, string>, [option: string]: any }} [config] */
  const fetchData = (path, { params = {}, ...options } = {}) => {
    const query = new URLSearchParams(params).toString();
    return request(query ? `${path}?${query}` : path, options);
  };

  /** @param {string} path @param {any} body @param {{ headers?: Record<string, string>, [option: string]: any }} [config] */
  const postData = (path, body, { headers = {}, ...options } = {}) => request(path, { ...options, method: 'POST', body, headers });

  const checkHealth = (options = {}) => fetchData('/health', { ...options, parse: 'json' });

  // Sends diagram source (Graphviz DOT) and returns the SVG text; anything else is rejected as an unexpected answer.
  // The engine type `dslkit` goes to the own server (JSON in, SVG out); any other type is a Kroki endpoint.
  const renderDiagram = async (source, { type = config.diagramType, format = config.outputFormat, ...options } = {}) => {
    const svg =
      type === 'dslkit'
        ? await postData(config.ownPath, JSON.stringify({ source }), {
            ...options,
            baseUrl: config.ownBaseUrl || apiOrigin(),
            headers: { 'Content-Type': 'application/json', Accept: 'image/svg+xml' },
          })
        : await postData(`/${type}/${format}`, source, { ...options, headers: { 'Content-Type': 'text/plain' } });
    if (!/<svg[\s>]/i.test(svg)) throw new ApiError('The service did not return a diagram', { kind: 'invalid' });
    return svg;
  };

  return { fetchData, postData, checkHealth, renderDiagram };
};

export const { fetchData, postData, checkHealth, renderDiagram } = createApi();
```

## Приложение В – Листинг файла localStorage.js

```js
import { createMemoryBackend, createStorage, getStorage } from '../utils/storage.js';

export const STORAGE_KEYS = {
  diagramCache: 'diagram_cache',
  history: 'run_history',
};

const MAX_CACHE_ENTRIES = 20;
const MAX_HISTORY = 5;

const isPlainObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

// Thin wrappers named in the lab assignment; the storage object already handles JSON and write errors.
export const saveToLocalStorage = (key, data, storage = getStorage()) => storage.set(key, data);
export const loadFromLocalStorage = (key, storage = getStorage()) => storage.get(key, null);

// Cache with a time-to-live: every entry keeps the moment it was saved, the oldest entries go first when the cache is full.
/** @param {{ storage?: any, ttlMs?: number, now?: () => number, maxEntries?: number }} [options] */
export const createCache = ({ storage = createStorage(createMemoryBackend()), ttlMs, now = () => Date.now(), maxEntries = MAX_CACHE_ENTRIES } = {}) => {
  const readAll = () => {
    const saved = storage.get(STORAGE_KEYS.diagramCache, {});
    return isPlainObject(saved) ? saved : {};
  };

  return {
    get(key) {
      const entry = readAll()[key];
      if (!isPlainObject(entry) || !Number.isFinite(entry.savedAt)) return null;
      return { data: entry.data, savedAt: entry.savedAt, expired: now() - entry.savedAt > ttlMs };
    },
    set(key, data) {
      const entries = { ...readAll(), [key]: { data, savedAt: now() } };
      const keys = Object.keys(entries).sort((a, b) => entries[a].savedAt - entries[b].savedAt);
      keys.slice(0, Math.max(0, keys.length - maxEntries)).forEach((old) => delete entries[old]);
      return storage.set(STORAGE_KEYS.diagramCache, entries);
    },
    clear() {
      return storage.remove(STORAGE_KEYS.diagramCache);
    },
  };
};

// The last runs, newest first, without repeats.
export const createHistory = ({ storage = createStorage(createMemoryBackend()), limit = MAX_HISTORY } = {}) => {
  const read = () => {
    const saved = storage.get(STORAGE_KEYS.history, []);
    return Array.isArray(saved) ? saved.filter(isPlainObject) : [];
  };
  return {
    list: read,
    add(entry) {
      if (!isPlainObject(entry)) return read();
      const next = [entry, ...read().filter((item) => item.key !== entry.key)].slice(0, limit);
      storage.set(STORAGE_KEYS.history, next);
      return next;
    },
    clear() {
      storage.remove(STORAGE_KEYS.history);
    },
  };
};
```

## Приложение Г – Листинг файла dataParser.js

```js
const PORTS = ['input', 'control', 'output', 'mechanism'];
// The label may hold escaped characters (\" \\ \n), the way the canvas writes a label with a quote or a backslash.
const BOX_PATTERN = /^box\s+(\S+)\s+"((?:[^"\\]|\\.)*)"((?:\s+pos=[^\s{]+|\s*\{)*)\s*$/;
const PORT_PATTERN = /^(input|control|output|mechanism)\s*:\s*(.+)$/;
const ARROW_PATTERN = /^arrow\s+(\S+?)(?:\.(\w+))?\s*->\s*(\S+?)(?:\.(\w+))?$/;
// The title runs to the last quote of the line, so quotes inside it do not break the header.
const DIAGRAM_PATTERN = /^diagram\s+(\S+)(?:\s+"(.*)")?$/;

// Reads the DSL shown in the editor. Lines it does not understand are reported instead of stopping the run.
export const parseDsl = (source) => {
  const model = { type: 'diagram', title: '', boxes: [], arrows: [], skipped: [], boxLines: [], arrowLines: [] };
  let box = null;
  String(source)
    .split(/\r?\n/)
    .forEach((raw, index) => {
      const line = raw.trim();
      if (line === '') return;
      let match;
      if ((match = DIAGRAM_PATTERN.exec(line))) {
        model.type = match[1];
        model.title = match[2] ?? '';
      } else if ((match = BOX_PATTERN.exec(line))) {
        const pos = /pos=(\S+)/.exec(match[3])?.[1];
        box = {
          id: match[1],
          name: match[2].replace(/\\(.)/g, (_, char) => (char === 'n' ? '\n' : char)),
          ports: Object.fromEntries(PORTS.map((port) => [port, []])),
          ...(pos === undefined ? {} : { pos }),
        };
        model.boxes.push(box);
        model.boxLines.push(index + 1);
      } else if ((match = PORT_PATTERN.exec(line)) && box) {
        box.ports[match[1]].push(match[2].trim());
      } else if ((match = ARROW_PATTERN.exec(line))) {
        model.arrows.push({ from: match[1], fromPort: match[2] ?? '', to: match[3], toPort: match[4] ?? '' });
        model.arrowLines.push(index + 1);
      } else if (line !== '}') {
        model.skipped.push(index + 1);
      }
    });
  return model;
};

const quote = (text) => `"${String(text).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, '\\n')}"`;

const portLabel = (port, side) => (port ? `${side}: ${port}` : '');

// Turns the parsed model into Graphviz DOT, the format the Kroki endpoint accepts.
export const toDot = (model) => {
  const lines = [
    'digraph diagram {',
    '  rankdir=LR;',
    '  node [shape=box, style=rounded, fontname="Helvetica"];',
    '  edge [fontname="Helvetica", fontsize=10];',
  ];
  if (model.title) lines.push(`  label=${quote(model.title)};`, '  labelloc=t;');
  model.boxes.forEach((box) => {
    const details = PORTS.filter((port) => box.ports[port].length > 0).map((port) => `${port}: ${box.ports[port].join(', ')}`);
    lines.push(`  ${quote(box.id)} [label=${quote([`${box.id} ${box.name}`, ...details].join('\n'))}];`);
  });
  model.arrows.forEach((arrow) => {
    const label = [portLabel(arrow.fromPort, 'from'), portLabel(arrow.toPort, 'to')].filter(Boolean).join(' ');
    lines.push(`  ${quote(arrow.from)} -> ${quote(arrow.to)}${label ? ` [label=${quote(label)}]` : ''};`);
  });
  lines.push('}');
  return lines.join('\n');
};

const detailLines = (box) => PORTS.filter((port) => box.ports[port].length > 0).map((port) => `${port}: ${box.ports[port].join(', ')}`);

const edgeLabel = (arrow) => [portLabel(arrow.fromPort, 'from'), portLabel(arrow.toPort, 'to')].filter(Boolean).join(' ');

// Arrows that point at boxes missing from the model are left out of formats that need every node declared.
const knownArrows = (model) => model.arrows.filter(({ from, to }) => model.boxes.some((box) => box.id === from) && model.boxes.some((box) => box.id === to));

// Mermaid flowchart text for the Kroki mermaid endpoint. Node names are numbered because Mermaid ids cannot hold arbitrary characters.
export const toMermaid = (model) => {
  const name = (id) => `n${model.boxes.findIndex((box) => box.id === id)}`;
  const text = (value) => String(value).replace(/"/g, '#quot;');
  const lines = ['flowchart LR'];
  model.boxes.forEach((box, index) => lines.push(`  n${index}["${[text(`${box.id} ${box.name}`), ...detailLines(box).map(text)].join('<br/>')}"]`));
  knownArrows(model).forEach((arrow) => {
    const label = edgeLabel(arrow);
    lines.push(`  ${name(arrow.from)} -->${label ? `|"${text(label)}"|` : ''} ${name(arrow.to)}`);
  });
  return lines.join('\n');
};

// PlantUML text for the Kroki plantuml endpoint.
export const toPlantUml = (model) => {
  const name = (id) => `n${model.boxes.findIndex((box) => box.id === id)}`;
  const text = (value) => String(value).replace(/"/g, "'").replace(/\r?\n/g, ' ');
  const lines = ['@startuml', 'left to right direction'];
  if (model.title) lines.push(`title ${text(model.title)}`);
  model.boxes.forEach((box, index) => lines.push(`rectangle "${[text(`${box.id} ${box.name}`), ...detailLines(box).map(text)].join('\\n')}" as n${index}`));
  knownArrows(model).forEach((arrow) => {
    const label = edgeLabel(arrow);
    lines.push(`${name(arrow.from)} --> ${name(arrow.to)}${label ? ` : ${text(label)}` : ''}`);
  });
  lines.push('@enduml');
  return lines.join('\n');
};

// A stable key for the cache: two independent 32-bit hashes make an accidental collision very unlikely.
export const sourceKey = (source) => {
  let first = 5381;
  let second = 2166136261;
  for (const char of String(source)) {
    const code = char.codePointAt(0);
    first = ((first * 33) ^ code) >>> 0;
    second = Math.imul(second ^ code, 16777619) >>> 0;
  }
  return `dot-${first.toString(16)}${second.toString(16)}`;
};

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const ALLOWED_TAGS = new Set(
  (
    'svg g defs title desc metadata path rect circle ellipse line polyline polygon text tspan textPath a marker symbol clipPath mask pattern ' +
    'linearGradient radialGradient stop filter feGaussianBlur feOffset feColorMatrix feBlend feFlood feMerge feMergeNode feComposite feDropShadow ' +
    'feComponentTransfer feFuncR feFuncG feFuncB feFuncA feMorphology feTurbulence feDisplacementMap'
  )
    .split(' ')
    .map((tag) => tag.toLowerCase()),
);
const ALLOWED_ATTRIBUTES =
  /^(?:id|class|style|transform|d|x|y|x1|x2|y1|y2|cx|cy|r|rx|ry|fx|fy|dx|dy|width|height|points|viewbox|preserveaspectratio|version|xmlns(?::xlink)?|xml:space|xlink:(?:href|title)|href|role|tabindex|target|rel|rotate|offset|orient|refx|refy|visibility|display|overflow|opacity|color|textlength|lengthadjust|startoffset|method|spacing|side|clip-rule|fill-rule|mix-blend-mode|vector-effect|paint-order|shape-rendering|text-rendering|image-rendering|color-interpolation(?:-filters)?|fill(?:-opacity)?|stroke(?:-[a-z]+)?|font(?:-[a-z]+)?|text-[a-z]+|letter-spacing|word-spacing|writing-mode|direction|unicode-bidi|dominant-baseline|alignment-baseline|baseline-shift|marker(?:-start|-mid|-end|width|height|units)?|clip-path|clippathunits|mask|mask(?:units|contentunits)|filter|filterunits|primitiveunits|flood-(?:color|opacity)|lighting-color|stop-(?:color|opacity)|gradient(?:units|transform)|spreadmethod|pattern(?:units|contentunits|transform)|stddeviation|in2?|result|mode|operator|type|values|tablevalues|slope|intercept|amplitude|exponent|k[1-4]|radius|basefrequency|numoctaves|seed|scale|xchannelselector|ychannelselector|aria-[a-z]+|data-[a-z0-9_.-]+)$/i;
const URL_ATTRIBUTES = /^(?:fill|stroke|filter|mask|clip-path|marker-start|marker-mid|marker-end|style)$/i;
const SAFE_LINK = /^(?:#|https?:\/\/)/i;

// The SVG comes from another server, so scripts, animations, external loads, event handlers and unsafe links are removed before it enters the page.
export const sanitizeSvg = (svgText, parser) => {
  const doc = parser.parseFromString(svgText, 'image/svg+xml');
  const svg = doc.documentElement;
  if (!svg || svg.localName !== 'svg' || doc.querySelector('parsererror')) return null;
  // Only the elements of the allowlist stay: a tag nobody listed (scripts, embeds, animation, other namespaces) is removed with its children.
  [...svg.querySelectorAll('*')]
    .filter((node) => node.namespaceURI !== SVG_NAMESPACE || !ALLOWED_TAGS.has(node.localName.toLowerCase()))
    .forEach((node) => node.remove());
  [svg, ...svg.querySelectorAll('*')].forEach((node) => {
    [...node.attributes].forEach(({ name, value }) => {
      // Control characters inside a scheme are ignored by browsers, so they are removed before the link is judged.
      const link = value.replace(new RegExp('[\u0000-\u0020\u007f-\u009f]', 'g'), '');
      const isLink = /(?:^|:)href$/i.test(name);
      const unsafeLink = isLink && !(node.localName === 'a' ? SAFE_LINK : /^#/).test(link);
      // A reference with url() may only point inside the drawing, otherwise the browser would fetch a remote resource.
      const remoteUrl = URL_ATTRIBUTES.test(name) && /url\((?!['"]?#)/i.test(link);
      // CSS escapes hide a function name from a text check, so a style that contains a backslash is dropped as well.
      const unsafeStyle = name === 'style' && (/url\(|expression\(|javascript:|@import/i.test(value) || value.includes(String.fromCharCode(92)));
      if (!ALLOWED_ATTRIBUTES.test(name) || unsafeLink || remoteUrl || unsafeStyle) node.removeAttribute(name);
    });
  });
  return svg;
};
```

## Приложение Д – Листинг файла diagram-runner.js

```js
// @ts-nocheck -- type-check debt: remove this line when the file passes npm run typecheck
import { scopedKey } from '../storage/scope.js';
import { renderDiagram, checkHealth } from '../api/apiService.js';
import { API_CONFIG } from '../api/config.js';
import { createCache, createHistory } from '../storage/localStorage.js';
import { engineForFormat, findEngine } from '../engines/engines.js';
import { notationShort, parseDiagram, pickFormat } from '../notations/index.js';
import { describeDrawing } from '../utils/node-description.js';
import { ui } from '../notations/messages.js';
import { STRICTNESS, DEFAULT_STRICTNESS, applyStrictness } from '../notations/rules.js';
import { sanitizeSvg, sourceKey } from '../utils/dataParser.js';
import { applyDiagramFont, parseTextStyle, settingsTextStyle } from '../utils/fonts.js';
import { stripXmlControl } from '../utils/xml-chars.js';
import { createTranslator } from '../utils/i18n.js';
import { showProblems } from './problems-panel.js';
import { showCode } from './code-lines.js';
import { isFreeSource, withMode, applyFreeMode, strictCount } from '../notations/free-mode.js';
import { formatDateTime, pageLanguage } from '../utils/lang.js';

const MESSAGES = {
  empty: 'В редакторе нет кода диаграммы.',
  offline: 'Нет соединения с интернетом.',
  timeout: 'Сервер не ответил вовремя. Попробуйте ещё раз.',
  network: 'Сервер временно недоступен. Проверьте соединение.',
  invalid: 'Сервис вернул неожиданный ответ.',
  rejected: 'Сервис не принял код диаграммы.',
  limit: 'Слишком много запросов. Подождите немного и повторите.',
  server: (status) => `Сервер вернул ошибку (код ${status}).`,
};

const errorMessage = (error) => {
  if (error.kind === 'http') {
    if (error.status === 429) return MESSAGES.limit;
    if (error.status === 400) return MESSAGES.rejected;
    return MESSAGES.server(error.status);
  }
  return MESSAGES[error.kind] ?? MESSAGES.network;
};

const READY = 'Диаграмма готова.';
const MAX_CACHED_SVG = 200_000;

// The state of the canvas, said at the canvas, in the status bar and in the accessible name of the drawing.
const ERRORS = 'Есть ошибки, показана последняя успешная диаграмма';
const FIRST_ERRORS = 'Есть ошибки, диаграмма может быть неполной';
const STALE = 'Холст показывает прошлую версию: в коде есть ошибки';
const STATES = { building: 'Строится', ready: 'Готово', errors: ERRORS, 'errors-first': FIRST_ERRORS, empty: '', failed: '' };

export const initDiagramRunner = ({
  root = document,
  storage,
  api = { renderDiagram, checkHealth },
  now = () => Date.now(),
  logger = console,
  isOnline = () => root.defaultView.navigator.onLine,
  autoRun = true,
} = {}) => {
  const page = root.querySelector('.app-page--editor');
  const status = page?.querySelector('.canvas__status');
  if (!status) return null;
  const engineLabel = page.querySelector('.editor-status__engine');

  const refreshButton = page.querySelector('.canvas__refresh');
  const remote = page.querySelector('.canvas__remote');
  const local = page.querySelector('.canvas__diagram');
  const service = page.querySelector('.canvas__service');
  const historyList = page.querySelector('.canvas__history');
  const canvas = page.querySelector('.canvas');
  const parser = new root.defaultView.DOMParser();
  const cache = createCache({ storage, ttlMs: API_CONFIG.cacheTtlMs, now });
  const history = createHistory({ storage });
  let controller = null;

  const tr = createTranslator(root);
  const lang = pageLanguage(root);
  const savedCopy = (ms) => `${tr('Показана сохранённая копия от')} ${formatDateTime(ms, lang)}.`;
  // The plain "ready" note is only for screen readers: a sighted user sees the drawing. Every other note (saved copy, loading, errors) stays visible.
  const setStatus = (text) => {
    status.textContent = tr(text);
    status.dataset.state = text === READY ? 'ready' : 'note';
  };
  const setBusy = (busy) => {
    canvas.setAttribute('aria-busy', String(busy));
  };
  // The last run without errors: its code is what the export takes while the code in the editor has errors.
  let good = null;
  let hasErrors = false;
  const setState = (name) => {
    canvas.dataset.state = name;
    // The mark sits on the drawing itself: it is the code of an earlier run, not the code in the editor.
    if (name === 'errors') remote.dataset.stale = tr(STALE);
    else delete remote.dataset.stale;
    page.querySelectorAll('[data-canvas-state]').forEach((node) => (node.textContent = tr(STATES[name])));
    page.dispatchEvent(new root.defaultView.CustomEvent('dslkit:canvas-state', { detail: { state: name, source: good?.source ?? null } }));
  };

  // The path "A-0 › A0" is a notion of IDEF0 decomposition, so no other notation shows it.
  const showPath = (model, short) => {
    const boxes = model.notation === 'idef0' ? model.boxes : [];
    const children = boxes.some((box) => box.id !== 'A-0');
    const crumb = page.querySelector('.canvas__breadcrumb');
    if (crumb) crumb.textContent = boxes.length === 0 ? '' : children ? 'A-0 › A0' : 'A-0';
    const caption = canvas.querySelector('figcaption');
    if (caption) caption.textContent = ui('notation', { name: short }, lang);
  };

  const source = () => [...page.querySelectorAll('.code__line code')].map((line) => line.textContent).join('\n');

  // The engine is chosen on the settings page and read again on every run.
  const currentEngine = () => {
    const saved = storage.get(scopedKey(storage, 'settings'), {});
    return findEngine(saved !== null && typeof saved === 'object' ? saved['diagram-engine'] : undefined);
  };

  // The engine is chosen on the settings page; the footer of the editor only names the one that will draw.
  const showAction = () => {
    if (engineLabel) engineLabel.textContent = tr(currentEngine().label);
  };

  // What the drawing is, for a screen reader and for the exported file: the title of the diagram and its type, not the engine that drew it.
  let drawingName = '';
  let drawingModel = null;
  const show = (svgText, note, engine = currentEngine(), tracked = true) => {
    const svg = sanitizeSvg(svgText, parser);
    if (!svg) return false;
    // A group, not an image: the blocks inside are focusable buttons, and an image may not contain interactive controls.
    svg.setAttribute('role', 'group');
    svg.setAttribute('aria-label', stripXmlControl(tr(`Диаграмма: ${drawingName}`)));
    remote.dataset.engine = engine.id;
    const drawing = root.importNode(svg, true);
    const settings = storage.get(scopedKey(storage, 'settings'), {});
    // The style of the project wins over the one of the settings; a project without a style keeps following the settings.
    const style = page.dataset.textStyle ? parseTextStyle(page.dataset.textStyle) : settingsTextStyle(settings);
    applyDiagramFont(drawing, style.font, style);
    if (drawingModel) describeDrawing(drawing, drawingModel, lang);
    remote.replaceChildren(drawing);
    remote.hidden = false;
    local?.setAttribute('hidden', '');
    if (!tracked) {
      setStatus(note);
      return true;
    }
    if (hasErrors) {
      // Nothing without errors was drawn before, so this drawing is all there is, and it is said to be incomplete.
      // The notes about a saved copy or a cache stay: they say where the drawing came from.
      status.textContent = note === READY ? `${tr(FIRST_ERRORS)}.` : `${tr(FIRST_ERRORS)}. ${tr(note)}`;
      status.dataset.state = 'note';
      setState('errors-first');
    } else {
      good = { source: source() };
      setStatus(note);
      setState('ready');
    }
    return true;
  };

  const renderHistory = () => {
    if (!historyList) return;
    const items = history.list();
    historyList.replaceChildren(
      ...items.map((entry) => {
        const item = root.createElement('li');
        const button = root.createElement('button');
        button.type = 'button';
        button.className = 'button button--ghost canvas__history-item';
        button.dataset.key = entry.key;
        button.textContent = `${entry.title || tr('Без названия')} · ${formatDateTime(entry.at, lang)}`;
        item.append(button);
        return item;
      }),
    );
    historyList.hidden = items.length === 0;
  };

  // Kroki is an external service: it is asked about only when the user draws through it, never when the editor opens.
  const checkService = () => {
    if (!service) return;
    Promise.resolve()
      .then(() => api.checkHealth())
      .then(() => {
        service.textContent = '';
      })
      .catch(() => {
        service.textContent = tr('Сервис Kroki недоступен, будут использованы сохранённые копии');
      });
  };

  const MODE_KEY = 'dslkit.strictness';
  const strictness = () => {
    const mode = storage.get(MODE_KEY, null);
    return STRICTNESS.includes(mode) ? mode : DEFAULT_STRICTNESS;
  };
  const problemsStatus = page.querySelector('.problems__status');
  if (problemsStatus) {
    const select = root.createElement('select');
    select.className = 'problems__strictness';
    select.setAttribute('aria-label', ui('strictness', {}, lang));
    STRICTNESS.forEach((mode) => select.append(new root.defaultView.Option(ui(mode, {}, lang), mode)));
    select.value = strictness();
    // A screen reader hears the new mode at once; the list below it is rebuilt by the run.
    const note = root.createElement('span');
    note.className = 'problems__strictness-note visually-hidden';
    note.setAttribute('role', 'status');
    select.addEventListener('change', () => {
      storage.set(MODE_KEY, select.value);
      note.textContent = `${ui('strictness', {}, lang)}: ${ui(select.value, {}, lang)}`;
      run();
    });
    problemsStatus.before(select, note);
  }

  // Free mode lives in the text of the diagram (a comment line), so it belongs to the project, not to the browser.
  const freeButton = root.createElement('button');
  const softButton = root.createElement('button');
  const modeNote = root.createElement('span');
  const syncMode = (free) => {
    freeButton.setAttribute('aria-pressed', String(free));
    freeButton.textContent = ui(free ? 'modeFree' : 'modeStrict', {}, lang);
    page.dataset.mode = free ? 'free' : 'strict';
  };
  if (problemsStatus) {
    freeButton.type = 'button';
    freeButton.className = 'button button--ghost problems__free';
    // The name is the visible text (the mode); the explanation is a tooltip, not a replacement name.
    freeButton.title = ui('modeLabel', {}, lang);
    softButton.type = 'button';
    softButton.className = 'button button--ghost problems__soft';
    softButton.hidden = true;
    softButton.setAttribute('aria-expanded', 'false');
    modeNote.className = 'problems__mode-note visually-hidden';
    modeNote.setAttribute('role', 'status');
    syncMode(isFreeSource(source()));
    freeButton.addEventListener('click', () => {
      const text = source();
      const toFree = !isFreeSource(text);
      const back = toFree ? 0 : strictCount(parseDiagram(text).problems);
      showCode(root, page.querySelector('.code__lines'), withMode(text, toFree));
      modeNote.textContent = toFree ? ui('modeFreeNote', {}, lang) : ui('modeBack', { n: back }, lang);
      syncMode(toFree);
      run();
    });
    softButton.addEventListener('click', () => {
      const open = softButton.getAttribute('aria-expanded') !== 'true';
      softButton.setAttribute('aria-expanded', String(open));
      page.querySelectorAll('.problems__item--soft').forEach((item) => (item.hidden = !open));
    });
    page.querySelector('.problems__tabs').append(freeButton, softButton, modeNote);
  }

  const runUnsafe = async ({ refresh = false } = {}) => {
    showAction();
    const model = parseDiagram(source());
    const short = model.notation ? notationShort(model) : '?';
    drawingName = model.title ? `${model.title} (${short})` : short;
    drawingModel = model;
    const free = isFreeSource(source());
    syncMode(free);
    const problems = free ? applyFreeMode(model.problems) : applyStrictness(model.problems, strictness());
    const soft = problems.filter((item) => item.soft).length;
    softButton.hidden = soft === 0;
    softButton.textContent = ui('softShow', { n: soft }, lang);
    softButton.setAttribute('aria-expanded', 'false');
    showProblems({ root, page, problems, lang, file: page.querySelector('.editor-tabs__tab--active span')?.textContent.trim() ?? 'order.dsl' });
    // The A-0 path belongs to IDEF0 only.
    page.querySelectorAll('.canvas__breadcrumb').forEach((node) => (node.hidden = short !== 'IDEF0'));
    page.querySelectorAll('.editor-status__type').forEach((node) => (node.textContent = short));
    page.querySelectorAll('[data-notation-label]').forEach((node) => (node.textContent = ui('notation', { name: short }, lang)));
    showPath(model, short);
    hasErrors = problems.some((item) => item.severity === 'error');
    if (model.empty) {
      // The drawing of the code that is gone must not stay on the canvas.
      controller?.abort();
      remote.replaceChildren();
      remote.hidden = false;
      local?.setAttribute('hidden', '');
      setBusy(false);
      setStatus(MESSAGES.empty);
      good = null;
      setState('empty');
      return false;
    }
    if (hasErrors && good) {
      // A run with errors does not replace the drawing: the last good one stays on the canvas, and the state says so.
      controller?.abort();
      setBusy(false);
      setStatus(`${ERRORS}.`);
      setState('errors');
      return false;
    }
    const wanted = currentEngine();
    const viaKroki = wanted.type && wanted.type !== 'dslkit';
    const format = viaKroki ? pickFormat(model, wanted.type) : null;
    const engine = viaKroki && format !== wanted.type ? engineForFormat(format) : wanted;
    const fallback = engine === wanted ? '' : ` ${ui('fallback', { label: tr(engine.label) }, lang)}`;
    const input = engine.build(model, source());
    controller?.abort();
    // The own engine draws in the browser: no request, no cache, and it works offline.
    if (!engine.type) {
      setBusy(false);
      const drawn = show(input, READY, engine);
      if (!drawn) {
        status.textContent = ui('drawFailed', {}, lang);
        setState('failed');
      }
      return drawn;
    }
    const key = sourceKey(`${engine.id}
${input}`);
    const cached = cache.get(key);

    if (cached && !cached.expired && !refresh && show(cached.data, savedCopy(cached.savedAt), engine)) {
      status.textContent += fallback;
      if (fallback) status.dataset.state = 'note';
      setBusy(false);
      return true;
    }

    controller = new AbortController();
    const { signal } = controller;
    checkService();
    setBusy(true);
    setStatus('Загрузка диаграммы…');
    setState('building');
    let succeeded = false;
    try {
      if (!isOnline()) throw Object.assign(new Error('offline'), { kind: 'offline' });
      const svgText = await api.renderDiagram(input, { signal, type: engine.type });
      if (signal.aborted) throw Object.assign(new Error('cancelled'), { kind: 'aborted' });
      if (!show(svgText, READY, engine)) throw Object.assign(new Error('invalid'), { kind: 'invalid' });
      status.textContent += fallback;
      if (fallback) status.dataset.state = 'note';
      // The cache shares the browser storage with the projects: a big drawing is not kept, so it never takes their place.
      if (svgText.length < MAX_CACHED_SVG) cache.set(key, svgText);
      history.add({ key, title: model.title, at: now() });
      renderHistory();
      succeeded = true;
    } catch (error) {
      if (error.kind !== 'aborted') {
        logger.error('DSLKit: не удалось получить диаграмму', error.kind, error.status ?? '');
        const shown =
          cached && show(cached.data, `${tr('Кэшированные данные от')} ${formatDateTime(cached.savedAt, lang)}. ${tr(errorMessage(error))}`, engine);
        if (!shown) {
          // The drawing of an earlier run and the sample drawing of the page belong to other code, so neither may stay next to this error.
          remote.replaceChildren();
          remote.hidden = true;
          local?.setAttribute('hidden', '');
          setStatus(error.kind === 'offline' ? `${errorMessage(error)} Сохранённой копии этой диаграммы нет.` : errorMessage(error));
          good = null;
          setState('failed');
        }
      }
    }
    // A cancelled run belongs to an older request, so only the newest one may release the buttons.
    if (signal === controller.signal) setBusy(false);
    return succeeded;
  };

  // Whatever goes wrong while the code is read or drawn is reported on the page and in the log; the buttons are released and the editor keeps working.
  const run = async (options) => {
    try {
      return await runUnsafe(options);
    } catch (error) {
      logger.error('DSLKit: the diagram could not be processed', error);
      setBusy(false);
      status.textContent = ui('drawFailed', {}, lang);
      status.dataset.state = 'note';
      setState('failed');
      return false;
    }
  };

  refreshButton?.addEventListener('click', () => run({ refresh: true }));
  page.addEventListener('dslkit:run', () => run());
  historyList?.addEventListener('click', (event) => {
    const button = event.target.closest('.canvas__history-item');
    if (!button) return;
    const cached = cache.get(button.dataset.key);
    controller?.abort();
    setBusy(false);
    if (cached) show(cached.data, savedCopy(cached.savedAt), undefined, false);
    else setStatus('Сохранённая копия этой диаграммы уже удалена из кэша.');
  });

  showAction();
  renderHistory();
  const reveal = () => root.documentElement.classList.remove('editor-booting');
  if (autoRun) run().finally(reveal);
  else reveal();
  return { run, cache, history };
};
```
