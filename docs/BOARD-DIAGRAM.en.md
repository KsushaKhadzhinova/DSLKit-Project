# Diagram on the board

The board mode (`site/app/board.html`) takes a diagram as an item: a ready picture on the canvas that can be moved, resized, turned and deleted, and that takes part in undo and redo like any other item.

## How to insert

The "Insert a diagram" button of the toolbar opens a window with two ways:

- **From a project.** A list of the eight latest diagram projects (board projects are not shown). The chosen diagram lands in the middle of the visible area.
- **From code.** A multi-line field for the code of a diagram (first line `diagram <notation>`). The code is read by the same parser as in the editor.

When the code cannot be drawn (unknown notation, empty text), the board says "The diagram could not be drawn" and adds nothing.

## What is stored

An item of the type `diagram` keeps `notation`, `source` (up to 20,000 characters) and `text` (the project title) next to the usual fields of an item. The picture is built on display by the same renderer as the editor and is put in through an `image` element, so the code of a diagram cannot run a script in the page. The same code is drawn once (a cache of up to 200 entries). The size at insertion keeps the proportions of the picture, the longer side is at most 480.

A diagram on the board is static: the interactivity of notations stays in the editor. The text of a diagram item is not edited by a double tap.

A board that could not be read (damaged or from a newer version) is open read only, and its insert button is off.

Details of the board: `docs/specs/T56-board-mode.md`.
