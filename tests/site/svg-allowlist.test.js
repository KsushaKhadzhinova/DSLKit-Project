import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { sanitizeSvg } from '../../site/js/utils/dataParser.js';

const parser = new new JSDOM('').window.DOMParser();
const wrap = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">${inner}</svg>`;
const clean = (inner) => sanitizeSvg(wrap(inner), parser);

test('elements outside the allowlist are removed, drawing elements stay', () => {
  const svg = clean(
    '<g id="a"><rect width="4" height="4"/><text x="1">t</text></g><marquee>m</marquee><video src="https://x.test/v"/><a href="https://x.test/"><path d="M0 0"/></a>',
  );
  assert.equal(svg.querySelector('marquee, video'), null);
  assert.ok(svg.querySelector('g rect') && svg.querySelector('text') && svg.querySelector('a path'));
});

test('attributes outside the allowlist are removed, listed ones stay', () => {
  const rect = clean('<rect width="4" fill="red" onclick="x()" formaction="y" ping="https://x.test" data-id="1" aria-label="r"/>').querySelector('rect');
  assert.deepEqual([...rect.attributes].map((a) => a.name).sort(), ['aria-label', 'data-id', 'fill', 'width']);
});

test('url() references that leave the drawing are stripped from fill, stroke, filter, mask, clip-path and markers', () => {
  const remote = ['url(https://evil.test/a.svg#p)', "url('//evil.test/a')", 'url( data:image/svg+xml,x )', 'URL(http://evil.test/x)'];
  for (const attribute of ['fill', 'stroke', 'filter', 'mask', 'clip-path', 'marker-end']) {
    for (const value of remote) {
      const rect = clean(`<rect ${attribute}="${value}"/>`).querySelector('rect');
      assert.equal(rect.hasAttribute(attribute), false, `${attribute}=${value}`);
    }
    assert.equal(clean(`<rect ${attribute}="url(#local)"/>`).querySelector('rect').getAttribute(attribute), 'url(#local)');
  }
  assert.equal(clean('<rect fill="#fff" stroke="none"/>').querySelector('rect').getAttribute('fill'), '#fff');
});

test('href may leave the drawing only on a link, never on another element', () => {
  const svg = clean(
    '<a href="https://x.test/p"><rect/></a><a xlink:href="javascript:alert(1)"><rect/></a><path href="https://evil.test/a" id="p"/><path href="#p" id="q"/>',
  );
  const links = svg.querySelectorAll('a');
  assert.equal(links[0].getAttribute('href'), 'https://x.test/p');
  assert.equal(links[1].hasAttribute('xlink:href'), false);
  assert.equal(svg.querySelector('#p').hasAttribute('href'), false);
  assert.equal(svg.querySelector('#q').getAttribute('href'), '#p');
});

test('style attributes with url(), imports or escapes are dropped', () => {
  for (const style of ['fill:url(https://evil.test/x)', "@import 'x'", `fill:${String.fromCharCode(92)}75rl(x)`, 'width:expression(1)']) {
    assert.equal(clean(`<rect style="${style}"/>`).querySelector('rect').hasAttribute('style'), false, style);
  }
  assert.equal(clean('<rect style="fill:red"/>').querySelector('rect').getAttribute('style'), 'fill:red');
});
