import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';

// The accessible name of a link: aria-label wins; otherwise the text, plus the CSS generated text
// of ::after, which a browser includes in the name. A data-tip is shown through ::after, so it counts too.
const accessibleName = (el) => {
  if (el.hasAttribute('aria-label')) return el.getAttribute('aria-label').trim();
  return `${el.textContent.trim()}${el.dataset.tip ? ` ${el.dataset.tip}` : ''}`.replace(/\s+/g, ' ').trim();
};

const pages = {
  ru: { editor: 'site/app/editor.html', word: 'Мои проекты', explorer: 'Проводник' },
  en: { editor: 'site/en/app/editor.html', word: 'My projects', explorer: 'Explorer' },
};

const load = (lang) => new JSDOM(readFileSync(pages[lang].editor, 'utf8'), { url: 'http://localhost/app/editor.html' }).window.document;

test('the My projects control in the toolbar has the name once, not doubled (T040.3)', () => {
  for (const lang of ['ru', 'en']) {
    const { word } = pages[lang];
    const link = load(lang).querySelector('.editor-toolbar__row > a.editor-toolbar__projects');
    assert.equal(accessibleName(link), word, `${lang}: the name is "${word}" with nothing added`);
  }
});

test('the three ways to the project list have one name and one icon, and the explorer keeps its heading (T040.4)', () => {
  for (const lang of ['ru', 'en']) {
    const { word, explorer } = pages[lang];
    const document = load(lang);
    const entries = [
      document.querySelector('.editor-toolbar__row > a.editor-toolbar__projects'),
      document.querySelector('.editor-menu a[href="dashboard.html"]'),
      document.querySelector('.editor-sidebar > a.editor-sidebar__projects'),
    ];
    const icons = entries.map((link) => link.querySelector('svg path')?.getAttribute('d'));
    for (const [index, link] of entries.entries()) {
      assert.equal(link.getAttribute('href'), 'dashboard.html');
      assert.equal(accessibleName(link), word, `${lang}: entry ${index + 1} is named "${word}"`);
      assert.ok(icons[index], `${lang}: entry ${index + 1} has the icon`);
      assert.equal(icons[index], icons[0], `${lang}: entry ${index + 1} has the same icon`);
    }
    assert.equal(document.querySelector('.editor-sidebar > h2:first-child').textContent.trim(), explorer);
  }
});
