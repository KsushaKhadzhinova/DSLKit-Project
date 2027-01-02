// @ts-nocheck -- type-check debt: remove this line when the file passes npm run typecheck
import { aiFetch } from '../storage/ai-fetch.js';
import { NOTATIONS } from '../notations/index.js';
import { fillText, formatDateTime, pageLanguage } from '../utils/lang.js';
import { BUILDABLE } from '../automation/builders.js';
import { buildFromDescription } from '../automation/build.js';
import { ACCEPT, MAX_FILE_BYTES, importUpload, pictureType, uploadKind } from '../automation/upload.js';
import { vsdxToXml } from '../utils/diagram-file-import.js';
import { checkAiCode } from '../utils/ai-check.js';
import { describeRequest, findPersonalData } from '../utils/ai-privacy.js';
import { createRequestHistory } from '../automation/history.js';
import { expertStore } from '../expert/bases.js';
import { reviewDiagram, traceLines } from '../expert/review.js';
import { currentUser } from '../storage/accounts.js';
import { readCode, showCode } from './code-lines.js';
import { bindOverlay } from './overlay.js';
import { notify } from './toast.js';

const TEXTS = {
  ru: {
    title: 'Автоматическое построение',
    lead: 'Опишите диаграмму словами, вставьте код или загрузите файл. DSLKit построит диаграмму, проверит её и вставит код в редактор.',
    aiBadgeOn: 'ИИ подключён',
    aiBadgeOff: 'Без ИИ: по правилам',
    about: 'Как это работает и что отправляется',
    sourceHelp: 'Что у вас есть?',
    ready: 'Готово: можно вставить в редактор',
    high: 'Важно',
    medium: 'Средне',
    low: 'Мелочь',
    close: 'Закрыть',
    source: 'Источник',
    idea: 'Описание',
    code: 'Код или файл',
    image: 'Картинка',
    notation: 'Нотация',
    auto: 'Определить автоматически',
    offline: 'Без ИИ: по правилам',
    build: 'Построить',
    cancel: 'Отмена',
    working: 'Строим диаграмму… Это может занять несколько секунд.',
    ideaLabel: 'Опишите идею словами',
    ideaHint: 'Например: «Сначала клиент оформляет заказ, затем менеджер проверяет наличие. Если товар есть, то отправить заказ, иначе сообщить клиенту.»',
    codeLabel: 'Код Mermaid, PlantUML, DOT или DSLKit или файл диаграммы (перетащите его сюда)',
    imageLabel: 'Картинка диаграммы или PDF (png, jpeg, webp, gif, pdf) и пояснение',
    formats:
      'Без ключа ИИ читаются файлы: draw.io (.drawio), SVG, JSON (граф, Excalidraw, Cytoscape), BPMN (.bpmn), XMI (.xmi), GraphML, GEXF, Visio (.vdx, .vsdx), DOT (.dot, .gv), CSV и TSV, Mermaid (.mmd, .md), PlantUML (.puml, .wsd), DSLKit (.dsl), текст. Картинки (png, jpeg, webp, gif) и PDF читает только ИИ. До 10 МБ.',
    file: 'Выбрать файл',
    preview: 'Код',
    problems: 'Проверка',
    noProblems: 'Ошибок и предупреждений нет.',
    problemLine: 'Строка {line}: {message}',
    insert: 'Вставить в редактор',
    inserted: 'Код вставлен в редактор.',
    review: 'Советы эксперта',
    reviewEmpty: 'Подсказок нет: диаграмма прошла проверку правил.',
    history: 'Последние запросы',
    historyEmpty: 'Запросов пока не было. Здесь появятся ваши последние описания, чтобы использовать их снова.',
    historyClear: 'Очистить историю',
    historyCleared: 'История очищена.',
    why: 'Почему такая нотация',
    chosen: 'Нотация: {name}, уверенность {cf} %.',
    ai: 'ИИ подключён (модель {model}): описание, код и картинки строятся через ИИ-провайдера. Результат проверяется парсером DSLKit. Важно: введённый текст, код и картинка отправляются ИИ-провайдеру (сторонний сервис), не вводите персональные и секретные данные.',
    noAi: 'ИИ не подключён: настройте ИИ-провайдера в .env сервера (AI_PROVIDER и ключ). Доступен упрощённый режим по правилам, а не нейросеть, и импорт Mermaid и PlantUML.',
    rules: 'Режим по правилам: это упрощённый разбор по шаблонам фраз, а не нейросеть. Проверьте результат.',
    empty: 'Введите текст.',
    imageNoAi:
      'Картинки и PDF читает только ИИ, а ИИ-провайдер на сервере не настроен (PDF читает только провайдер Anthropic). Файлы draw.io, SVG, JSON, BPMN, GraphML, DOT, CSV, Mermaid и PlantUML работают без ключа: выберите вкладку «Код или файл».',
    imageType: 'Нужна картинка png, jpeg, webp, gif или PDF.',
    bmp: 'ИИ не читает BMP: сохраните картинку как PNG или JPEG.',
    'too-big': 'Файл больше 10 МБ.',
    'no-structure': 'В файле не нашлось элементов и связей диаграммы. Если это картинка в файле, загрузите её на вкладке «Картинка».',
    'too-large': 'После распаковки файл больше 8 МБ, он отклонён.',
    'bad-file': 'Файл повреждён или не соответствует своему формату.',
    imageBig: 'Картинка больше {mb} МБ.',
    imageEmpty: 'Выберите картинку.',
    unreadable: 'Не удалось прочитать файл.',
    nothing:
      'В описании не нашлось фраз для этой нотации. Опишите шаги («сначала… затем…»), связи («у клиента много заказов») или участников («пользователь отправляет…»).',
    unknownNotation: 'Не удалось определить нотацию: выберите её вручную.',
    offlineOnly: 'Без ИИ можно построить только: BPMN, блок-схему ГОСТ, ERD, DFD и диаграмму последовательности.',
    unknown: 'Формат не распознан: нужен текст Mermaid, PlantUML или DSLKit. Описание словами выберите на вкладке «Описание».',
    unsupported: 'Диаграмма «{name}» без ИИ не импортируется: поддерживаются блок-схемы, последовательности, классы, ER и состояния.',
    'too-long': 'Текст слишком большой для импорта.',
    done: 'Диаграмма построена ({source}).',
    sourceAi: 'ИИ, попыток: {n}',
    sourceRules: 'по правилам',
    sourceImport: 'импорт',
    noKey: 'ИИ не подключён: настройте ИИ-провайдера в .env сервера (AI_PROVIDER и ключ).',
    limit: 'Лимит запросов к ИИ исчерпан, попробуйте позже.',
    limitDay: 'Лимит ИИ-помощника исчерпан: {n:запрос|запроса|запросов} в сутки. Счёт начнётся заново в {time}.',
    limitRate: 'Слишком много запросов подряд. Повторите через {s} с.',
    invalidWhy: 'Что не так: {list}',
    undo: 'Отменить вставку',
    undone: 'Вставка отменена, прежний код возвращён.',
    invalid: 'ИИ не смог получить корректный код. Уточните описание.',
    failed: 'Сбой ИИ-сервиса, попробуйте позже.',
    network: 'Нет связи с сервером.',
    cancelled: 'Построение отменено.',
    tooLarge: 'Запрос слишком велик.',
    media: 'Этот тип картинки не поддерживается.',
    badRequest: 'Запрос отклонён сервером.',
    signIn: 'Войдите и подтвердите почту, чтобы пользоваться ИИ.',
    line: 'стр. {lines}',
    insertWith: 'Вставить с замечаниями',
    rejected: 'Ответ ИИ не прошёл проверку нотации (ошибок: {n}), в редактор он не вставлен. Уточните описание или исправьте код вручную.',
    sentTitle: 'Что будет отправлено ИИ',
    sentNone: 'Сейчас ничего: без ИИ или в режиме по правилам всё считается в браузере и не уходит с компьютера.',
    sentMode: 'Режим: {mode}',
    sentText: 'Текст или код: {n} симв.',
    sentImage: 'Картинка: {kb} КБ',
    sentNotation: 'Нотация: {name}',
    sentLang: 'Язык ответа: {lang}',
    sentNot:
      'Не отправляются: имя и почта аккаунта, другие проекты, история запросов, пароли и ключи. Токен серверного входа идёт служебным заголовком, не в тексте.',
    sentGuard: 'Личные данные в тексте блокируются: почта, телефон, номер карты, ключи доступа.',
    personal: 'В запросе есть личные данные ({kinds}), он не отправлен. Уберите их и повторите.',
    kindEmail: 'почта',
    kindKey: 'ключ доступа',
    kindCard: 'номер карты',
    kindPhone: 'телефон',
    kindIban: 'номер счёта',
  },
  en: {
    title: 'Automatic build',
    lead: 'Describe the diagram in words, paste code or upload a file. DSLKit builds the diagram, checks it and puts the code into the editor.',
    aiBadgeOn: 'AI connected',
    aiBadgeOff: 'No AI: by rules',
    about: 'How it works and what is sent',
    sourceHelp: 'What do you have?',
    ready: 'Done: you can insert it into the editor',
    high: 'Important',
    medium: 'Medium',
    low: 'Minor',
    close: 'Close',
    source: 'Source',
    idea: 'Description',
    code: 'Code or file',
    image: 'Picture',
    notation: 'Notation',
    auto: 'Detect automatically',
    offline: 'Without AI: by rules',
    build: 'Build',
    cancel: 'Cancel',
    working: 'Building the diagram… It can take a few seconds.',
    ideaLabel: 'Describe the idea in words',
    ideaHint:
      'For example: "First the customer places an order, then the manager checks the stock. If the goods are in stock then ship the order, otherwise tell the customer."',
    codeLabel: 'Mermaid, PlantUML, DOT or DSLKit code, or a diagram file (drop it here)',
    imageLabel: 'A picture of a diagram or a PDF (png, jpeg, webp, gif, pdf) and a note',
    formats:
      'Without an AI key these files are read: draw.io (.drawio), SVG, JSON (graph, Excalidraw, Cytoscape), BPMN (.bpmn), XMI (.xmi), GraphML, GEXF, Visio (.vdx, .vsdx), DOT (.dot, .gv), CSV and TSV, Mermaid (.mmd, .md), PlantUML (.puml, .wsd), DSLKit (.dsl), text. Pictures (png, jpeg, webp, gif) and PDF are read by the AI only. Up to 10 MB.',
    file: 'Choose a file',
    preview: 'Code',
    problems: 'Check',
    noProblems: 'No errors and no warnings.',
    problemLine: 'Line {line}: {message}',
    insert: 'Insert into the editor',
    inserted: 'The code is inserted into the editor.',
    review: 'Tips of the expert',
    reviewEmpty: 'No tips: the diagram passed the rules.',
    history: 'Latest requests',
    historyEmpty: 'No requests yet. Your latest descriptions will appear here so that you can use them again.',
    historyClear: 'Clear the history',
    historyCleared: 'The history is cleared.',
    why: 'Why this notation',
    chosen: 'Notation: {name}, confidence {cf} %.',
    ai: 'AI is connected (model {model}): descriptions, code and pictures are built through the AI provider. The result is checked by the DSLKit parser. Note: the text, the code and the picture you enter are sent to the AI provider (a third-party service), so do not enter personal or secret data.',
    noAi: 'AI is not connected: set up the AI provider in the .env of the server (AI_PROVIDER and the key). The simplified mode by rules (not a neural network) and the import of Mermaid and PlantUML are available.',
    rules: 'Mode by rules: this is a simplified reading by phrase patterns, not a neural network. Check the result.',
    empty: 'Enter a text.',
    imageNoAi:
      'Pictures and PDF are read by the AI only, and no AI provider is set up on the server (PDF is read only by the Anthropic provider). Files of draw.io, SVG, JSON, BPMN, GraphML, DOT, CSV, Mermaid and PlantUML work without a key: use the tab "Code or file".',
    imageType: 'A png, jpeg, webp, gif or PDF file is needed.',
    bmp: 'The AI does not read BMP: save the picture as PNG or JPEG.',
    'too-big': 'The file is larger than 10 MB.',
    'no-structure': 'No elements and links of a diagram were found in the file. For a picture inside a file, load it on the tab "Picture".',
    'too-large': 'The file is larger than 8 MB when unpacked, so it is refused.',
    'bad-file': 'The file is damaged or does not match its format.',
    imageBig: 'The picture is larger than {mb} MB.',
    imageEmpty: 'Choose a picture.',
    unreadable: 'The file could not be read.',
    nothing:
      'The description has no phrases for this notation. Describe steps ("first… then…"), relations ("a customer has many orders") or participants ("the user sends…").',
    unknownNotation: 'The notation could not be detected: choose it by hand.',
    offlineOnly: 'Without AI only these can be built: BPMN, GOST flowchart, ERD, DFD and sequence diagram.',
    unknown: 'The format is not recognised: Mermaid, PlantUML or DSLKit text is needed. Choose "Description" for a text in words.',
    unsupported: 'The diagram "{name}" cannot be imported without AI: flowcharts, sequence, class, ER and state diagrams are supported.',
    'too-long': 'The text is too large to import.',
    done: 'The diagram is built ({source}).',
    sourceAi: 'AI, attempts: {n}',
    sourceRules: 'by rules',
    sourceImport: 'import',
    noKey: 'AI is not connected: set up the AI provider in the .env of the server (AI_PROVIDER and the key).',
    limit: 'The limit of AI requests is used up, try later.',
    limitDay: 'The AI assistant limit is used up: {n:request|requests} a day. The count starts again at {time}.',
    limitRate: 'Too many requests in a row. Try again in {s} s.',
    invalidWhy: 'What is wrong: {list}',
    undo: 'Undo the insertion',
    undone: 'The insertion is undone, the previous code is back.',
    invalid: 'The AI could not get correct code. Make the description clearer.',
    failed: 'The AI service failed, try later.',
    network: 'The server is not reachable.',
    cancelled: 'The build is cancelled.',
    tooLarge: 'The request is too large.',
    media: 'This kind of picture is not supported.',
    badRequest: 'The server refused the request.',
    signIn: 'Sign in and confirm your email to use the AI.',
    line: 'line {lines}',
    insertWith: 'Insert with the remarks',
    rejected: 'The AI answer failed the notation check (errors: {n}), so it was not inserted. Make the description clearer or fix the code by hand.',
    sentTitle: 'What is sent to the AI',
    sentNone: 'Nothing now: without AI, or in the mode by rules, everything is computed in the browser and stays on the computer.',
    sentMode: 'Mode: {mode}',
    sentText: 'Text or code: {n} characters',
    sentImage: 'Picture: {kb} KB',
    sentNotation: 'Notation: {name}',
    sentLang: 'Answer language: {lang}',
    sentNot:
      'Not sent: the name and email of the account, other projects, the history of requests, passwords and keys. The server sign-in token goes in a service header, not in the text.',
    sentGuard: 'Personal data in the text is blocked: email, phone, card number, access keys.',
    personal: 'The request contains personal data ({kinds}), so it was not sent. Remove it and try again.',
    kindEmail: 'email',
    kindKey: 'access key',
    kindCard: 'card number',
    kindPhone: 'phone',
    kindIban: 'account number',
  },
};
const MODES = ['idea', 'code', 'image'];
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf'];
const STATUS_ERRORS = { 401: 'signIn', 403: 'signIn', 503: 'noKey', 429: 'limit', 422: 'invalid', 413: 'tooLarge', 415: 'media' };

// The wizard "Automatic build": the source (description, code, picture), the notation, the build through the AI of the server or by rules,
// the preview of the code, the check, the review of the expert system, the insertion into the editor and the history of requests.
export const initAutomation = ({ root = document, storage, fetchImpl } = {}) => {
  const page = root.querySelector('.app-page--editor');
  const codeLines = page?.querySelector('.code__lines');
  if (!codeLines) return null;
  const view = root.defaultView;
  const lang = pageLanguage(root);
  const t = (key, params = {}) => fillText(TEXTS[lang][key], params, lang);
  const call = fetchImpl ?? aiFetch(view);
  const store = expertStore(storage);
  const history = createRequestHistory({ storage });
  const el = (tag, className, text) => {
    const node = root.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const button = (text, className = 'button button--ghost') => {
    const node = el('button', className, text);
    node.type = 'button';
    return node;
  };

  let mode = 'idea';
  let ai = { available: false, model: '', maxImageMb: 5 };
  let result = null;
  let controller = null;
  let imageData = null;

  // ----- the panel
  const panel = el('section', 'auto');
  panel.hidden = true;
  panel.setAttribute('aria-labelledby', 'auto-title');
  const head = el('div', 'auto__head');
  const title = el('h2', 'auto__title', t('title'));
  title.id = 'auto-title';
  const closeButton = button(t('close'));
  head.append(title, closeButton);
  const lead = el('p', 'auto__lead', t('lead'));
  const badge = el('span', 'auto__badge');
  const about = el('details', 'auto__about');
  const note = el('p', 'auto__note');
  const sentTitle = el('h3', 'auto__subtitle', t('sentTitle'));
  const sentList = el('ul', 'auto__list auto__sent');
  const sentNot = el('p', 'auto__sent-not', `${t('sentNot')} ${t('sentGuard')}`);
  about.append(el('summary', '', t('about')), note, sentTitle, sentList, sentNot);
  const sourceHelp = el('p', 'auto__label', t('sourceHelp'));
  const sources = el('div', 'auto__sources');
  sources.setAttribute('role', 'group');
  sources.setAttribute('aria-label', t('source'));
  const sourceButtons = MODES.map((name) => {
    const node = button(t(name));
    node.dataset.autoSource = name;
    return node;
  });
  sources.append(...sourceButtons);
  const notationLabel = el('label', 'auto__label', t('notation'));
  notationLabel.htmlFor = 'auto-notation';
  const notationBox = el('select', 'auto__select');
  notationBox.id = 'auto-notation';
  notationBox.append(
    Object.assign(el('option', '', t('auto')), { value: 'auto' }),
    ...Object.keys(NOTATIONS).map((key) => Object.assign(el('option', '', NOTATIONS[key].name[lang]), { value: key })),
  );
  const offlineLabel = el('label', 'auto__check');
  const offlineBox = el('input');
  offlineBox.type = 'checkbox';
  offlineLabel.append(offlineBox, ` ${t('offline')}`);
  const textLabel = el('label', 'auto__label');
  textLabel.htmlFor = 'auto-text';
  const textBox = el('textarea', 'auto__text');
  textBox.id = 'auto-text';
  textBox.rows = 6;
  const hint = el('p', 'auto__hint');
  const fileRow = el('div', 'auto__file');
  const fileButton = button(t('file'));
  const fileInput = el('input', 'auto__file-input');
  fileInput.type = 'file';
  fileInput.hidden = true;
  fileInput.setAttribute('aria-label', t('file'));
  const fileName = el('span', 'auto__file-name');
  fileRow.append(fileButton, fileInput, fileName);
  const actions = el('div', 'auto__actions');
  const buildButton = button(t('build'), 'button button--primary');
  const cancelButton = button(t('cancel'));
  cancelButton.hidden = true;
  actions.append(buildButton, cancelButton);
  const progress = el('progress', 'auto__progress');
  progress.hidden = true;
  progress.setAttribute('aria-label', t('working'));
  const status = el('p', 'auto__status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  const output = el('div', 'auto__output');
  output.hidden = true;
  const previewTitle = el('h3', 'auto__subtitle', t('preview'));
  const preview = el('pre', 'auto__preview');
  const chosen = el('p', 'auto__chosen');
  const why = el('details', 'auto__why');
  const problems = el('ul', 'auto__list');
  const outputActions = el('div', 'auto__actions');
  const insertButton = button(t('insert'), 'button');
  const ready = el('p', 'auto__ready', t('ready'));
  const undoButton = button(t('undo'), 'button');
  undoButton.hidden = true;
  outputActions.append(insertButton, undoButton);
  const reviewTitle = el('h3', 'auto__subtitle', t('review'));
  const reviewList = el('ul', 'auto__list auto__tips');
  output.append(ready, previewTitle, preview, chosen, why, el('h3', 'auto__subtitle', t('problems')), problems, outputActions, reviewTitle, reviewList);
  const historyTitle = el('h3', 'auto__subtitle', t('history'));
  const historyList = el('ul', 'auto__list');
  const clearButton = button(t('historyClear'));
  panel.append(
    head,
    lead,
    badge,
    about,
    sourceHelp,
    sources,
    notationLabel,
    notationBox,
    offlineLabel,
    textLabel,
    hint,
    textBox,
    fileRow,
    actions,
    progress,
    status,
    output,
    historyTitle,
    historyList,
    clearButton,
  );
  page.append(panel);

  // ----- state
  const say = (text, kind) => {
    status.textContent = text;
    status.dataset.kind = kind ?? '';
    status.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    if (text !== '') notify(root, text, kind);
    return text;
  };
  const setMode = (name) => {
    mode = name;
    sourceButtons.forEach((node) => node.setAttribute('aria-pressed', String(node.dataset.autoSource === name)));
    textLabel.textContent = t(`${name}Label`);
    hint.textContent = name === 'idea' ? t('ideaHint') : t('formats');
    fileRow.hidden = name === 'idea';
    fileInput.accept = ACCEPT;
    offlineLabel.hidden = name !== 'idea' || !ai.available;
    renderSent();
    return name;
  };
  const setNote = () => {
    note.textContent = ai.available ? t('ai', { model: ai.model }) : t('noAi');
    badge.textContent = t(ai.available ? 'aiBadgeOn' : 'aiBadgeOff');
    badge.dataset.ai = String(ai.available);
    offlineLabel.hidden = mode !== 'idea' || !ai.available;
    renderSent();
    return ai.available;
  };
  // The screen "what is sent": the fields of the request as they are now, or the statement that nothing leaves the computer.
  const renderSent = () => {
    const leaves = ai.available && (mode !== 'idea' || !offlineBox.checked);
    const size = (name) =>
      describeRequest({ mode, text: textBox.value.trim(), notation: notationBox.value, imageBytes: imageData?.bytes ?? 0 }).find((f) => f.name === name);
    const lines = [t('sentNone')];
    if (leaves) {
      lines.length = 0;
      lines.push(t('sentMode', { mode: t(mode) }), t('sentText', { n: size('text')?.size ?? 0 }));
      if (mode === 'image') lines.push(t('sentImage', { kb: Math.ceil((imageData?.bytes ?? 0) / 1024) }));
      const key = notationBox.value;
      lines.push(t('sentNotation', { name: NOTATIONS[key]?.name[lang] ?? t('auto') }), t('sentLang', { lang }));
    }
    listItems(sentList, lines);
    return lines;
  };
  const refreshStatus = async () => {
    try {
      const answer = await call('/api/ai/status');
      const body = answer.ok ? await answer.json() : {};
      ai = { available: body.available === true, model: String(body.model ?? ''), maxImageMb: Number(body.maxImageMb) || 5 };
    } catch {
      ai = { available: false, model: '', maxImageMb: 5 };
    }
    return setNote();
  };

  const renderHistory = () => {
    const rows = history.list(currentUser(storage)).map((entry) => {
      const item = el('li');
      const reuse = button(`${t(entry.mode)}: ${entry.text.slice(0, 60)}`, 'button button--ghost auto__reuse');
      reuse.dataset.autoReuse = '';
      reuse.addEventListener('click', () => {
        setMode(entry.mode);
        textBox.value = entry.text;
        notationBox.value = NOTATIONS[entry.notation] ? entry.notation : 'auto';
      });
      item.append(reuse);
      return item;
    });
    historyList.replaceChildren(...(rows.length > 0 ? rows : [el('li', 'auto__empty', t('historyEmpty'))]));
  };

  const rulesOf = (kb) => store.rules(kb);
  const listItems = (list, items) => list.replaceChildren(...items.map((text) => el('li', '', text)));

  const show = (built, sourceLabel) => {
    result = built;
    output.hidden = false;
    preview.textContent = built.dsl;
    const found = built.problems;
    listItems(problems, found.length > 0 ? found.map((item) => t('problemLine', { line: item.line, message: item.message })) : [t('noProblems')]);
    const ranked = built.ranking?.find((item) => item.key === built.notation);
    chosen.hidden = built.source !== 'rules' || !ranked;
    why.hidden = chosen.hidden;
    if (!chosen.hidden) {
      chosen.textContent = t('chosen', { name: NOTATIONS[built.notation].name[lang], cf: Math.round(ranked.cf * 100) });
      const summary = el('summary', '', t('why'));
      const lines = el('ul', 'auto__list');
      listItems(lines, traceLines(built.trace, rulesOf('notation'), lang));
      why.replaceChildren(summary, lines);
    }
    const review = reviewDiagram(built.dsl, lang, rulesOf('review'));
    reviewList.replaceChildren(
      ...(review.recommendations.length > 0
        ? review.recommendations.map((item) => {
            const row = el('li', `auto__tip auto__tip--${item.priority}`);
            row.append(el('span', 'auto__severity', t(item.priority)), el('span', 'auto__tip-text', item.text));
            if (item.lines.length > 0) row.append(el('span', 'auto__tip-where', t('line', { lines: item.lines.join(', ') })));
            return row;
          })
        : [el('li', 'auto__none', t('reviewEmpty'))]),
    );
    buildButton.className = 'button';
    insertButton.className = 'button button--primary';
    insertButton.disabled = built.rejected > 0;
    previous = null;
    undoButton.hidden = true;
    insertButton.textContent = t(built.source === 'ai' && found.length > 0 && !built.rejected ? 'insertWith' : 'insert');
    if (built.rejected > 0) return say(t('rejected', { n: built.rejected }), 'error');
    return say(t('done', { source: sourceLabel }), 'success');
  };

  const fail = (key, params) => say(t(key, params), 'error');
  // The words of a refusal: the daily limit names the number and the time of the reset, a fast repeat the seconds to wait, a bad answer the problems.
  const errorKey = (status, data) => {
    if (status === 429 && data.error?.code === 'daily-limit' && data.limit > 0) return 'limitDay';
    if (status === 429 && data.error?.code === 'rate-limit' && data.retryAfter > 0) return 'limitRate';
    return STATUS_ERRORS[status] ?? (status >= 500 ? 'failed' : 'badRequest');
  };
  const refusal = ({ error, data }) => {
    const params = { n: data.limit, s: data.retryAfter, time: data.resetAt ? formatDateTime(Date.parse(data.resetAt), lang) : '' };
    const why = (data.problems ?? []).slice(0, 3).map((item) => item.message);
    const base = t(error, params);
    return say(error === 'invalid' && why.length > 0 ? `${base} ${t('invalidWhy', { list: why.join('; ') })}` : base, 'error');
  };

  // ----- calls to the server with the AI
  const askAi = async (body) => {
    controller = new view.AbortController();
    let answer;
    try {
      answer = await call('/api/ai/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, lang }),
        signal: controller.signal,
      });
    } catch (error) {
      return { error: error.name === 'AbortError' ? 'cancelled' : 'network', data: {} };
    }
    const data = await answer.json().catch(() => ({}));
    if (!answer.ok) return { error: errorKey(answer.status, data), data };
    return { data };
  };
  // The answer of the AI is checked here again: an answer with errors is shown but cannot be inserted.
  const fromAi = (data) => {
    const checked = checkAiCode(data.code, lang);
    const own = new Set(checked.list.map((item) => `${item.line}:${item.code}`));
    return {
      ok: true,
      source: 'ai',
      dsl: data.code,
      notation: checked.notation,
      problems: [
        ...checked.list.map((item) => ({ ...item, message: [item.message, item.fix].filter(Boolean).join(' ') })),
        ...(data.warnings ?? []).filter((item) => !own.has(`${item.line}:${item.code}`)),
      ],
      attempts: data.attempts,
      rejected: checked.errors.length,
    };
  };

  const setBusy = (busy) => {
    buildButton.disabled = busy;
    cancelButton.hidden = !busy;
    progress.hidden = !busy;
    panel.setAttribute('aria-busy', String(busy));
    if (busy) {
      status.dataset.kind = '';
      status.textContent = t('working');
    }
  };

  const offlineMessage = (built) => {
    if (built.reason === 'nothing-found') return t('nothing');
    if (built.reason === 'unknown-notation') return t('unknownNotation');
    if (built.reason === 'unsupported') return t('unsupported', { name: built.name });
    return t(built.reason);
  };

  const build = async () => {
    const text = textBox.value.trim();
    const wanted = notationBox.value;
    if (mode === 'image') {
      if (!ai.available) return fail('imageNoAi');
      if (imageData === null) return fail('imageEmpty');
    } else if (text === '') return fail('empty');
    if (mode !== 'image') history.add(currentUser(storage), { mode, text, notation: wanted });
    else history.add(currentUser(storage), { mode, text: text || fileName.textContent, notation: wanted });
    renderHistory();
    say('');
    setBusy(true);
    try {
      let built = null;
      if (mode === 'code') {
        const imported = await importUpload(text, { fileName: fileName.textContent, lang });
        if (imported.ok) built = imported;
        else if (!ai.available) return say(offlineMessage(imported), 'error');
      } else if (mode === 'idea' && (!ai.available || offlineBox.checked)) {
        if (wanted !== 'auto' && !BUILDABLE.includes(wanted)) return fail('offlineOnly');
        const ruled = buildFromDescription(text, { notation: wanted, rules: rulesOf('notation') });
        if (!ruled.ok) return say(offlineMessage(ruled), 'error');
        built = ruled;
      }
      if (built !== null) return show(built, t(built.source === 'rules' ? 'sourceRules' : 'sourceImport'));
      const found = findPersonalData(text);
      if (found.length > 0) return fail('personal', { kinds: found.map((kind) => t(`kind${kind[0].toUpperCase()}${kind.slice(1)}`)).join(', ') });
      const body = mode === 'image' ? { mode, text, image: imageData.data, mediaType: imageData.type, notation: wanted } : { mode, text, notation: wanted };
      const answer = await askAi(body);
      if (answer.error) return refusal(answer);
      return show(fromAi(answer.data), t('sourceAi', { n: answer.data.attempts }));
    } finally {
      controller = null;
      setBusy(false);
    }
  };

  cancelButton.addEventListener('click', () => controller?.abort());

  let previous = null;
  const insert = () => {
    if (result === null || result.rejected > 0) return false;
    previous = readCode(codeLines);
    undoButton.hidden = false;
    showCode(root, codeLines, result.dsl);
    page.dispatchEvent(new view.CustomEvent('dslkit:run', { bubbles: true }));
    say(t('inserted'), 'success');
    return true;
  };

  const undo = () => {
    if (previous === null) return false;
    showCode(root, codeLines, previous);
    page.dispatchEvent(new view.CustomEvent('dslkit:run', { bubbles: true }));
    previous = null;
    undoButton.hidden = true;
    say(t('undone'), 'success');
    return true;
  };

  // ----- files: a text file fills the box, a picture is kept as base64
  const toBase64 = async (file) => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = '';
    for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
    return view.btoa(binary);
  };
  const takeFile = async (file) => {
    fileName.textContent = file.name;
    try {
      if (file.size > MAX_FILE_BYTES) return fail('too-big');
      const kind = uploadKind(file);
      if (kind === 'bmp') return fail('bmp');
      if (kind === 'picture' || (kind === 'unknown' && mode === 'image')) {
        if (mode !== 'image') setMode('image');
        const type = pictureType(file);
        if (!IMAGE_TYPES.includes(type)) return fail('imageType');
        if (file.size > ai.maxImageMb * 1024 * 1024) return fail('imageBig', { mb: ai.maxImageMb });
        imageData = { type, data: await toBase64(file), bytes: file.size };
        renderSent();
        if (!ai.available) fail('imageNoAi');
        return true;
      }
      if (mode !== 'code') setMode('code');
      textBox.value = kind === 'zip' ? await vsdxToXml(new Uint8Array(await file.arrayBuffer())) : await file.text();
      return true;
    } catch {
      return fail('unreadable');
    }
  };

  // ----- wiring
  sourceButtons.forEach((node) => node.addEventListener('click', () => setMode(node.dataset.autoSource)));
  fileButton.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const [file] = fileInput.files;
    if (file) await takeFile(file);
    fileInput.value = '';
  });
  panel.addEventListener('dragover', (event) => {
    event.preventDefault();
  });
  panel.addEventListener('drop', async (event) => {
    event.preventDefault();
    const [file] = event.dataTransfer?.files ?? [];
    if (file) await takeFile(file);
  });
  textBox.addEventListener('input', () => {
    buildButton.className = 'button button--primary';
    insertButton.className = 'button';
    renderSent();
  });
  notationBox.addEventListener('change', renderSent);
  offlineBox.addEventListener('change', renderSent);
  buildButton.addEventListener('click', build);
  insertButton.addEventListener('click', insert);
  undoButton.addEventListener('click', undo);
  clearButton.addEventListener('click', () => {
    history.clear(currentUser(storage));
    renderHistory();
    say(t('historyCleared'), 'info');
  });
  const open = async () => {
    overlay.opened();
    panel.hidden = false;
    textBox.focus();
    renderHistory();
    return refreshStatus();
  };
  const close = () => {
    panel.hidden = true;
    overlay.closed();
    return false;
  };
  const overlay = bindOverlay({ root, panel, close });
  closeButton.addEventListener('click', close);
  root.querySelectorAll('[data-auto-open]').forEach((node) => node.addEventListener('click', open));
  setMode('idea');
  setNote();
  renderHistory();
  if (new view.URLSearchParams(view.location.search).get('auto') === '1') open();
  return { open, close, build, insert, undo, setMode, refreshStatus, takeFile, code: () => readCode(codeLines), result: () => result };
};
