# DSLKit for VS Code

> **Status: not published.** Built and tested in this repository only. Nothing goes to the VS Code Marketplace until the owner decides. Русская версия: [docs/VSCODE.md](../docs/VSCODE.md).

- Diagnostics: every problem of the DSLKit rule registry is shown in the Problems panel, with the rule code. They come from the same core as the site and the `dslkit` CLI.
- Preview: command **DSLKit: Open diagram preview** (also a button in the editor title) draws the diagram beside the editor and follows the text.
- Files: `.dsl` and `.dslkit`, language id `dslkit`.
- Settings: `dslkit.language` (`en` or `ru`, language of messages) and `dslkit.standard` (check only what the standard requires).

## Build and install locally

```text
node vscode-extension/scripts/build-vsix.js
code --install-extension vscode-extension/dist/dslkit-vscode-0.1.0.vsix
```

The build copies the core (`cli/src` and the files of `site/js` it imports) into the package and writes the `.vsix` with no extra dependencies. Tests run with `npm test` (100% coverage of `vscode-extension/src`).
