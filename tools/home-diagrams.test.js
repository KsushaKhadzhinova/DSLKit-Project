import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { NOTATIONS, NOTATION_KEYS } from '../site/js/notations/index.js';
import { ROW_KEYS, draw, heroSource, homeDiagrams } from './home-diagrams.js';

test('the committed pictures of the home page are what the renderer of the editor draws now', () => {
  for (const [name, svg] of Object.entries(homeDiagrams())) {
    assert.equal(readFileSync(`site/images/home/${name}`, 'utf8').replaceAll('\r\n', '\n'), svg, `${name}: run node tools/home-diagrams-cli.js`);
  }
});

test('an example with an error is not drawn', () => {
  assert.throws(() => draw('diagram nothing'), /the example has problems/);
});

for (const [lang, page] of [
  ['ru', 'site/index.html'],
  ['en', 'site/en/index.html'],
]) {
  test(`${page} shows the code, the notation names and their number as the code has them`, () => {
    const { document } = new JSDOM(readFileSync(page, 'utf8')).window;
    assert.equal(document.querySelector('.demo__code').textContent.replaceAll('\r\n', '\n'), heroSource(lang).trimEnd());
    assert.deepEqual(
      [...document.querySelectorAll('.notations__names li')].map((item) => item.textContent),
      NOTATION_KEYS.map((key) => NOTATIONS[key].short),
    );
    assert.match(document.querySelector('#notations .section__lead').textContent, new RegExp(`\\b${NOTATION_KEYS.length}\\b`));
    assert.deepEqual(
      [...document.querySelectorAll('.notations__name')].map((item) => item.textContent),
      ROW_KEYS.map((key) => NOTATIONS[key].name[lang].split(' — ')[0]),
    );
  });
}
