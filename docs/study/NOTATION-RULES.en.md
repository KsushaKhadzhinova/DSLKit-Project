# DSLKit notation rules

[Русская версия](NOTATION-RULES.md)

The rules are written in our own words. Links lead to primary sources where they exist; some notations rely on overview material. The standards were not re-read in full: the list rests on knowledge of the notations and a source search, so check an item against the original before quoting it.

Notations and subtypes: 34.

## Origin of the rules and check modes

Every rule in the registry has a `source.origin` field:

- `standard`: a clause of the standard checked against the text (needs `clause` and `verified: true`);
- `method`: an accepted method, or a reference to a standard not yet checked against the text (marked "not checked" in the problems panel);
- `hygiene`: a DSLKit check, not part of the notation.

The "strict study" mode (the default) applies every rule at its own level. In the "by standard" mode only `standard` rules stay errors; the others are at most a warning. The switch for the mode in the settings is added separately.

## IDEF0 (`idef0`)

**Rules**

- A box is a function named with a verb phrase. Arrows by side: input left, control top, output right, mechanism bottom (ICOM).
- The A-0 context diagram holds one box; a decomposition diagram holds 3 to 6 boxes.
- Box numbers: A-0 for the context, A1…A6 for a decomposition, in order from A1 (FIPS PUB 183, 3.3.3, rules 1-5). A diagram without box A1 is an error.
- A box name or an arrow label is not made only of the words function, activity, process, input, output, control, mechanism (FIPS PUB 183, 3.3.3, rule 15).
- The rules with clauses 3.2.2.3 and 3.3.3 are checked against the text of FIPS PUB 183 and marked as standard.
- Every function has at least one control and at least one output.
- Boxes are numbered in sequence; child nodes extend the number of the parent.
- A control feedback is drawn "up and over", an input or mechanism feedback "down and under" (FIPS 183, 3.3.3, rule 12); the editor draws it so.
- Balance between levels (ICOM): the arrows of a decomposition A1-A6 that cross its border match the arrows of the parent A0; not yet checked against the standard text (rules idef0-balance-in, idef0-balance-out, idef0-balance-unused, idef0-icom-name).

**What the editor checks**

- A-0 and An numbers, duplicates, gaps, box count, control and output present, arrow ports, repeated arrows, feedback into the same box, empty or repeated function name.

Sources: [FIPS PUB 183 (IDEF0)](https://nvlpubs.nist.gov/nistpubs/Legacy/FIPS/fipspub183.pdf)

## IDEF1 (`idef1`)

**Rules**

- Describes the information of an enterprise: entity classes, attributes, key classes and relations.
- An entity class has attributes and at least one key that identifies an instance.

**What the editor checks**

- Missing key or attributes (warnings), repeated attribute, unknown references, unconnected entities, cardinalities.

Sources: [IDEF1 Information Modeling Manual, DTIC ADA181952](https://apps.dtic.mil/sti/pdfs/ADA181952.pdf)

## IDEF1X (`idef1x`)

**Rules**

- Every entity has a primary key. An identifying relationship migrates the parent key into the child primary key and makes the child dependent; a non-identifying one migrates it into non-key attributes.
- Categorization: a generic entity and mutually exclusive subtypes with the same key; complete or incomplete.
- A non-specific many-to-many relationship is replaced by an associative entity in a refined model.

**What the editor checks**

- Primary keys, foreign key migration, dependent entities, subtype equal to parent, many-to-many warning.

Sources: [FIPS PUB 184 (IDEF1X)](https://nvlpubs.nist.gov/nistpubs/Legacy/FIPS/fipspub184.pdf)

## IDEF3 (`idef3`)

**Rules**

- Describes units of behaviour (UOB) joined by precedence links.
- Junctions &, O, X either fan out or fan in, synchronous or asynchronous; a split is closed by a join of the same type.
- A referent is attached by a relational link and takes no part in precedence.

**What the editor checks**

- Junction shape and pairing, referent links, reachability and a start.

Sources: [IDEF3 Method Report, DTIC ADA329632](https://apps.dtic.mil/sti/pdfs/ADA329632.pdf)

## IDEF4 (`idef4`)

**Rules**

- Object-oriented design: classes, inheritance, relations and methods. The method has no UML interfaces or realization.

**What the editor checks**

- Class diagram checks plus a warning for interfaces and realization.

Sources: [IDEF4 Method Report v2.0](https://moodle.znu.edu.ua/pluginfile.php/754991/mod_resource/content/1/Idef4.pdf)

## IDEF5 (`idef5`)

**Rules**

- Ontology: kinds, individuals, processes and relations. Subkind and part-of form no cycles; an individual is an instance of a kind.

**What the editor checks**

- Allowed ends of isa, instanceof, partof, cycles, individual without a kind.

Sources: [IDEF family, overview](https://en.wikipedia.org/wiki/IDEF)

## DFD (Yourdon / Gane–Sarson) (`dfd`)

**Rules**

- External entities, processes, data stores, data flows. At least one end of every flow is a process.
- A process cannot only produce data (miracle) or only consume it (black hole).
- Decomposition keeps the inputs and outputs of the process (balancing). Flows are labelled.

**What the editor checks**

- All of these except balancing across levels (one level per file); process and store numbers as advice.

Sources: [IBM, data flow diagram](https://www.ibm.com/think/topics/data-flow-diagram)

## ERD (`erd`)

**Rules**

- Entities, attributes, relationships with cardinality 1:1, 1:N, N:M; an entity has a key.

**What the editor checks**

- Primary key, repeated attributes, foreign keys (existence and type match with the key), cardinality, repeated relationship, unconnected entities. A weak entity (`entity X weak`) must be related to a strong owner entity.

Sources: [P. Chen, The Entity-Relationship Model, 1976](https://www.comp.nus.edu.sg/~lingtw/papers/tods76.chen.pdf)

## BPMN 2.0 (`bpmn`)

**Rules**

- A start event has no incoming sequence flow, an end event no outgoing one.
- Exclusive and inclusive gateways choose by conditions; a parallel gateway activates every branch and has no conditions.
- An intermediate event in the flow has an incoming and an outgoing flow.

**What the editor checks**

- Start and end, reachability, dead ends, gateway shape, implicit task splits, equal conditions, condition on a parallel gateway. Message flows, data objects, boundary events and sub-processes are not supported yet.
- Pools and lanes: a lane belongs to a pool; a flow does not end at a container; a sequence flow does not cross the boundary of a pool (pools talk by message flows). An empty pool (a black box) and an element outside the pools are study warnings and are off in the "by standard" mode. - Message flows (`message a -> b`): join different pools; not inside one pool, at a gateway, at a lane, out of a start event or into an end event; a pool may be an end (a black box). An unnamed flow gives a hint. The clauses are not confirmed against the OMG text (`verified: false`, origin `method`), so in the "by standard" mode their errors are warnings.
- A start and an end event are always required: this is a DSLKit rule, stricter than the standard (BPMN 2.0.2, 5.1.27 makes them optional; the clause comes from a secondary source and is not confirmed against the OMG text). In the "by standard" mode (rule data, the switch in the settings comes later) their absence stays a warning, and the message is marked as a DSLKit rule.
- Several start events are allowed by the standard and raise no remark. The editor has no sub-processes or event handlers, so no start or end is required inside them.

Sources: [OMG BPMN 2.0.2](https://www.omg.org/spec/BPMN/)

## Petri (`petri`)

**Rules**

- A bipartite directed graph of places and transitions; positive arc weights, non-negative marking. A transition is enabled when every input place holds at least the arc weight.

**What the editor checks**

- Bipartiteness, weights, tokens, isolated nodes. A dead marking is a property of the net, not an error.

Sources: [T. Murata, Petri Nets, Proc. IEEE 77(4), 1989](https://doi.org/10.1109/5.24143)

## ГОСТ 19.701-90 (`gost`)

**Rules**

- A terminator marks start and end; a decision has one entry and several labelled exits.
- A connector breaks a line: both parts carry the same mark. A loop limit has two parts with one name.
- A comment is attached with a dashed line.

**What the editor checks**

- Start and end, decision branches, connector pairs, comments, reachability, equal number of loop starts and ends (names are not compared).

Sources: [ГОСТ 19.701-90 (ISO 5807)](https://meganorm.ru/Data1/7/7707/index.htm)

## DMN, decision requirements diagram (`dmn`)

**Rules**

- An information requirement goes from a decision or input data to a decision; a knowledge requirement goes from a business knowledge model to a decision or another model.
- An authority requirement goes from input data, a decision or a source to a decision, a business knowledge model or a source.
- Nothing leads into input data; the diagram has no cycles.

**What the editor checks**

- The ends of every requirement, incoming links of input data, cycles, the presence of a decision, decisions without information requirements, unconnected elements.

Source: OMG, Decision Model and Notation (DMN) 1.x. Status: experimental, the rules are not checked against the text of the standard.

## Graph (`graph`)

**Rules**

- Graph theory: directed and undirected, weighted. No notation standard; Dijkstra needs non-negative weights.

**What the editor checks**

- Arrows match the mode, numeric weights, a negative weight blocks path search; graph properties are reported.

## DAG (`dag`)

**Rules**

- A directed graph without cycles; it has a topological order.

**What the editor checks**

- Cycles, durations, redundant dependencies, order, critical path.

## UML: Class (`uml-class`)

**Rules**

- Generalization is acyclic and links classifiers of one sort; realization points at an interface.
- The lower multiplicity bound is not above the upper one. The composite end has an upper bound of 1.
- Multiplicity per UML 2.5.1, 7.5.3: `1`, `0..1`, `*`, `1..*`, `N`, `N..M`, `N..*` and named bounds (`n`, `1..n`, `0..n`). A list of ranges (`0..1, 3..5`, `0,1`) is accepted as a DSLKit extension; the order of bounds is checked for numbers only.

**What the editor checks**

- All of the above, repeated members, interface attributes.

Sources: [OMG UML 2.5.1](https://www.omg.org/spec/UML/2.5.1/)

## UML: Object (`uml-object`)

**Rules**

- Instances are labelled "name : Class", links are instances of associations.

**What the editor checks**

- Label form, isolated objects.

Sources: [OMG UML 2.5.1](https://www.omg.org/spec/UML/2.5.1/)

## UML: Component (`uml-component`)

**Rules**

- A component provides and requires interfaces; delegation connects a port with internal parts.

**What the editor checks**

- Allowed link ends.

Sources: [OMG UML 2.5.1](https://www.omg.org/spec/UML/2.5.1/)

## UML: Composite structure (`uml-composite`)

**Rules**

- Parts belong to a classifier; a port belongs to a classifier or part; connectors join parts and ports.

**What the editor checks**

- Port owner, references, connectors to a classifier.

Sources: [OMG UML 2.5.1](https://www.omg.org/spec/UML/2.5.1/)

## UML: Deployment (`uml-deployment`)

**Rules**

- Artifacts are deployed on nodes; communication paths join nodes.

**What the editor checks**

- Ends of deploy and communicate.

Sources: [OMG UML 2.5.1](https://www.omg.org/spec/UML/2.5.1/)

## UML: Package (`uml-package`)

**Rules**

- An element has one owning package; nesting is acyclic; import, access and merge link packages.

**What the editor checks**

- All of the above.

Sources: [OMG UML 2.5.1](https://www.omg.org/spec/UML/2.5.1/)

## UML: Profile (`uml-profile`)

**Rules**

- A stereotype extends a metaclass or generalizes another stereotype; generalization is acyclic.

**What the editor checks**

- Link ends, cycles, unused stereotype.

Sources: [OMG UML 2.5.1](https://www.omg.org/spec/UML/2.5.1/)

## UML: Use case (`uml-usecase`)

**Rules**

- An actor is associated with a use case; include and extend link use cases; a use case never includes itself, directly or indirectly; generalization is acyclic.

**What the editor checks**

- All of the above.

Sources: [OMG UML 2.5.1](https://www.omg.org/spec/UML/2.5.1/)

## UML: Activity (`uml-activity`)

**Rules**

- A decision takes one branch by guards; fork and join express concurrency. UML allows several initial nodes, the editor deliberately requires one.

**What the editor checks**

- Start and end, reachability, control node shape, labels and equal guards; a fork has one input and no guards on its flows, a join has one output, the start has one flow (warnings); a decision with a guard on every branch and no [else] (hint). Items are not checked against the spec text (verified: false).

Sources: [OMG UML 2.5.1](https://www.omg.org/spec/UML/2.5.1/)

## UML: State machine (`uml-state`)

**Rules**

- The initial pseudostate has one transition without trigger or guard (an effect is allowed); a final state has none; a choice has an incoming and guarded outgoing transitions.

**What the editor checks**

- All of the above, non-deterministic events, a repeated state name (warning) and a choice without an [else] transition (hint). Composite states are not supported.

Sources: [OMG UML 2.5.1](https://www.omg.org/spec/UML/2.5.1/)

## UML: Sequence (`uml-sequence`)

**Rules**

- Messages go between lifelines in time order; a reply answers an earlier call.
- A call (`->`, solid arrow), an asynchronous message (`->>`), a reply (`-->`, dashed); a message to itself is drawn as a loop.
- A synchronous call with a reply shows an activation bar on the receiver's lifeline; a bar can also be set by hand: `activate X`, `deactivate X`.
- Combined fragments: `alt` (branches with `else`), `opt`, `loop`, `par` (branches with `and`), closed by an `end` line; `alt`, `opt` and `loop` carry a guard: `alt "payment accepted"`.
- Creating a participant: `create X`, then a message to `X` (dashed with «create», the head sits at the level of the message). Destroying: `destroy X` (a cross on the lifeline).

**What the editor checks**

- Participants, replies without a call, silent participants.
- Fragments: an unclosed or stray `end`, `else`/`and` in the wrong fragment, an `alt` with one branch, an empty operand, a fragment without a guard.
- Life cycle: messages before `create` and after `destroy`, `create` without a creation message, a second `create`, `deactivate` without `activate`, an unfinished activation.
- These rules are marked "method" for now: the clauses are named but not yet checked against the text of UML 2.5.1.

Sources: [OMG UML 2.5.1](https://www.omg.org/spec/UML/2.5.1/)

## UML: Communication (`uml-communication`)

**Rules**

- Sequence numbers (1, 1.1, 2a) order the messages; a number denotes one message.

**What the editor checks**

- Presence and repetition of numbers.

Sources: [OMG UML 2.5.1](https://www.omg.org/spec/UML/2.5.1/)

## UML: Timing (`uml-timing`)

**Rules**

- A lifeline changes between its declared states along the time axis.

**What the editor checks**

- Declared states, time order, number of states.

Sources: [OMG UML 2.5.1](https://www.omg.org/spec/UML/2.5.1/)

## UML: Interaction overview (`uml-overview`)

**Rules**

- An activity diagram whose nodes are interactions or references to them.

**What the editor checks**

- The same flow checks as activity.

Sources: [OMG UML 2.5.1](https://www.omg.org/spec/UML/2.5.1/)

## Mind map (`mindmap`)

**Rules**

- No formal standard: one central topic, branches form a tree.

**What the editor checks**

- One root, one parent, reachability, cycles.

## Org chart (`orgchart`)

**Rules**

- No formal standard: an acyclic reporting hierarchy.

**What the editor checks**

- Cycles, several bosses or tops (warnings).

## C4 (`c4`)

**Rules**

- Relationships are one-directional and labelled by intent; between containers the technology is advised.

**What the editor checks**

- Relationship labels, a database as initiator, isolated elements. Technology is not checked.
- C4 levels (experimental, rules `verified: false`): a system mixed with containers, components or code; step numbers of a dynamic diagram (present, not repeated); a `runs` link goes from a deployment node to what runs on it.

Sources: [C4 model, notation](https://c4model.com/diagrams/notation)

## Network (`network`)

**Rules**

- No single standard; clients usually connect through network equipment.

**What the editor checks**

- Client-to-client links, isolated nodes.

## Decision tree (`decision`)

**Rules**

- Decision and chance nodes, outcome leaves. Branch probabilities of a chance node add up to 1.

**What the editor checks**

- A tree without cycles with one parent, branch labels, probability sum when every branch is a number (0.4 or 40%).

Sources: [PetroWiki, decision tree analysis](https://petrowiki.spe.org/Decision_tree_analysis)

## eEPC (`epc`)

**Rules**

- The chain starts and ends with events; events and functions alternate, also through connectors.
- Events and functions have one incoming and one outgoing flow; a connector either splits or joins.
- No OR or XOR split may follow an event: an event cannot decide.

**What the editor checks**

- All of the above. Organisational units and documents of the extended notation are not supported.

Sources: [Nüttgens, Rump: EPC syntax and semantics](https://www.bwl.uni-hamburg.de/harcis/01-zentrum/01-team/chair/markus-nuettgens/publikationen/emisa-journal.pdf)

## Gantt (`gantt`)

**Rules**

- No formal standard: tasks on a time axis, milestones with no duration, finish-to-start dependencies without cycles.

**What the editor checks**

- Values and dates, end before start, groups, cycles, start before the predecessor ends.

## PERT (`pert`)

**Rules**

- Source: the PERT/Cost guide of the US Department of Defense and NASA (1962), clause not confirmed against the original. Work is a network of activities and events without loops; each activity has the expected time te = (o + 4m + p) / 6 with o ≤ m ≤ p; the longest chain is the critical path.

**What the editor checks**

- Numbers and order of the estimates, loops, several starts or ends, isolated work; the critical path is given as a hint.

## RACI (`raci`)

**Rules**

- No formal standard (a project-management convention, not confirmed against an original): a task has exactly one accountable role (A) and at least one responsible role (R); C consults, I is informed; a role leads to a task.

**What the editor checks**

- Several A in a task, links in the wrong direction (errors); a task without A or R, repeated links, roles without tasks (warnings).

## WBS (`wbs`)

**Rules**

- Source: MIL-STD-881, Work Breakdown Structures for Defense Materiel Items (US Department of Defense), clause not confirmed against the original. A tree with one root: the project, deliverables, work packages as leaves; the parts of a block cover the whole of it (the 100% rule); codes continue the code of the parent.

**What the editor checks**

- One root, one parent per block, loops, blocks outside the tree, effort as a number (errors); parts of a work package, a cut into one part, a deliverable without packages, the sum of effort, the numbering of codes (warnings).

## ArchiMate 3.2 (`archimate`, experimental)

**Rules**

- Source: the ArchiMate 3.2 specification (The Open Group), clauses not confirmed against the text of the standard. Three core layers: business, application, technology; composition, aggregation and specialization stay inside a layer, serving goes from a lower layer to an upper one, access ends at a passive element, triggering and flow join behaviour elements.

**What the editor checks**

- Layers of relationships, direction of serving, target of access, ends of triggering and flow, isolated elements.
