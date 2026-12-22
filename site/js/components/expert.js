// @ts-nocheck -- type-check debt: remove this line when the file passes npm run typecheck
import { BASES, expertStore } from '../expert/bases.js';
import { answerQuestion, conclusions, createFacts, infer, nextQuestion } from '../expert/engine.js';
import { factsFromDescription, reviewDiagram, traceLines } from '../expert/review.js';
import { NOTATIONS, templateFor } from '../notations/index.js';
import { createAccountStore } from '../storage/accounts.js';
import { can } from '../auth/permissions.js';
import { notify } from './toast.js';
import { pageLanguage } from '../utils/lang.js';

const TEXTS = {
  ru: {
    notationRun: 'Определить по описанию',
    reviewRun: 'Проверить диаграмму',
    notationLabel: 'Опишите задачу своими словами (необязательно) и ответьте на вопросы эксперта',
    reviewLabel: 'Код диаграммы DSLKit',
    restart: 'Начать заново',
    yes: 'Да',
    no: 'Нет',
    answers: 'Ваши ответы',
    results: 'Результат',
    noneNotation: 'Пока нет результата. Ответьте на вопросы выше или опишите задачу и нажмите «Определить по описанию».',
    noneReview: 'Пока нет результата. Вставьте код диаграммы и нажмите «Проверить диаграмму».',
    notationLead:
      'Нотация – это набор правил, по которым рисуют диаграмму, например блок-схема или BPMN. Эксперт спросит, что вы описываете, и подскажет подходящую.',
    reviewLead: 'Вставьте код диаграммы DSLKit. Эксперт найдёт слабые места и объяснит, что и почему стоит исправить.',
    certainty: 'уверенность {cf} %',
    best: 'Лучший вариант',
    why: 'Почему такой вывод',
    where: 'Где в коде: {lines}',
    goto: 'Показать в коде: {lines}',
    rulesLead: 'Эксперт опирается на эти правила. Читать их может каждый, менять – только разработчик.',
    rulesShow: 'Как эксперт принимает решения',
    reviewClean: 'Замечаний нет.',
    criterion: 'Критерий: {text}',
    ruleLink: 'Правило {id}',
    parserErrors: 'Ошибки разбора кода ({n}) смотрите в панели «Проблемы» редактора. Здесь только советы по качеству диаграммы.',
    reviewEmpty: 'Вставьте код диаграммы: поле пустое.',
    notationEmpty: 'Поле описания пустое. Опишите задачу своими словами или ответьте на вопросы ниже. Можно нажать «Вставить пример».',
    badHeader:
      'Первая строка кода неверная: диаграмма должна начинаться с заголовка вида diagram вид "Название", например diagram idef0 "Заказ". Строки ниже поэтому не прочитаны. Нажмите «Вставить пример», чтобы увидеть верный заголовок.',
    sampleNotation: 'Нужно нарисовать бизнес-процесс заказа: шаги, решения, начало и конец.',
    rules: 'Правила',
    when: 'если',
    and: ' и ',
    then: 'то',
    edit: 'Править',
    save: 'Сохранить',
    reset: 'Сбросить к исходному',
    resetAll: 'Сбросить все правила',
    cancel: 'Отмена',
    edited: 'изменено разработчиком',
    saved: 'Правило сохранено.',
    resetDone: 'Возвращено исходное правило.',
    resetAllDone: 'Все правила возвращены к исходным.',
    forbidden: 'Менять правила может только разработчик.',
    invalid: 'Правило неверное: {problems}.',
    json: 'Это не JSON.',
    failed: 'Не удалось сохранить.',
    roleOn: 'Роль «разработчик» включена.',
    adminOn: 'Роль «администратор» включена: правила она не меняет.',
    roleOff: 'Вы вышли из роли.',
    roleWrong: 'Код неверный.',
    roleSignIn: 'Сначала войдите в аккаунт.',
    honest: 'Это экспертная система на правилах «если — то» с коэффициентами уверенности, а не нейросеть.',
    high: 'Важно',
    medium: 'Средне',
    low: 'Мелочь',
  },
  en: {
    notationRun: 'Detect from the description',
    reviewRun: 'Check the diagram',
    notationLabel: 'Describe the task in your own words (optional) and answer the questions of the expert',
    reviewLabel: 'DSLKit diagram code',
    restart: 'Start again',
    yes: 'Yes',
    no: 'No',
    answers: 'Your answers',
    results: 'Result',
    noneNotation: 'No result yet. Answer the questions above, or describe the task and press "Detect from the description".',
    noneReview: 'No result yet. Paste the code of a diagram and press "Check the diagram".',
    notationLead:
      'A notation is a set of rules for drawing a diagram, for example a flowchart or BPMN. The expert asks what you describe and suggests a fitting one.',
    reviewLead: 'Paste the code of a DSLKit diagram. The expert finds weak spots and explains what to fix and why.',
    certainty: 'certainty {cf} %',
    best: 'Best fit',
    why: 'Why this conclusion',
    where: 'Where in the code: {lines}',
    goto: 'Show in the code: {lines}',
    rulesLead: 'The expert relies on these rules. Anyone can read them, only a developer can change them.',
    rulesShow: 'How the expert decides',
    reviewClean: 'No remarks.',
    criterion: 'Criterion: {text}',
    ruleLink: 'Rule {id}',
    parserErrors: 'Code errors ({n}) are listed in the "Problems" panel of the editor. Here are only quality tips for the diagram.',
    reviewEmpty: 'Paste the code of a diagram: the field is empty.',
    notationEmpty: 'The description is empty. Describe the task in your own words or answer the questions below. You can press "Insert an example".',
    badHeader:
      'The first line of the code is wrong: a diagram must start with a header like diagram kind "Title", for example diagram idef0 "Order". The lines below were not read for that reason. Press "Insert an example" to see a correct header.',
    sampleNotation: 'We need to draw a business process of an order: steps, decisions, a start and an end.',
    rules: 'Rules',
    when: 'if',
    and: ' and ',
    then: 'then',
    edit: 'Edit',
    save: 'Save',
    reset: 'Reset to the original',
    resetAll: 'Reset all rules',
    cancel: 'Cancel',
    edited: 'changed by a developer',
    saved: 'The rule is saved.',
    resetDone: 'The original rule is back.',
    resetAllDone: 'All rules are back to the originals.',
    forbidden: 'Only a developer can change the rules.',
    invalid: 'The rule is wrong: {problems}.',
    json: 'This is not JSON.',
    failed: 'It could not be saved.',
    roleOn: 'The role "developer" is on.',
    adminOn: 'The role "admin" is on: it does not change the rules.',
    roleOff: 'You left the role.',
    roleWrong: 'The code is wrong.',
    roleSignIn: 'Sign in first.',
    honest: 'This is an expert system of "if — then" rules with certainty factors, not a neural network.',
    high: 'Important',
    medium: 'Medium',
    low: 'Minor',
  },
};
const KBS = ['notation', 'review'];

// The page of the expert system: a dialog that asks about the missing facts (which notation), the review of a code, the trace of the reasoning,
// the list of rules and, for the role "developer" only, their editing.
export const initExpert = ({ root = document, storage, developerHash, adminHash } = {}) => {
  const work = root.querySelector('.expert__work');
  if (!work) return null;
  const view = root.defaultView;
  const lang = pageLanguage(root);
  const t = (key, params = {}) => TEXTS[lang][key].replace(/\{(\w+)\}/g, (_, name) => params[name]);
  const store = expertStore(storage);
  const accounts = createAccountStore({ storage, ...(developerHash ? { developerHash } : {}), ...(adminHash ? { adminHash } : {}) });
  const q = (selector) => root.querySelector(selector);
  const el = (tag, className, text) => {
    const node = root.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const kbButtons = [...root.querySelectorAll('[data-expert-kb]')];
  const title = q('.expert__title');
  const label = q('.expert__label');
  const lead = q('[data-expert-lead]');
  const rulesLead = q('[data-expert-rules-lead]');
  const rulesSummary = q('[data-expert-rules-summary]');
  const answersBox = q('[data-expert-answers-box]');
  const errorBox = q('[data-expert-error]');
  const textBox = q('.expert__text');
  const runButton = q('[data-expert-run]');
  const restartButton = q('[data-expert-restart]');
  const questionBox = q('[data-expert-question]');
  const answersList = q('[data-expert-answers]');
  const resultsList = q('[data-expert-results]');
  const ruleList = q('[data-expert-rules]');
  const editor = q('.expert__editor');
  const ruleText = q('.expert__rule-text');
  const resetAllButton = q('[data-expert-reset-all]');
  const status = q('.docs__status');
  rulesLead.textContent = t('rulesLead');
  rulesSummary.textContent = t('rulesShow');

  let kb = KBS.includes(new view.URLSearchParams(view.location.search).get('kb')) ? new view.URLSearchParams(view.location.search).get('kb') : 'notation';
  let facts = createFacts({});
  let answers = [];
  let editing = null;
  let reviewed = false;

  const say = (text, kind) => {
    status.textContent = text;
    if (text !== '') notify(root, text, kind);
    return text;
  };
  const developer = () => can(accounts.current(), 'docs.developer');
  const rules = () => store.rules(kb);
  const base = () => BASES[kb];
  const percent = (cf) => Math.round(cf * 100);

  // ----- the dialog of "which notation"
  const renderQuestion = (question) => {
    questionBox.replaceChildren();
    if (question === null) return null;
    const group = el('div', 'expert__choices');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', question.ask[lang]);
    const heading = el('p', 'expert__ask', question.ask[lang]);
    const choices = question.options
      ? question.options.map((option) => ({ label: option[lang], value: option.id }))
      : [
          { label: t('yes'), value: true },
          { label: t('no'), value: false },
        ];
    group.append(
      ...choices.map((choice) => {
        const node = el('button', 'button button--ghost', choice.label);
        node.type = 'button';
        node.addEventListener('click', () => {
          answers.push(`${question.ask[lang]} — ${choice.label}`);
          facts = answerQuestion(question, facts, choice.value);
          update();
        });
        return node;
      }),
    );
    questionBox.append(heading, group);
    group.querySelector('button').focus();
    return question;
  };

  // Moves the cursor of the description box to a line (counted from 1) so that the person sees what the tip is about.
  const selectLine = (number) => {
    const rows = textBox.value.split('\n');
    const from = rows.slice(0, number - 1).reduce((sum, row) => sum + row.length + 1, 0);
    textBox.focus();
    textBox.setSelectionRange(from, from + rows[number - 1].length);
  };

  // Opens the list of rules and moves the focus to the rule that gave a tip.
  const openRule = (id) => {
    const row = root.getElementById(`rule-${id}`);
    const box = row?.closest('details');
    if (box) box.open = true;
    row?.focus();
    return row;
  };

  const renderResults = (items) => {
    const none = t(kb === 'review' ? 'noneReview' : 'noneNotation');
    resultsList.replaceChildren(
      ...(items.length > 0 ? items : [{ title: none, empty: true }]).map(
        ({ title: text, cf = null, why = [], lines = [], priority, best, empty, criterion, rule }) => {
          const row = el('li', `expert__result${empty ? ' expert__result--empty' : ''}${priority ? ` expert__result--${priority}` : ''}`);
          if (priority) row.append(el('span', 'expert__badge', t(priority)));
          else if (best) row.append(el('span', 'expert__badge expert__badge--best', t('best')));
          row.append(el('strong', 'expert__result-title', text));
          if (cf !== null) row.append(el('span', 'expert__meta', t('certainty', { cf: percent(cf) })));
          if (lines.length > 0) {
            const joined = lines.join(', ');
            const go = el('button', 'button button--ghost expert__where', t('where', { lines: joined }));
            go.type = 'button';
            go.setAttribute('aria-label', t('goto', { lines: joined }));
            go.addEventListener('click', () => selectLine(lines[0]));
            row.append(go);
          }
          if (criterion) row.append(el('span', 'expert__criterion', t('criterion', { text: criterion })));
          if (rule) {
            const link = el('a', 'expert__rule-link', t('ruleLink', { id: rule }));
            link.href = `#rule-${rule}`;
            link.addEventListener('click', () => openRule(rule));
            row.append(link);
          }
          if (why.length > 0) {
            const details = el('details', 'expert__why');
            details.append(el('summary', '', t('why')), ...why.map((line) => el('p', 'expert__trace', line)));
            row.append(details);
          }
          return row;
        },
      ),
    );
  };

  const updateNotation = () => {
    const { facts: all, trace } = infer(rules(), facts);
    const ranking = conclusions(all, 'notation:');
    renderQuestion(nextQuestion(base(), facts, trace));
    answersList.replaceChildren(...answers.map((text) => el('li', '', text)));
    answersBox.hidden = answers.length === 0;
    renderResults(
      ranking.map((item, at) => {
        const key = item.fact.slice('notation:'.length);
        const why = traceLines(
          trace.filter((step) => step.fact === item.fact),
          rules(),
          lang,
        );
        return { title: NOTATIONS[key].name[lang], cf: item.cf, why, best: at === 0 };
      }),
    );
  };

  const clearError = () => {
    errorBox.hidden = true;
    errorBox.textContent = '';
    textBox.removeAttribute('aria-invalid');
  };

  const runReview = () => {
    const code = textBox.value;
    clearError();
    if (code.trim() === '') {
      renderResults([]);
      errorBox.textContent = t('reviewEmpty');
      errorBox.hidden = false;
      textBox.setAttribute('aria-invalid', 'true');
      return say(t('reviewEmpty'), 'error');
    }
    const review = reviewDiagram(code, lang, rules());
    if (review.badHeader) {
      renderResults([]);
      errorBox.textContent = t('badHeader');
      errorBox.hidden = false;
      textBox.setAttribute('aria-invalid', 'true');
      reviewed = true;
      return say(t('badHeader'), 'error');
    }
    renderResults(
      review.recommendations.length > 0
        ? review.recommendations.map((item) => ({
            title: item.text,
            priority: item.priority,
            lines: item.lines,
            cf: item.cf,
            why: [item.reason],
            criterion: item.criterion,
            rule: item.id,
          }))
        : [{ title: t('reviewClean'), cf: null, why: [] }],
    );
    if (review.parserErrors > 0) resultsList.prepend(el('li', 'expert__result expert__result--empty', t('parserErrors', { n: review.parserErrors })));
    reviewed = true;
    return say('');
  };

  function update() {
    if (kb === 'notation') updateNotation();
    else if (reviewed) runReview();
  }

  // ----- the list of rules
  const premiseText = (premise) => `${premise.fact}${premise.op ? ` ${premise.op} ${premise.value}` : ''}`;
  const renderRules = () => {
    ruleList.replaceChildren(
      ...rules().map((rule) => {
        const row = el('li', 'expert__rule');
        row.id = `rule-${rule.id}`;
        row.tabIndex = -1;
        const text = `${rule.id}: ${t('when')} ${rule.if.map(premiseText).join(t('and'))} ${t('then')} ${rule.then.fact} (${rule.then.cf})`;
        row.append(el('span', 'expert__rule-reason', rule.reason[lang]), el('code', 'expert__rule-text-line', text));
        if (store.edited(kb, rule.id)) row.append(el('em', 'expert__edited', ` ${t('edited')}`));
        const edit = el('button', 'button button--ghost', t('edit'));
        edit.type = 'button';
        edit.dataset.expertEdit = rule.id;
        edit.hidden = !developer();
        row.append(edit);
        return row;
      }),
    );
    resetAllButton.hidden = !developer();
  };
  ruleList.addEventListener('click', (event) => {
    const button = event.target.closest('[data-expert-edit]');
    if (!button) return;
    if (!developer()) return say(t('forbidden'), 'error');
    editing = button.dataset.expertEdit;
    ruleText.value = JSON.stringify(
      rules().find((rule) => rule.id === editing),
      null,
      2,
    );
    editor.hidden = false;
    return ruleText.focus();
  });
  const finish = (result, ok) => {
    if (!result.ok) {
      const key = result.error === 'invalid' ? 'invalid' : result.error === 'forbidden' ? 'forbidden' : 'failed';
      return say(t(key, { problems: (result.problems ?? []).join(', ') }), 'error');
    }
    editor.hidden = true;
    renderRules();
    update();
    return say(ok, 'success');
  };
  q('[data-expert-save]').addEventListener('click', () => {
    let rule;
    try {
      rule = JSON.parse(ruleText.value);
    } catch {
      return say(t('json'), 'error');
    }
    return finish(store.set(accounts.current(), kb, editing, rule), t('saved'));
  });
  q('[data-expert-reset]').addEventListener('click', () => finish(store.reset(accounts.current(), kb, editing), t('resetDone')));
  q('[data-expert-cancel]').addEventListener('click', () => {
    editor.hidden = true;
  });
  resetAllButton.addEventListener('click', () => finish(store.resetAll(accounts.current()), t('resetAllDone')));

  // ----- the developer role, as on the documentation page
  const roleForm = q('[data-expert-role]');
  const roleOff = q('[data-expert-role-off]');
  const syncRole = () => {
    const on = developer();
    roleOff.hidden = !on;
    roleForm.querySelector('[data-expert-role-on]').hidden = on;
    roleForm.querySelector('.docs__role-input').hidden = on;
    roleForm.querySelector('.docs__role-label').hidden = on;
    if (!on) editor.hidden = true;
    renderRules();
  };
  roleForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const field = roleForm.querySelector('.docs__role-input');
    const result = await accounts.becomeDeveloper(field.value);
    field.value = '';
    syncRole();
    return say(
      result.ok ? t(result.user.role === 'admin' ? 'adminOn' : 'roleOn') : t(result.error === 'signed-out' ? 'roleSignIn' : 'roleWrong'),
      result.ok ? 'success' : 'error',
    );
  });
  roleOff.addEventListener('click', () => {
    accounts.leaveDeveloper();
    syncRole();
    say(t('roleOff'), 'info');
  });

  // ----- the choice of the base
  // The text typed for one base is kept while the other base is open, so switching back does not lose it.
  const typed = {};
  const showKb = (name) => {
    typed[kb] = textBox.value;
    kb = name;
    reviewed = false;
    facts = createFacts({});
    answers = [];
    editor.hidden = true;
    kbButtons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.expertKb === name)));
    title.textContent = base().title[lang];
    label.textContent = t(`${name}Label`);
    lead.textContent = t(`${name}Lead`);
    clearError();
    runButton.textContent = t(`${name}Run`);
    restartButton.hidden = name !== 'notation';
    textBox.value = typed[name] ?? '';
    questionBox.replaceChildren();
    answersList.replaceChildren();
    answersBox.hidden = true;
    renderResults([]);
    renderRules();
    update();
    return name;
  };
  kbButtons.forEach((button) => button.addEventListener('click', () => showKb(button.dataset.expertKb)));
  textBox.addEventListener('input', clearError);
  runButton.addEventListener('click', () => {
    if (kb === 'review') return runReview();
    if (textBox.value.trim() === '') {
      errorBox.textContent = t('notationEmpty');
      errorBox.hidden = false;
      textBox.setAttribute('aria-invalid', 'true');
      say(t('notationEmpty'), 'error');
    }
    facts = createFacts(factsFromDescription(textBox.value));
    answers = [];
    return update();
  });
  q('[data-expert-example]').addEventListener('click', () => {
    textBox.value = kb === 'review' ? templateFor('idef0', lang) : t('sampleNotation');
    clearError();
    textBox.focus();
  });
  restartButton.addEventListener('click', () => {
    facts = createFacts({});
    answers = [];
    update();
  });
  view.addEventListener('storage', () => {
    syncRole();
    update();
  });

  showKb(kb);
  syncRole();
  return { showKb, kb: () => kb };
};
