import { describeRule } from '../notations/rules.js';
import { formatProblem, ui } from '../notations/messages.js';

const ICONS = {
  error:
    '<svg class="icon problems__icon problems__icon--error" aria-hidden="true" focusable="false" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10" cy="10" r="7"/><path d="M7 7l6 6M13 7l-6 6"/></svg>',
  warning:
    '<svg class="icon problems__icon problems__icon--warning" aria-hidden="true" focusable="false" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M10 3l8 14H2z"/><path d="M10 8v4M10 14v.5"/></svg>',
  info: '<svg class="icon problems__icon" aria-hidden="true" focusable="false" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10" cy="10" r="7"/><path d="M10 9v5M10 6v.5"/></svg>',
};

const count = (problems, severity) => problems.filter((item) => item.severity === severity).length;

// Writes the problems of the last run into the panel, the status bar, the banner and the code lines.
export const showProblems = ({ root, page, problems, lang, file }) => {
  const errors = count(problems, 'error');
  const warnings = count(problems, 'warning');
  const list = page.querySelector('.problems__list');
  list?.replaceChildren(
    ...problems.map((item, index) => {
      const li = root.createElement('li');
      li.className = 'problems__item';
      li.id = `problem-${index + 1}`;
      if (item.soft) {
        li.classList.add('problems__item--soft');
        li.hidden = true;
      }
      li.innerHTML = `${ICONS[item.severity]}<span class="problems__severity visually-hidden"></span><span class="problems__message"></span><a class="problems__location"></a>`;
      li.querySelector('.problems__severity').textContent = ui(item.severity, {}, lang);
      li.querySelector('.problems__message').textContent = formatProblem(item, lang);
      const rule = describeRule(item.code, lang);
      if (rule) {
        const more = root.createElement('small');
        more.className = 'problems__rule';
        more.dataset.rule = rule.id;
        more.textContent = `${rule.rule} · ${rule.origin} · ${rule.source} · ${rule.fix}`;
        li.querySelector('.problems__message').append(more);
      }
      const link = li.querySelector('.problems__location');
      link.href = `#line-${item.line}`;
      link.textContent = `${file}:${item.line}`;
      return li;
    }),
  );
  page.dataset.clean = String(problems.length === 0);
  const status = page.querySelector('.problems__status');
  if (status) status.textContent = problems.length === 0 ? ui('clean', {}, lang) : ui('status', { n: errors + warnings, e: errors, w: warnings }, lang);
  const counter = page.querySelector('.problems__count');
  if (counter) counter.textContent = String(errors + warnings);
  const tab = page.querySelector('.problems__tab');
  // The tooltip is the same text as the name, so the two never show different numbers.
  const tabText = ui('tab', { n: errors + warnings }, lang);
  tab?.setAttribute('aria-label', tabText);
  if (tab) tab.dataset.tip = tabText;
  const banner = page.querySelector('.editor-banner');
  if (banner) {
    banner.hidden = errors === 0;
    banner.querySelector('.editor-banner__text').textContent = ui('banner', { n: errors }, lang);
  }
  const bar = page.querySelector('.editor-status__problems');
  if (bar) bar.textContent = `⊗ ${errors} ⚠ ${warnings}`;
  const reason = page.querySelector('.editor-toolbar__reason');
  // The tooltip tells to fix the errors only while there are errors.
  page.querySelectorAll('.button--run').forEach((button) => {
    button.setAttribute('aria-disabled', String(errors > 0));
    if (errors > 0 && reason) button.title = reason.textContent;
    else button.removeAttribute('title');
  });
  if (reason) reason.hidden = errors === 0;
  page.querySelectorAll('.code__line').forEach((line, index) => {
    const here = problems.findIndex((item) => item.line === index + 1 && item.severity === 'error');
    line.id = `line-${index + 1}`;
    line.classList.toggle('code__line--error', here >= 0);
    if (here >= 0) {
      line.setAttribute('aria-describedby', `problem-${here + 1}`);
      // The text of the error from the rule registry sits on the line itself: it is drawn after the code and read out on the line.
      line.dataset.message = `${ui('error', {}, lang)}: ${formatProblem(problems[here], lang)}`;
    } else {
      line.removeAttribute('aria-describedby');
      delete line.dataset.message;
    }
  });
};
