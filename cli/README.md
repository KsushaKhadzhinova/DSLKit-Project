# dslkit CLI

> **Status: not published.** The package is built and tested in this repository only. It is not on npm, and no release is planned until the owner decides. Русская версия: [docs/CLI.md](../docs/CLI.md).

The command line of DSLKit. It reads a diagram file, checks it against the rule registry and exports it. It uses the same core as the site (`site/js`), with no extra dependencies.

```text
node cli/bin/dslkit.js check <file> [--standard] [--json] [--lang ru|en]
node cli/bin/dslkit.js render <file> --format svg|mermaid|plantuml|drawio|png [-o <out>] [--font <ttf>] [--lang ru|en]
node cli/bin/dslkit.js notations [--lang ru|en]
```

- `check` prints `file:line: severity: message [code]`. The strict mode (every rule) is the default; `--standard` keeps only what the standard requires. `--json` prints a machine-readable report.
- `render` writes the diagram to `-o` or to the standard output. A diagram with errors is not rendered.
- `render --format png` needs `-o`. It uses the optional package `@resvg/resvg-wasm` (WebAssembly, no native build, about 2.5 MB, MPL-2.0), which is not a dependency of the CLI: install it with `npm install @resvg/resvg-wasm`, otherwise the command stops with exit code 2 and says so. The rasterizer has no system fonts, so pass a TrueType font with `--font <file.ttf>` (repeatable) or the text is not drawn.
- `notations` lists the notations of the registry with the text formats each can be exported to.
- The DSL version is read from a comment line before the header, `// dsl-version: 1`. A file without it is read as version 1; an unknown version stops with exit code 2.

Exit codes: `0` ok, `1` the diagram has errors (use it in CI), `2` wrong usage or an unreadable file.

The VS Code plugin lives in [vscode-extension](../vscode-extension/README.md). Docker image and npm publishing are separate tasks and are not part of this package yet.
