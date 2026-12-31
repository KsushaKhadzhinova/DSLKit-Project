# Command line `dslkit` (not published)

The CLI lives in `cli/` and is only built and tested in this repository: no npm, Docker Hub or Marketplace publishing until the owner says so. The package has `private: true`.

| Command                                                          | What it does                                                    |
| ---------------------------------------------------------------- | --------------------------------------------------------------- |
| `check <file> [--standard] [--json]`                             | Diagnostics from the rule registry; exit code 1 on errors       |
| `render <file> --format svg\|mermaid\|plantuml\|drawio [-o out]` | Exports the diagram; without `-o` writes to the standard output |
| `notations`                                                      | Lists the notations of the registry and their text formats      |

Options: `--lang ru|en` sets the language of the output (default `en`). Strict mode is the default, `--standard` relaxes it. The DSL version is the comment `// dsl-version: N` before the header (a file without the line is version 1; the current version is 2). Exit codes: 0 ok, 1 errors in the diagram, 2 wrong usage or unreadable file.

Run it from the repository: `node cli/bin/dslkit.js check diagram.dsl`. Tests run with the main suite (`npm test`, 100% coverage); the CLI is not part of the site bundle.
