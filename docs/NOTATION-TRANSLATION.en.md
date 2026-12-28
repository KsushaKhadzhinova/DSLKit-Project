# Translation between notations

The module `site/js/notations/translate.js` translates a diagram from one notation to another. The rules work without AI: the same text always gives the same result.

## Routes without AI

| From      | To        | What is lost                                                                      |
| --------- | --------- | --------------------------------------------------------------------------------- |
| BPMN      | flowchart | pools and lanes, message flows, event type, inclusive gateway, merge of branches  |
| flowchart | BPMN      | block shape (input, document and others become a task), comments, connectors      |
| ERD       | UML class | keys and constraints (pk, fk, unique, notnull), a junction table for many-to-many |
| UML class | ERD       | operations, visibility and modifiers, interfaces, inheritance and dependencies    |

A key `id` is added to a class without one, because ERD needs a primary key. This is also written as a loss.

## Losses and the check

The translation returns a list of losses (`losses`) with a text in Russian and English (`lossText`). The result is read at once by the parser of the target notation (the same check as for the code from AI), so the registry rules decide whether the diagram is correct: `valid` and the list `problems`.

## AI

For the pairs without rules there is `translateWithAi(source, target, lang, ask)`. The function `ask` is passed in from outside (a stub in the tests). AI gets only the diagram code and must return the diagram code of the target notation; any other answer is rejected. A full list of losses is not guaranteed for such a translation, and the result says so.
