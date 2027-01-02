# Как вносить изменения

Английская версия: [`CONTRIBUTING.en.md`](CONTRIBUTING.en.md).

1. Ветка: короткая, от свежего `origin/main`, имя `feat/…`, `fix/…`, `docs/…`, `ci/…`. Подробнее: [`docs/BRANCHES.md`](docs/BRANCHES.md).
2. Один раз на машине: `npm ci` и `npm run hooks:install` (хук перед push ловит секреты, лишние файлы и подписи инструментов в коммитах).
3. Перед push: `npm run verify` (lint, формат, тесты с покрытием 100%, страж репозитория).
   Если изменился вид диаграмм, золотые файлы в `labs/06-async-api-storage/golden/` и `golden-export/` (SVG, Graphviz, Mermaid, PlantUML, draw.io, HTML) обновляются командой `UPDATE_GOLDEN=1 npm run test:golden` (разницу в diff нужно просмотреть).
   Свойства парсеров (fast-check, фиксированный seed) лежат в `labs/06-async-api-storage/notations-fuzz.test.js`; глубже локально: `FUZZ_RUNS=2000 FUZZ_SEED=<число> node --test <файл>`.
   Свойства импортёров файлов (draw.io, Mermaid, Visio, JSON и др.): `labs/05-javascript-interactivity/import-fuzz.test.js`, те же `FUZZ_RUNS` и `FUZZ_SEED`.
4. Коммиты от имени владельца, на английском, без подписей инструментов и ИИ.
5. Pull request по шаблону. Когда CI на ветке зелёный, автослияние само вливает ветку в `main`.
6. Секреты только в `.env` на своей машине. Тексты на русском и английском меняются вместе.
7. Число нотаций берётся из реестра `NOTATIONS` (`site/js/notations/index.js`). Тексты с этим числом (сайт, `llms*.txt`, документация) проверяет `tests/site/notation-count.test.js`; если он упал, выполнить `node ci/notation-count.mjs --write`. Новое место с числом добавляется в `PLACES` в `ci/notation-count.mjs`.

Что проверяет CI: [`docs/CI-CHECKS.md`](docs/CI-CHECKS.md).

Участие подчиняется [кодексу поведения](CODE_OF_CONDUCT.md). Вопросы и сообщения об ошибках: [`SUPPORT.md`](SUPPORT.md). Уязвимости: [`SECURITY.ru.md`](SECURITY.ru.md).
