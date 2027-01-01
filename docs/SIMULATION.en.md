# Simulation of tokens

The tab "Model" under the code has a section "Simulation: tokens" for BPMN and Petri nets (task SM1 of `docs/specs/T56-detailed-master-spec-2026-12-27.md`). It works when the code has no errors; for other notations the section says so.

## Controls

- **Step** fires one element.
- **Play / Pause** repeats steps on a timer; the **Speed** list sets 0.5×, 1×, 2× or 4× (one step per second at 1×). Play stops by itself when the process ends.
- **Reset** returns to the first state.
- **Trace** lists every fired element in order. The canvas marks the elements that hold tokens (a thick outline) and the element fired last (a dashed outline). The marks do not move, so `prefers-reduced-motion` needs no exception.

## Rules of the token game

- **BPMN.** One token starts on every flow that leaves a start event. A task or an intermediate event takes a token from any incoming flow and puts one on every outgoing flow. An exclusive gateway sends the token along one flow, the first in the code. An inclusive gateway sends it along all flows (a simplification: the join does not wait). A parallel gateway with several incoming flows waits for a token on each. An end event takes the token. Message flows, pools and lanes do not take part.
- **Petri net.** The first marking is the `tokens` of the places. The first enabled transition fires, with the weights of the arcs.
- **End.** The status is "finished" (no token left), "deadlock" (tokens wait but no step is possible; for a Petri net: no enabled transition) or "limit".

## Determinism and the step limit

With no choice given, the first element in the order of the code goes first, so the same code always gives the same trace. A run stops after 500 steps with the status "limit", so a loop in the process never hangs the page.

## For the next tasks

The model is `site/js/simulation/engine.js` (pure functions, no page): `startSimulation`, `stepSimulation`, `runSimulation`, `enabledNodes`, `canSimulate`. The state is never changed in place, and `choices` (`{ node, <gatewayId>: <target id> }`) lets a caller pick the branch, which the calculation, Monte Carlo and comparison tasks (SM2–SM6) build on. `site/js/simulation/player.js` holds step, play, pause, speed with an injected timer; `site/js/components/simulation-view.js` draws the section.

## Calculation: time, waiting, resources, cost (SM2)

The section "Calculation" of the tab "Model" computes one pass of the process over the same run as the token player (first choice, limit of 500 steps). Code: `site/js/simulation/metrics.js` (pure functions `calculate`, `calculateTrace`, `ignoredAttrs`), view: `site/js/components/simulation-metrics-view.js`.

### Attributes of the elements

| Attribute       | Meaning                                                                                       | Default |
| --------------- | --------------------------------------------------------------------------------------------- | ------- |
| `duration=N`    | time of one execution                                                                         | 0       |
| `cost=N`        | cost of one execution                                                                         | 0       |
| `resource=name` | the resource that does the work                                                               | none    |
| `capacity=N`    | how many executions of the resource may overlap (the largest value among its elements counts) | 1       |

Example: `task a "Check" duration=3 cost=10 resource=clerk`. In a Petri net the attributes go on transitions.

### Units and assumptions

- The numbers have no unit: the author picks the unit of time (minutes, hours) and of money, the calculation converts nothing. Integers and decimals are allowed (`2`, `1.5`); anything else counts as 0 and is listed in a note.
- **Cycle time** is the moment the last element finishes, the process starting at 0.
- **Waiting** is summed over executions: the start of an element minus the arrival of the earliest of its tokens. It includes waiting for other branches at a parallel join and waiting for a free unit of a resource.
- **Resource load** is busy time / (capacity × cycle time), shown as a percentage.
- **Cost of a pass** is the sum of `cost` over all executions (an element in a loop counts as often as it fired). Idle cost and a resource rate per time unit are not computed.
- One pass: a single token at the start, no queue of cases. An exclusive gateway takes the first choice in the code, as in the player; probabilities and distributions come with Monte Carlo (SM3).
- When the run stops at the limit or at a deadlock, the numbers count up to that point and the section says so.

## Comparison "what if" (SM5)

The section "Comparison „what if“" in the tab "Model" puts the SM2 figures of two versions of a model side by side: the current one and a changed copy of the code. The copy sits in the field under the heading and starts equal to the current code; the table is recalculated on every edit. Code: `site/js/simulation/compare.js` (pure functions `compareModels`, `compareResults`, `compareValue`), view: `site/js/components/simulation-compare-view.js`.

- Compared: cycle time, waiting (total), cost of a pass, the number of steps and the load of every resource. A resource that is missing from one version counts there with a load of 0.
- For every figure the values "Current" and "Changed" are shown, the difference in numbers and in percent of the current value. When the current value is 0, the percent is undefined and shown as "—". For load the difference is given in percentage points.
- Both versions take the first-choice rule, as the SM2 calculation does; the assumptions are the same. When the run of either version stops at the limit or at a deadlock, the section says so.
- A version that cannot be played (errors in the code, no start) is not calculated: the section shows a hint in place of the table. The current code stays untouched, and the copy lives only while the tab is open.
