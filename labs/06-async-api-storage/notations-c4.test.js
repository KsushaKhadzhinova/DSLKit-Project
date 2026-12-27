import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { formatProblem, generate, parseDiagram, renderNotation } from '../../site/js/notations/index.js';

const DIR = fileURLToPath(new URL('./golden/', import.meta.url));
const UPDATE = process.env.UPDATE_GOLDEN === '1';
const codes = (source) =>
  parseDiagram(source)
    .problems.filter((item) => item.severity !== 'info')
    .map((item) => `${item.severity}:${item.code}`);

const LEVELS = {
  containers: `diagram c4 "Containers"
person user "Author"
boundary dslkit "DSLKit"
container web "Editor" in=dslkit
container api "Server" in=dslkit
database db "Storage" in=dslkit
uses user -> web "draws"
uses web -> api "saves"
uses api -> db "writes"`,
  components: `diagram c4 "Components"
container web "Editor"
boundary srv "Server" 
component auth "Auth" in=srv
component store "Store" in=srv
uses web -> auth "signs in"
uses auth -> store "reads"`,
  code: `diagram c4 "Code"
component store "Store"
code repo "Repository"
code mapper "Mapper"
uses store -> repo "calls"
uses repo -> mapper "maps rows"`,
  dynamic: `diagram c4 "Dynamic"
person user "Author"
container web "Editor"
container api "Server"
step user -> web "opens" n=1
step web -> api "loads" n=2
step api -> web "returns" n=3`,
  deployment: `diagram c4 "Deployment"
deploy host "Render"
container api "Server"
database db "Neon"
deploy pg "Neon cloud"
runs host -> api
runs pg -> db
uses api -> db "writes"`,
};

test('every C4 level is clean, draws and exports to three formats', () => {
  Object.entries(LEVELS).forEach(([name, source]) => {
    assert.deepEqual(codes(source), [], name);
    const model = parseDiagram(source);
    ['graphviz', 'mermaid', 'plantuml'].forEach((format) => assert.ok(generate(model, format).length > 20, `${name} ${format}`));
    const svg = `${renderNotation(model)}\n`;
    const file = `${DIR}c4-${name}.golden.svg`;
    if (UPDATE) writeFileSync(file, svg);
    assert.ok(existsSync(file), `${file} is missing: run UPDATE_GOLDEN=1`);
    assert.equal(svg, readFileSync(file, 'utf8'), name);
  });
});

test('a dynamic diagram numbers its steps and draws the number before the text', () => {
  assert.match(renderNotation(parseDiagram(LEVELS.dynamic)), /2\. loads/);
  const base = 'diagram c4\ncontainer a\ncontainer b\n';
  assert.ok(codes(`${base}step a -> b "x"`).includes('warning:c4-step-number'));
  assert.ok(codes(`${base}step a -> b "x" n=zero`).includes('warning:c4-step-number'));
  assert.ok(codes(`${base}step a -> b "x" n=1\nstep b -> a "y" n=1`).includes('warning:c4-step-duplicate'));
  assert.deepEqual(codes(`${base}step a -> b "x" n=1\nstep b -> a "y" n=2`), []);
  assert.match(
    formatProblem(
      parseDiagram(`${base}step a -> b "x" n=1\nstep b -> a "y" n=1`).problems.find((item) => item.code === 'c4-step-duplicate'),
      'en',
    ),
    /Step number 1/,
  );
});

test('a deployment node runs something that can run, and a runs link needs no label', () => {
  assert.ok(codes('diagram c4\ndeploy h').includes('warning:c4-deploy-empty'));
  assert.ok(codes('diagram c4\ndeploy h\nperson p\nruns h -> p').includes('warning:c4-runs-target'));
  assert.ok(codes('diagram c4\ndeploy h\ndeploy g\nruns h -> g').includes('warning:c4-runs-target'));
  assert.ok(codes('diagram c4\ncontainer c\ncontainer d\nruns c -> d').includes('warning:c4-runs-target'));
  assert.deepEqual(codes('diagram c4\ndeploy h\ncontainer c\nruns h -> c'), []);
  assert.ok(!codes('diagram c4\ndeploy h\ndatabase d\nruns h -> d').includes('warning:c4-database-source'));
});

test('components and code level next to a system mix the C4 levels', () => {
  assert.ok(codes('diagram c4\nsystem s\ncomponent c\nuses s -> c "a"').includes('warning:c4-level-mix'));
  assert.ok(codes('diagram c4\nsystem s\ncode c\nuses s -> c "a"').includes('warning:c4-level-mix'));
  assert.ok(!codes('diagram c4\ncomponent a\ncode c\nuses a -> c "a"').includes('warning:c4-level-mix'));
});
