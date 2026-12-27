# DSLKit MCP server

An MCP server (stdio) that lets Claude and other MCP clients check, draw and convert DSLKit diagrams. It uses the same parsers and renderers as the editor and the render API, needs no outside package and no network, and reads no file: it works only on the text it is given.

MCP-сервер DSLKit (stdio): Claude и другие клиенты MCP проверяют, рисуют и конвертируют диаграммы DSLKit. Тот же разбор и отрисовка, что в редакторе; без внешних пакетов, без сети, без чтения файлов: только переданный текст.

## Tools

| Tool             | What it does                                                                                       |
| ---------------- | -------------------------------------------------------------------------------------------------- |
| `list_notations` | Notation keys, names, header lines, keywords, export formats                                       |
| `get_template`   | A working example of a notation (`en` or `ru`)                                                     |
| `parse`          | Notation, title, number of nodes and links, problems                                               |
| `validate`       | Rule check (strict by default; `strictness`: `strict`, `relaxed`, `advice`)                        |
| `render`         | The diagram as SVG text                                                                            |
| `explain_rule`   | A rule by its code: requirement, standard clause, how to fix                                       |
| `convert`        | Mermaid or PlantUML text, only where the mapping loses nothing (otherwise a refusal with a reason) |
| `export`         | `svg`, `mermaid` or `plantuml` as file text with a suggested file name (`diagram.svg`, `.mmd`, `.puml`) |
| `editor_link`    | A link that opens the diagram in the DSLKit editor (code after the `#`, never sent to a server)    |

Limits: a source is at most 100 000 characters and 1 000 lines; a job that takes more than 5 seconds is stopped. PNG is not offered (it needs a rasterizer package).

## Connect

Node 22 or newer. Use the absolute path to your copy of the repository.

Claude Code:

```powershell
claude mcp add dslkit -- node E:\DSLKit-Project\tools\mcp-dslkit\cli.js
```

Claude Desktop, `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "dslkit": { "command": "node", "args": ["E:\\DSLKit-Project\\tools\\mcp-dslkit\\cli.js"] }
  }
}
```

Then ask: "Take the sequence diagram template, check it with DSLKit and show me the SVG."

## Check by hand

```powershell
'{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | node tools/mcp-dslkit/cli.js
```
