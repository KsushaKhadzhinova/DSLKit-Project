import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SUPPORTED_NOTATIONS, exportText } from '../../site/js/export/text-formats.js';
import { TEMPLATES_RU, parseDiagram } from '../../site/js/notations/index.js';
import { importDiagram } from '../../site/js/utils/import-diagram.js';

const shape = (model) => ({
  notation: model.notation,
  title: model.title,
  nodes: (model.nodes ?? []).map((node) => [node.id, node.kind, node.label]),
  edges: (model.edges ?? []).map((edge) => [edge.from, edge.to, edge.kind, edge.label]),
});

for (const format of ['mermaid', 'plantuml']) {
  for (const [key, source] of Object.entries(TEMPLATES_RU)) {
    const model = parseDiagram(source);
    if (!SUPPORTED_NOTATIONS.includes(model.notation)) continue;
    test(`${format}: Russian template ${key} comes back from its own file with notation, title and kinds`, () => {
      const out = exportText(source, format);
      assert.equal(out.ok, true);
      const back = importDiagram(out.text);
      assert.equal(back.ok, true, out.text);
      assert.deepEqual(shape(parseDiagram(back.dsl)), shape(model));
    });
  }
}

test('class and ER Mermaid text keeps Cyrillic names, attributes and relation labels', () => {
  const words = (key, list) => {
    const out = exportText(TEMPLATES_RU[key], 'mermaid');
    assert.equal(out.ok, true, key);
    const text = out.text.split('%% dslkit-source')[0];
    list.forEach((word) => assert.ok(text.includes(word), `${key}: ${word}`));
    assert.ok(!/[\u0000-\u0008]/.test(text));
  };
  words('uml-class', ['Человек', 'Покупатель', 'Заказ', 'оформляет', 'получитьИмя', 'имя']);
  words('erd', ['Клиент', 'Заказ', 'почта', 'код_клиента', 'оформляет']);
});
