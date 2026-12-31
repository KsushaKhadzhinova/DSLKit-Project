import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseDiagram } from '../../site/js/notations/index.js';
import { importDiagramFile } from '../../site/js/utils/diagram-file-import.js';

const plan = (text, options = {}) => importDiagramFile(text, { lang: 'en', format: 'csv', ...options });
const codes = (code) => parseDiagram(code).problems.map((item) => `${item.severity}:${item.code}`);

test('CSV plan: tasks, groups, milestones and dependencies by id or by name become a clean Gantt diagram', async () => {
  const result = await plan(
    'id,task,start,days,depends,done,group,milestone\n' +
      'a,Design,2026-03-02,5,,100,Prep,\n' +
      'b,Build,,10,a,40,Prep,\n' +
      'c,Test,,6,"a; Build",,,\n' +
      'r,Release,,,"b c",,,yes\n',
  );
  assert.equal(result.ok, true);
  assert.equal(result.notation, 'gantt');
  assert.match(result.code, /^diagram gantt\ngroup g_1 "Prep"\ntask a "Design" start=2026-03-02 days=5 done=100 group=g_1\n/);
  assert.match(result.code, /milestone r "Release"\n/);
  ['a -> b', 'a -> c', 'b -> c', 'b -> r', 'c -> r'].forEach((link) => assert.ok(result.code.includes(`depends ${link}`), link));
  assert.deepEqual(
    codes(result.code).filter((item) => item.startsWith('error')),
    [],
  );
  assert.equal(result.warnings.length, 1);
});

test('CSV plan: semicolon tables, Russian headers, a plain end date and repeated or missing ids', async () => {
  const result = await plan('Задача;Начало;Конец;Зависит\nОдин;2026-01-05;2026-01-09;\nОдин;;;Один\n;;;\nТри;3;7;Один\n', { fileName: 'plan.csv' });
  assert.match(result.code, /task Один "Один" start=2026-01-05 end=2026-01-09\ntask Один_2 "Один"\ntask Три "Три" start=3 end=7\n/);
  assert.ok(result.code.includes('depends Один -> Один_2'));
  assert.ok(result.code.includes('depends Один -> Три'));
});

test('CSV plan: a value that is not a number or a date, an unknown dependency and a broken quote are reported with their line', async () => {
  const result = await plan('name,days,start,after\nA,soon,,\nB,2,,ghost\n"C,2,,\n');
  assert.equal(result.ok, true);
  assert.ok(result.warnings.some((item) => item.includes('"soon"') && item.includes('"days"') && item.includes('line 2')));
  assert.ok(result.warnings.some((item) => item.includes('"ghost"') && item.includes('line 3')));
  assert.ok(result.warnings.some((item) => item.includes('quote')));
  assert.ok(!result.code.includes('days=soon'));
});

test('CSV plan: an id that is only punctuation gets a numbered id, a milestone drops days and end', async () => {
  const result = await plan('id,task,days,end,milestone\n--,Kick off,3,9,1\n');
  assert.equal(result.code, 'diagram gantt\nmilestone t1 "Kick off"');
  assert.ok(!/days=|end=/.test(result.code));
});

test('CSV plan: a table of links with a name column stays a graph, and a table of two plan columns without a task column too', async () => {
  const graph = await plan('source,target,name\nA,B,x\n');
  assert.equal(graph.notation, 'graph');
  const edges = await plan('start,end\nA,B\n');
  assert.equal(edges.notation, 'graph');
  const noTasks = await plan('task,days\n,\n');
  assert.equal(noTasks.code, 'diagram gantt');
});

test('CSV plan: a short row, dots around an id, and the columns start and end alone', async () => {
  const short = await plan('id,task,days,depends\n.a_,Short\nb,Long,2,Short\n');
  assert.equal(short.code, 'diagram gantt\ntask a "Short"\ntask b "Long" days=2\ndepends a -> b');
  const dated = await plan('task,start,end\nA,2026-01-01,2026-01-03\n');
  assert.equal(dated.notation, 'gantt');
  const lone = await plan('task,start\nA,1\n');
  assert.equal(lone.notation, 'graph');
});
