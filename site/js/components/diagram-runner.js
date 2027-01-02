// @ts-nocheck -- type-check debt: remove this line when the file passes npm run typecheck
import { scopedKey } from '../storage/scope.js';
import { renderDiagram, checkHealth } from '../api/apiService.js';
import { API_CONFIG } from '../api/config.js';
import { createCache, createHistory } from '../storage/localStorage.js';
import { engineForFormat, findEngine } from '../engines/engines.js';
import { createInputBuilder, createModelParser } from '../utils/heavy-render.js';
import { isTooLarge } from '../utils/input-limit.js';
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

  const buildInput = createInputBuilder();
  const parseSource = createModelParser(parseDiagram);
  const runUnsafe = async ({ refresh = false } = {}) => {
    showAction();
    const text = source();
    if (isTooLarge(text)) {
      // A source over the limit is never parsed or drawn; the last good drawing stays.
      controller?.abort();
      setBusy(false);
      setStatus(ui('tooLarge', {}, lang));
      setState('errors');
      return false;
    }
    const parsed = parseSource(text);
    const model = parsed instanceof Promise ? await parsed : parsed;
    if (model === undefined) return false;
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
    const built = buildInput(engine, model, source());
    const input = built instanceof Promise ? await built : built;
    if (input === undefined) return false;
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
