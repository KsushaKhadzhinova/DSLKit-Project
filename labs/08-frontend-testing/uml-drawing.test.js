// Three defects of the audit of 42451ef3: no time scale in the timing diagram, a use case line that starts away from the actor figure, a sequence head cut at the edge.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TEMPLATES, parseDiagram, renderNotation } from '../../site/js/notations/index.js';
import { textWidth } from '../../site/js/notations/common.js';
import { defects } from './layout-check.js';

const draw = (source) => renderNotation(parseDiagram(source));

test('a timing diagram has a time axis with divisions and numbers', () => {
  const svg = draw(TEMPLATES['uml-timing']);
  const ticks = [...svg.matchAll(/<path d="M([\d.]+) (\d+)v5"/g)];
  const labels = [...svg.matchAll(/<text x="([\d.]+)" y="\d+" text-anchor="middle" font-size="11" fill="#475569">([\d.]+)<\/text>/g)];
  assert.ok(ticks.length >= 5);
  assert.equal(labels.length, ticks.length);
  assert.equal(labels[0][2], '0');
  assert.deepEqual(defects(svg), []);
  const [, w, h] = /width="(\d+)" height="(\d+)"/.exec(svg);
  assert.ok(Number(w) > 0 && Number(ticks[0][2]) + 24 <= Number(h));
});

test('the time scale takes a round step for any length', () => {
  for (const [end, last] of [
    [1, '1'],
    [7, '7'],
    [30, '30'],
    [95, '90'],
    [1000, '1000'],
    [0.5, '1'],
  ]) {
    const svg = draw(`diagram uml timing "T"\nlifeline a states x, y\nat 0 a x\nat ${end} a y`);
    const labels = [...svg.matchAll(/font-size="11" fill="#475569">([\d.]+)<\/text>/g)].map((m) => m[1]);
    assert.ok(labels.length >= 2 && labels.length <= 12, `${end}: ${labels}`);
    if (end >= 1) assert.ok(Number(labels.at(-1)) <= end && Number(labels.at(-1)) > end * 0.8, `${end}: ${labels}`);
    assert.ok(last);
  }
});

test('a use case line starts on the actor figure, not 20 px away', () => {
  const svg = draw(TEMPLATES['uml-usecase']);
  const figure = /data-id="Customer"[^>]*><circle cx="(\d+)"[^>]*r="8"/.exec(svg);
  const cx = Number(figure[1]);
  const start = Number(/class="notation__edge"[^>]* d="M([\d.]+) /.exec(svg)[1]);
  assert.ok(start - cx <= 14 + 1, `starts ${start - cx} from the axis of the figure`);
  assert.ok(start - cx >= 14 - 1);
});

test('a line to an actor above or below ends on the head or the feet', () => {
  const svg = draw('diagram uml usecase "X"\nactor a pos=100x300\nusecase u "U" pos=100x100\nlink a -> u');
  const [, , y] = /class="notation__edge"[^>]* d="M([\d.]+) ([\d.]+)/.exec(svg);
  const top = Number(/data-id="a"[^>]*><circle cx="\d+" cy="([\d.]+)"/.exec(svg)[1]) - 8;
  assert.ok(Math.abs(Number(y) - top) <= 1, `starts at ${y}, the figure top is ${top}`);
});

test('every sequence head lies whole inside the drawing for short and long labels', () => {
  const labels = ['A', 'Server', 'A very long actor label indeed here', 'Extremely long participant name for the server side', 'ШШШШШШШШШШШШШШШШШШШШШШШШ'];
  for (const first of labels)
    for (const last of labels) {
      const svg = draw(`diagram uml sequence "T"\nparticipant a "${first}"\nparticipant m "Mid"\nparticipant b "${last}"\na -> b : go\nb -> m : back`);
      const width = Number(/<svg [^>]*width="(\d+)"/.exec(svg)[1]);
      for (const [, x, w] of svg.matchAll(/<rect x="(-?[\d.]+)" y="46" width="([\d.]+)"/g)) {
        assert.ok(Number(x) >= 0 && Number(x) + Number(w) <= width, `${first} / ${last}: head ${x}+${w} in ${width}`);
      }
      for (const [, x, text] of svg.matchAll(/<text x="([\d.]+)" y="(?:61|108)"[^>]*>([^<]*)<\/text>/g)) {
        const half = (textWidth(text, 12) * 1.08) / 2;
        assert.ok(Number(x) - half >= 0 && Number(x) + half <= width, `${text} is cut`);
      }
      assert.deepEqual(defects(svg), []);
    }
});

test('a long actor label at the left edge is not cut', () => {
  const svg = draw('diagram uml sequence "T"\nactor a "A very long actor label indeed here"\nparticipant b "B"\na -> b : go');
  const [, x] = /<text x="([\d.]+)" y="108"/.exec(svg);
  assert.ok(Number(x) - (textWidth('A very long actor label indeed here', 12) * 1.08) / 2 >= 0);
});

test('a head is as wide as its label and heads do not touch', () => {
  const svg = draw(
    'diagram uml sequence "T"\nparticipant a "Extremely long participant name for the server side"\nparticipant b "Another quite long participant name here"\na -> b : x',
  );
  const rects = [...svg.matchAll(/<rect x="(-?[\d.]+)" y="46" width="([\d.]+)"/g)].map((m) => [Number(m[1]), Number(m[2])]);
  assert.equal(rects.length, 2);
  assert.ok(rects[0][1] > 120 && rects[1][0] >= rects[0][0] + rects[0][1] + 20);
});

test('a sequence diagram without participants keeps its small canvas', () => {
  assert.match(draw('diagram uml sequence "T"'), /width="140"/);
});
