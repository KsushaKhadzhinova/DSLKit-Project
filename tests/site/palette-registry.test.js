import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { readCode, showCode } from '../../site/js/components/code-lines.js';
import { initEditorPalette } from '../../site/js/components/editor-palette.js';
import { NOTATIONS, TEMPLATES, TEMPLATES_RU } from '../../site/js/notations/index.js';
import { addElement, gate, paletteFor } from '../../site/js/utils/palette.js';

// Notations whose registry entry lists no node keywords: their elements are the statements of their own parsers.
// A new parser keyword must be added here and to the palette, otherwise this test fails.
const PARSER_ELEMENTS = {
  idef0: ['box', 'box'],
  idef1: ['entity'],
  idef1x: ['entity'],
  idef4: ['class'],
  erd: ['entity'],
  graph: ['vertex'],
  'uml-class': ['class', 'abstract class', 'interface'],
  'uml-sequence': ['actor', 'participant'],
  'uml-timing': ['lifeline'],
};

const keywordsOf = (key, lang) => paletteFor(key, lang).map((item) => item.keyword);

test('the palette of a notation lists every element keyword of the registry, and nothing else', () => {
  Object.entries(NOTATIONS).forEach(([key, entry]) => {
    const expected = entry.nodes ? Object.keys(entry.nodes) : PARSER_ELEMENTS[key];
    assert.ok(expected, `${key} has neither registry nodes nor a parser list`);
    assert.deepEqual(keywordsOf(key, 'en'), expected, `${key} palette against the registry`);
    assert.deepEqual(keywordsOf(key, 'ru'), expected, `${key} palette in Russian`);
  });
  // The table above must not keep a notation that the registry now describes by itself.
  Object.keys(PARSER_ELEMENTS).forEach((key) => assert.equal(NOTATIONS[key].nodes, undefined, `${key} now has registry nodes`));
});

const pages = { ru: readFileSync('site/app/editor.html', 'utf8'), en: readFileSync('site/en/app/editor.html', 'utf8') };

test('an element added from the board gives the same text as the one added from the code', () => {
  ['ru', 'en'].forEach((lang) => {
    const { window } = new JSDOM(pages[lang], { url: 'http://localhost/', pretendToBeVisual: true });
    const { document } = window;
    const lines = document.querySelector('.code__lines');
    initEditorPalette({ root: document });
    Object.keys(NOTATIONS).forEach((key) => {
      const base = (lang === 'ru' ? TEMPLATES_RU : TEMPLATES)[key];
      paletteFor(key, lang).forEach((item, index) => {
        showCode(document, lines, base);
        document.querySelector('.app-page--editor').dispatchEvent(new window.Event('dslkit:run', { bubbles: true }));
        const expected = addElement(base, key, item, null);
        if (!gate(base, expected.code, lang).ok) return;
        document.querySelectorAll('.palette__item')[index].dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
        assert.equal(readCode(lines), expected.code, `${lang} ${key} ${item.keyword}`);
      });
    });
    window.close();
  });
});
