import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NOTATIONS, NOTATION_KEYS, generate, parseDiagram, renderNotation, templateFor } from '../../site/js/notations/index.js';
import { ROUND_TRIP, SUPPORTED_NOTATIONS, TEXT_FORMATS, exportText } from '../../site/js/export/text-formats.js';
import { importDiagram } from '../../site/js/utils/import-diagram.js';
import { importDiagramFile } from '../../site/js/utils/diagram-file-import.js';
import { drawioFile, htmlFile } from '../../site/js/utils/exporters.js';

// The structural reader is tested on the text without the line that carries the code.
const bare = (text) => text.replace(/^.*dslkit-source: .*\n/m, '');

// The critical path of every notation: a valid example, its drawing, every export of the site, and the way back.
const errorsOf = (model) => model.problems.filter((item) => item.severity === 'error');
// The initial and final pseudo-states may get another identifier on the way back; every real element keeps its label.
const entities = (model) =>
  (model.nodes ?? model.participants ?? model.vertices ?? []).filter((item) => !['initial', 'final'].includes(item.kind)).map((item) => item.label ?? item.id);
const links = (model) => (model.edges ?? model.messages ?? []).map((item) => `${item.from}>${item.to}`).length;

test('the site offers every notation of the registry', () => {
  assert.equal(NOTATION_KEYS.length, Object.keys(NOTATIONS).length);
});

for (const key of NOTATION_KEYS) {
  for (const lang of ['ru', 'en']) {
    test(`${key} (${lang}): example, drawing and every generator`, () => {
      const source = templateFor(key, lang);
      assert.ok(typeof source === 'string' && source.trim() !== '');
      const model = parseDiagram(source);
      assert.equal(model.notation, key);
      assert.deepEqual(errorsOf(model), []);
      const svg = renderNotation(model);
      assert.match(svg, /^<svg[\s>]/);
      assert.match(svg.trim(), /<\/svg>$/);
      assert.ok(!/<script|javascript:|\son\w+\s*=/i.test(svg), 'the drawing carries no script');
      for (const [format, generator] of Object.entries(NOTATIONS[key].generators)) {
        const text = generator(model);
        assert.ok(typeof text === 'string' && text.trim() !== '', `${format} is not empty`);
      }
      assert.ok(generate(model, 'plantuml').length > 0);
    });
  }

  test(`${key}: the code, the draw.io file and the page file`, async () => {
    const source = templateFor(key, 'en');
    const model = parseDiagram(source);
    // DSLKit code: written as it is and read back identical.
    const back = importDiagram(source);
    assert.equal(back.ok, true);
    assert.equal(back.dsl, source.trim());
    assert.deepEqual(parseDiagram(back.dsl).problems, model.problems);
    assert.deepEqual(entities(parseDiagram(back.dsl)), entities(model));
    // draw.io and the page hold the drawing as a picture: the way back is answered with a clear "no structure", never with an invented graph.
    const svg = renderNotation(model);
    const drawio = await importDiagramFile(drawioFile({ title: key, svgText: svg, width: 400, height: 300 }), { fileName: `${key}.drawio` });
    assert.deepEqual(drawio, { ok: false, reason: 'no-structure', warnings: [] });
    const html = htmlFile({ title: `${key} </title><script>alert(1)</script>`, svgText: svg, source, lang: 'en' });
    assert.ok(!/<script/i.test(html));
  });

  test(`${key}: text exports are made where they are faithful and refused where they are not`, () => {
    const source = templateFor(key, 'en');
    for (const format of Object.keys(TEXT_FORMATS)) {
      const made = exportText(source, format);
      if (!SUPPORTED_NOTATIONS.includes(key)) {
        assert.deepEqual([made.ok, made.reason], [false, 'notation']);
        continue;
      }
      assert.equal(made.ok, true, `${key} to ${format}`);
      assert.ok(made.text.trim().length > 0);
      const model = parseDiagram(source);
      const again = importDiagram(bare(made.text));
      if (ROUND_TRIP[format].includes(key)) {
        assert.equal(again.ok, true, `${key} comes back from ${format}`);
        assert.deepEqual(errorsOf(parseDiagram(again.dsl)), []);
        assert.equal(links(parseDiagram(again.dsl)), links(model), 'no link is lost');
        if (key === 'uml-sequence' || key === 'uml-state') assert.deepEqual(entities(parseDiagram(again.dsl)).sort(), entities(model).sort());
      } else {
        // Export only: the importer either refuses the text or lists what it skipped, it never claims a lossless way back.
        assert.ok(again.ok === false || again.skipped.length > 0, `${key} from ${format} is refused or reports its losses`);
      }
    }
  });
}

test('an entity-relationship diagram in PlantUML is not read back as a sequence diagram', () => {
  const made = exportText(templateFor('erd', 'en'), 'plantuml');
  assert.deepEqual(importDiagram(bare(made.text)), { ok: false, reason: 'unsupported', name: 'erd' });
  // A plain "entity" participant of a sequence diagram still works.
  assert.equal(importDiagram('@startuml\nentity A\nA -> A : x\n@enduml').ok, true);
});
