# Diagram limits and the rules behind them

The editor refuses a change that would add a new error to the diagram. The message names the rule and tells what to do instead. These limits are deliberate.

## One start per flow

Applies to BPMN, UML activity, UML state (initial state), GOST flowchart, UML overview and IDEF3 flows.

- The editor accepts exactly one start node per diagram. A second `start` (or `initial`) is refused with: "Extra start node ... in this notation a flow has exactly one start. Reuse the existing start node or delete it before adding another".
- The standards are wider than the tool. BPMN 2.0 and UML activity allow several start events or initial nodes in one process. DSLKit keeps one start so that every diagram can be checked for reachability and exported to Graphviz, Mermaid and PlantUML. To model several triggers, connect them to one start through a gateway or use a separate diagram.
- A UML state machine region has exactly one initial state, with exactly one outgoing transition (`state-initial-branch`).
- Several end nodes are allowed.

## One root per mind map

A mind map has exactly one `root`. A second root is refused with: "A mind map needs exactly one root ... Hang a new branch on the existing root". Add a `topic` and connect it to the root instead.

## Other rules checked

- BPMN: a start event has no incoming flow, an end event no outgoing flow, an exclusive gateway labels its branches, an intermediate event needs a flow in and a flow out (`bpmn-intermediate-flow`, warning). Pools, lanes, message flows and data objects are not part of the supported subset.
- UML use case: an association joins an actor and a use case, `include` and `extend` join use cases only, generalization joins elements of one kind. The system boundary is not drawn.
- UML class: unknown references, inheritance cycles, duplicate members and invalid multiplicities are reported.

- Mermaid import: a link without an arrow (`---`, `===`, `-.-`) gives an undirected graph (`mode undirected`) when all edges are such; mixed with arrows, the arrows stay and `---` is listed as skipped. A two-way arrow (`<-->`) gives two edges. A line with a node whose id cannot be read (for example an emoji) is listed as skipped. A PlantUML diagram of blocks (`rectangle`, `node` and so on) is not imported as a sequence diagram.

- Code size: a text longer than 200,000 characters (about 200 KB) is not parsed. Parsing runs in the main thread (about 1 s per 50 KB and about 8 s per 1 MB), so a bigger text does not redraw the canvas and the status line says the size and the limit. Split the diagram into parts.

## Checks

- `testing-course/full/palette-all-e2e.py` clicks every palette button of every notation (Russian and English starters), then selects, moves, deletes the new element and reloads the saved project.
- `labs/08-frontend-testing/template-layout.test.js` checks that blocks do not overlap and that no edge label lies over a block, for the English and Russian templates.
