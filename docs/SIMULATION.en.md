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
