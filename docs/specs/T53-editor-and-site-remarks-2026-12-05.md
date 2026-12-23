# T53: замечания владельца по сайту и редактору / owner remarks, 05.12.2026

## RU

Сделано в этой ветке:

- светлая тема основная;
- хедер в одну строку, кнопка «Создать»;
- убраны подпись под картинкой и лишние ссылки «Записаться в бету»;
- UML, BPMN и сети Петри отмечены доступными, в планы добавлены SysML, ArchiMate, DMN;
- футер меньше и без слов о дипломе;
- обязательные поля помечены звездочкой, отдельной подписи нет.

Открыто (редактор), сверка с кодом 20.12.2026 (T121, `origin/main` `7a8bcfab`):

- [x] шторки: ширина боковой панели и высота нижней меняются мышью, пером, пальцем и стрелками, двойной щелчок сбрасывает (`site/js/components/editor-layout.js`, `role="separator"`); доля панели кода в `orientation.js`;
- [?] холст с точками и диаграмма слишком маленькие: в коде не проверить, нужен осмотр в браузере (см. T134);
- [x] кнопки масштаба меньше и поверх холста: `.canvas__zoom` расположены у верхнего края поверх холста, кнопки `--control-height` (`site/css/editor.css:2746`);
- [x] перетаскивание холста «рукой»: Пробел и перетаскивание (`canvas-view.js:138-200`);
- [x] увеличение сильнее прежнего предела: `ZOOM_MAX = 8`, `ZOOM_MIN = 0.1`, шаг 1.25 (`canvas-view.js:3-5`); прежний предел в истории не проверялся;
- [x] нижняя панель сворачивается до строки вкладок, состояние запоминается (`editor-actions.js:147-167`);
- [x] свои полосы прокрутки: тонкая полоса для всего редактора в обеих темах (`editor.css:2832`);
- [ ] выбор шрифта, размера и цвета текста на диаграммах: нет; есть только размер шрифта кода (`editor.js:153`), параметры текста внутри диаграмм заданы в рендерерах (T135).

Уточнить: шрифт интерфейса Kubik владельцу кажется странным; заменить или оставить.

Помощник в редакторе отвечает списком команд на свободный запрос («создай диаграмму добавления товара в корзину»): нужна настоящая ИИ-функция (T08, локальная модель).

## EN

Done on this branch: light theme by default; one-line header with a Create button; hero caption and extra beta links removed; UML, BPMN and Petri marked available, SysML, ArchiMate and DMN planned; smaller footer without the diploma line; required fields marked with an asterisk.

Open (editor), checked against the code on 20.12.2026 (T121, `origin/main` `7a8bcfab`): resizable areas done (sidebar width and bottom panel height, pointer and keys); hand panning done (Space and drag); zoom limit now 8 (min 0.1); bottom panel folds to its tabs; one thin scrollbar for the editor in both themes; zoom buttons sit over the canvas; not verifiable from code: canvas and diagram size (browser check, T134); not done: font, size and colour of diagram text (T135).

To clarify: the owner finds the Kubik interface font odd; replace or keep.

The editor assistant answers a free request with its command list: a real AI feature is needed (T08, local model).
