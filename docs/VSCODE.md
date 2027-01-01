# Плагин DSLKit для VS Code

> **Статус: не опубликован.** Плагин собирается и проверяется только в этом репозитории. В VS Code Marketplace он не отправляется, пока владелец не решит иначе. English version: [vscode-extension/README.md](../vscode-extension/README.md).

- Диагностика: все проблемы реестра правил DSLKit показываются на панели «Проблемы» с кодом правила. Источник тот же, что у сайта и CLI `dslkit`.
- Предпросмотр: команда **DSLKit: Open diagram preview** (и кнопка в заголовке редактора) рисует диаграмму рядом с редактором и обновляется при вводе.
- Файлы: `.dsl` и `.dslkit`, идентификатор языка `dslkit`.
- Настройки: `dslkit.language` (`en` или `ru`, язык сообщений) и `dslkit.standard` (проверять только требования стандарта).

## Сборка и установка локально

```text
node vscode-extension/scripts/build-vsix.js
code --install-extension vscode-extension/dist/dslkit-vscode-0.1.0.vsix
```

Сборка копирует в пакет ядро (`cli/src` и импортируемые им файлы `site/js`) и пишет `.vsix` без внешних зависимостей. Тесты входят в `npm test` (100% покрытие `vscode-extension/src`).
