# Model check before a simulation run

The "Model" tab under the code shows a "Check before the run" block above the "Run the simulation" button. The check exists for BPMN and Petri nets; for other notations the block says there is none.

The checks are built on the shared registry of notation rules (`site/js/notations/rules.js`); there is no separate rule code. The text of a remark and its fix come from the registry in Russian and English. The "Go to line N" button takes you to the element in the code.

## BPMN

| What is looked for                      | Registry rule      |
| --------------------------------------- | ------------------ |
| no start event                          | `flow-no-start`    |
| no end event                            | `flow-no-end`      |
| unreachable node                        | `flow-unreachable` |
| dead end (no outgoing flows)            | `flow-dead-end`    |
| a loop from which no end can be reached | `sim-loop-no-exit` |

Message flows and pools do not take part in a loop.

## Petri nets

| What is looked for                                   | Registry rule               |
| ---------------------------------------------------- | --------------------------- |
| no token at all (no start)                           | `sim-petri-no-tokens`       |
| a transition that is enabled in no reachable marking | `sim-petri-dead-transition` |
| deadlock: a marking with no enabled transition       | `sim-petri-deadlock`        |
| no deadlock, the run does not stop by itself (hint)  | `sim-petri-endless`         |
| more than 2000 markings, the check is partial (hint) | `sim-petri-limit`           |
| an element connected to nothing                      | `isolated`                  |

## The run button

With errors the button is blocked; with warnings and hints it is available. A click sends the event `dslkit:simulate` with `detail.notation`; the run itself belongs to the simulation runner.
