# T48 MCP-сервер DSLKit / DSLKit MCP server

## RU

Одобрено владелицей 05.12.2026: сделать MCP-сервер для DSLKit в отдельной ветке (`wip/mcp-server`).

Первая версия (предложение, уточняется перед началом): инструменты «проверить код диаграммы» (ошибки с номерами строк), «построить диаграмму» (SVG), «экспортировать» (PlantUML, Mermaid), «список нотаций и шаблонов». Используются те же разбор и отрисовка, что в редакторе, без копий кода. Транспорт stdio, без сети и секретов; входные данные проверяются и ограничены по размеру; код пользователя не исполняется. Тесты с полным покрытием, README на русском и английском.

Порядок: после работ, нужных до курсового, и самого курсового (T47), если владелица не решит иначе.

## EN

Approved by the owner on 2026-12-05: an MCP server for DSLKit on a separate branch (`wip/mcp-server`).

First version (proposal, to be confirmed before work): validate diagram code (errors with line numbers), render to SVG, export to PlantUML and Mermaid, list notations and templates. Same parser and renderer as the editor, no copies. stdio transport, no network or secrets, validated and size-limited input, user code is never executed. Full test coverage, README in Russian and English.

Order: after the work needed before the course project and the course project itself (T47), unless the owner decides otherwise.
