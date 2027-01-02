# Lessons

The page `site/app/lessons.html` (en: `site/en/app/lessons.html`) shows a list of lessons; a lesson has steps. A step has a short text, a task, a hint and a field with the diagram code.

## How a step is checked

The code is read by `parseDiagram(source, 'study')`, the strict study mode: the rules of the notation registry. A step is done when there is no error and no warning and the diagram does the task of the step (`test` in the lesson data). The messages come from the rule registry, in the language of the page.

## Progress

A guest keeps the progress in the browser only, key `dslkit.lessons`: `{ "idef0": ["context", "decompose"] }`. A signed-in person keeps it on the server too (table `lesson_progress`, `GET` and `PUT /api/lessons/progress`). When the page opens, the local and the server progress are merged both ways: a step done in either place stays done and lands in both. Steps are only added, never removed. A finished lesson shows a "✓ Done" badge. There are no grades and no teacher mode. Ceiling per account: at most `lessonProgressRowsPerUser` (2000) steps and `lessonProgressBytesPerUser` (60000) characters in total of lesson and step ids, values in `server/limits.json`. Over the ceiling `PUT` answers `413` with the code `lesson_progress_quota` and saves nothing.

## The IDEF0 lesson

1. Context A-0: one box with the four ICOM arrows.
2. Decomposition A1…A6: numbering from A1, 3 to 6 boxes.
3. ICOM arrows: an output of one box enters an input or a control of another.
4. Errors: the first box is not A1, names like "Process" or "Function" (FIPS PUB 183, 3.3.3).

## The ERD lesson

1. Entities and attributes: an entity Order with attributes.
2. Keys: a pk in every entity, an fk to Customer.
3. Relationships and cardinality: 1:N between Customer and Order.
4. Normalization: an N:M link is replaced by an entity OrderItem with two fks.
5. Errors: no pk, a repeated attribute, an fk to an unknown entity, a cardinality outside the list.

## The UML class diagram lesson

1. Class members: an operation with brackets, a private attribute (UML 2.5.1, 9.5.4, 9.6.4).
2. Interface and abstract class: an interface has operations only, realization is `..|>`.
3. Relations and multiplicities: an association with multiplicities, a composition (7.5.3, 11.5.3).
4. Errors: an abstract operation in a plain class, an attribute on an interface, a realization of a class.

A step is checked by the `uml-class` rule registry: members, stereotypes, visibility, relations and multiplicities.

## The BPMN lesson

1. Start and end: a start event, an end event.
2. Gateways: branches of an exclusive gateway have conditions, those of a parallel one do not.
3. Pools and lanes: a pool Shop with two lanes, an element carries lane= or pool=.
4. Message flows: between different pools, never through a gateway, never into a start or out of an end.
5. Errors: a sequence flow between pools, a message flow inside one pool.

## A new lesson

Add a file `site/js/lessons/<notation>.js` with the data (steps: `title`, `text`, `task`, `hint`, `start`, `test`, texts in ru and en) and list it in `LESSONS` in `site/js/lessons/engine.js`. Write the step test in `tests/site/lessons.test.js`.

Accessibility: the list and the steps work with the Tab key, the current step has `aria-current="step"`, the result is read through `role="status"`.

## The DFD lesson

File `site/js/lessons/dfd.js`, Yourdon / Gane-Sarson notation.

1. Context diagram: one process 0, two external entities, flows into the system and out of it.
2. Decomposition: processes 1, 2, 3; a flow has a process at one end at least; a flow has a label.
3. Data stores D1, D2: a process writes and reads.
4. Errors: a flow between stores, an unlabelled flow, a "miracle" and a "black hole".
