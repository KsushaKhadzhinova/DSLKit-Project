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

## Seeded Monte Carlo (SM3)

For a model with randomness (a `dist` attribute, or an exclusive gateway with several exits) the section "Calculation" gets a block "Monte Carlo: distribution of the results". Code: `site/js/simulation/montecarlo.js` (pure functions `monteCarlo`, `runOnce`, `sample`, `quantile`, `createRandom`), view: `site/js/components/simulation-metrics-view.js`.

### Attributes

| Attribute         | Meaning                                                                                                   |
| ----------------- | --------------------------------------------------------------------------------------------------------- |
| `dist=uniform`    | uniform time from `min` (default 0) to `max`                                                              |
| `dist=triangular` | triangular: `min`, mode `duration`, `max` (`min ≤ duration ≤ max`)                                        |
| `dist=normal`     | normal: mean `duration`, deviation `sd`, values below 0 become 0                                          |
| `dist=exp`        | exponential with mean `duration` (above 0)                                                                |
| `weight=N`        | branch weight: an exclusive gateway picks the target element with a chance proportional to it (default 1) |

An incomplete or unknown distribution falls back to the plain `duration`, and the section names such elements. Attribute values are plain numbers without commas, for example `task b dist=triangular min=2 duration=3 max=8`.

### Result

- **Seed.** The generator is `mulberry32`: one seed (default 1) always gives the same numbers, another seed gives others.
- **Runs.** The page computes 100 runs; `monteCarlo` accepts 1 to 1000 (default 200), so the main thread never freezes. A loop in the process stops at the step limit (500), as in the player.
- **Output.** For cycle time, waiting and cost: the mean and the quantiles P5, P50, P95; the shares of the outcomes in percent (finished, deadlock, step limit).
- The time of an element is drawn once per run (an element in a loop has the same time in all repeats).
