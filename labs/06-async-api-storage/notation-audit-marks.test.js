import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TEMPLATES, renderNotation, parseDiagram } from '../../site/js/notations/index.js';
import { addElement, gate, paletteFor } from '../../site/js/utils/palette.js';

const svgOf = (key) => renderNotation(parseDiagram(TEMPLATES[key]));

test('BPMN inclusive gateway is a diamond with a circle inside (BPMN 2.0.2, 10.6.3)', () => {
  const code = 'diagram bpmn "G"\ninclusive g1 "Check"\n';
  const svg = renderNotation(parseDiagram(code));
  assert.match(svg.svg ?? svg, /<polygon[^>]*\/><circle[^>]*r="10"/);
});

test('UML object names of the instances are underlined (UML 2.5.1, 9.8.4)', () => {
  const svg = svgOf('uml-object');
  const out = svg.svg ?? svg;
  assert.match(out, /text-decoration="underline"[^>]*>alice : Customer</);
});

for (const lang of ['ru', 'en']) {
  test(`a new UML object gets a "name : Classifier" label that the notation accepts (${lang})`, () => {
    const item = paletteFor('uml-object', lang)[0];
    const added = addElement(TEMPLATES['uml-object'], 'uml-object', item);
    assert.match(added.code, /object obj1 "obj1 : /);
    assert.equal(gate(TEMPLATES['uml-object'], added.code, lang).ok, true);
    const warnings = parseDiagram(added.code).problems.filter((p) => p.code === 'uml-object-label' || p.code === 'strict-id-case');
    assert.deepEqual(warnings, []);
  });
}
