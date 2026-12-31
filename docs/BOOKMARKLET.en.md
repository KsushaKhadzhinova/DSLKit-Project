# The "Open in DSLKit" bookmarklet and the MCP tools

Built in the repository only: nothing is published to extension stores or package registries until the owner says so.

## The bookmarklet

No browser extension is needed. The bookmark takes the text selected on the page; with no selection it takes the first `pre`, `code` or `textarea` block that starts with a `diagram ...` line. It then opens the DSLKit editor in a new tab with that code.

Install:

1. Get the bookmark address: `npm run bookmarklet -- https://dslkit.app en` (the second argument is `ru` or `en`; `http://localhost:8080` works for a local check).
2. Create a bookmark in the browser and paste the printed `javascript:...` line as its address.
3. On a page with diagram code, select it and click the bookmark.

Safety and CSP:

- the bookmarklet uses no `eval`, creates no `script` tag, makes no network request and loads nothing, so a strict CSP of the page cannot stop it;
- the code travels in the fragment of the address (after the `#`), which a browser never sends to a server;
- the site address is checked: `https`, or `http` on `localhost`/`127.0.0.1` only; the address and the texts are inserted as JSON strings;
- code that is too long for a link (over 6000 characters in the address) is not sent: the bookmark asks to paste it into the editor by hand.

## The MCP server (T48)

Tools: `list_notations`, `get_template`, `parse`, `validate`, `render`, `explain_rule`, `convert`, `export`, `editor_link`. Details and connection: `tools/mcp-dslkit/README.md`.

- `validate`: rule check of the notation (strict by default);
- `render`: the diagram as SVG text;
- `export`: `svg`, `mermaid` or `plantuml` as file text with a file name; a refusal with a reason where a lossless mapping is impossible;
- `editor_link`: a link that opens the diagram in the editor (the same `#s=` scheme as the Share button).

Code: `tools/bookmarklet.js`, `tools/mcp-dslkit/`. Tests run with the main suite (`npm test`, 100% coverage).
