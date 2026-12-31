import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NOTATIONS, TEMPLATES, TEMPLATES_RU, formatProblem, generate, parseDiagram, renderNotation } from '../../site/js/notations/index.js';

const codes = (source) =>
  parseDiagram(source)
    .problems.filter((item) => item.severity !== 'info')
    .map((item) => `${item.severity}:${item.code}`);
const BASE = 'diagram raci\nrole pm "Manager"\nrole dev\ntask t "Task"\naccountable pm -> t\nresponsible dev -> t';

test('RACI is registered, its templates are clean in both languages, it draws a matrix and exports to three formats', () => {
  assert.ok(NOTATIONS.raci.name.ru && NOTATIONS.raci.name.en && NOTATIONS.raci.short);
  [TEMPLATES.raci, TEMPLATES_RU.raci].forEach((source) => {
    assert.deepEqual(codes(source), []);
    const model = parseDiagram(source);
    assert.equal(model.notation, 'raci');
    const svg = renderNotation(model);
    assert.match(svg, /^<svg /);
    assert.match(svg, />R\/A</);
    ['graphviz', 'mermaid', 'plantuml'].forEach((format) => assert.ok(generate(model, format).length > 20, format));
  });
  assert.match(generate(parseDiagram(BASE), 'graphviz'), /label="A"/);
});

test('the matrix has a row for every task and a column for every role, an empty diagram draws too', () => {
  const svg = renderNotation(parseDiagram(`${BASE}\ninformed pm -> t\nconsulted dev -> t`));
  assert.equal([...svg.matchAll(/data-id="/g)].length, 3);
  assert.match(svg, />A\/I</);
  assert.match(svg, />R\/C</);
  assert.match(renderNotation(parseDiagram('diagram raci "Empty"')), /^<svg /);
  assert.match(
    renderNotation(
      parseDiagram(
        'diagram raci\nrole a "A very long name of a role in the team"\ntask t "A very long name of a task that has to wrap onto lines"\nresponsible a -> t',
      ),
    ),
    /^<svg /,
  );
});

test('a task has exactly one accountable role and at least one responsible role', () => {
  assert.deepEqual(codes(BASE), []);
  assert.ok(codes('diagram raci\nrole a\ntask t\nresponsible a -> t').includes('warning:raci-no-accountable'));
  assert.ok(codes('diagram raci\nrole a\nrole b\ntask t\naccountable a -> t\naccountable b -> t\nresponsible a -> t').includes('error:raci-many-accountable'));
  assert.ok(codes('diagram raci\nrole a\ntask t\naccountable a -> t').includes('warning:raci-no-responsible'));
  const many = parseDiagram('diagram raci\nrole a\nrole b\ntask t\naccountable a -> t\naccountable b -> t\nresponsible a -> t');
  assert.match(
    formatProblem(
      many.problems.find((item) => item.code === 'raci-many-accountable'),
      'en',
    ),
    /2 accountable/,
  );
});

test('links go from a role to a task; repeated links and idle roles are told', () => {
  assert.ok(codes(`${BASE}\nconsulted t -> pm`).includes('error:raci-direction'));
  assert.ok(codes(`${BASE}\nconsulted pm -> dev`).includes('error:raci-direction'));
  assert.ok(codes(`${BASE}\nresponsible dev -> t`).includes('warning:raci-duplicate'));
  assert.ok(codes(`${BASE}\nrole idle`).includes('warning:raci-idle-role'));
});
