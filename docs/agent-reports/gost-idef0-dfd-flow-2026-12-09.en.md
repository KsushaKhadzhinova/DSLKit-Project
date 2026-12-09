# GOST audit: IDEF0, DFD, flowcharts (09.12.2026)

## What was wrong, per rule

| Notation                   | Rule                                                                               | Before                                                                           | Now                                                                                                                         |
| -------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| IDEF0 (GOST R 50.1.028)    | Boxes form a staircase from top left to bottom right in the order of their numbers | One row by graph rank, any order                                                 | Staircase sorted by number (A1, A2, ...), one box size per diagram                                                          |
| IDEF0                      | ICOM sides: input left, control top, output right, mechanism bottom                | Boundary arrows right, internal arrows with small jogs, labels over the box edge | Square-cornered routes; feedback arrows go round above (control, input) or below (mechanism); stub length follows the label |
| IDEF0                      | Arrow label stands beside its arrow                                                | Label on top of the line, overlapping boxes                                      | Label placed on a free run of the arrow, checked against boxes, other labels and lines                                      |
| DFD                        | Process shows its number, store shows D-number                                     | Number lost                                                                      | Process bubble shows the number above the name, store shows D1                                                              |
| DFD                        | No flow between two stores                                                         | Generic "no process" error                                                       | Own error `dfd-store-store`                                                                                                 |
| DFD                        | Numbering                                                                          | Not checked                                                                      | Hint `dfd-process-number` and `dfd-store-number`                                                                            |
| DFD                        | Flow lines readable, two-way flows                                                 | Curved arcs, labels over blocks                                                  | Square-cornered lines, two-way flows as parallel lines, gap grows with the longest label                                    |
| Flowchart (GOST 19.701-90) | Lines horizontal or vertical, flow from top to bottom                              | Left-to-right layout with diagonal curves                                        | Top-to-bottom layout, square corners, loops go round the blocks, comments beside the block with a dashed line               |
| Flowchart                  | Branching only through a decision                                                  | Not checked                                                                      | Warning `gost-branch`                                                                                                       |

## Not done

- IDEF0 branching and joining of one arrow (a trunk with forks), tunnelled arrows `(x)` and the A-0 context page have no syntax in the DSL.
- Gane-Sarson shapes for DFD (rounded boxes with an id cell): only the Yourdon bubble and open store are drawn.
- Flowchart symbol insets: arrows meet a slanted side of an input-output block at the middle of its bounding box.
- Dense IDEF0 diagrams with many feedback arrows still cross lines (labels do not overlap).
