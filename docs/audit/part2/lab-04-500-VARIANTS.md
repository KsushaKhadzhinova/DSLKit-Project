# ЛР4: страница 500, два варианта (ждёт решения)

Приложение клиентское, сервера нет, а все сбои хранилища перехватываются.

| | Вариант А: как сейчас | Вариант Б: управляемый сбой только в режиме разработки |
| --- | --- | --- |
| Что это | Страница появляется при настоящей ошибке отрисовки, способа вызвать её на сайте нет; показывается тестом `error-pages.test.jsx` | При `npm run dev` особый параметр адреса заставляет компонент бросить исключение |
| Труд | 0 | около 1 часа с тестом и абзацем отчёта |
| Риск | преподаватель захочет увидеть страницу вживую | это всё равно искусственный вызов, преподаватель может счесть его «кнопкой» |

Рекомендация: А, на защите запустить `npx vitest run error-pages`. Перед защитой спросить преподавателя.

## EN

Option A (current): the page appears only on a real rendering error and is shown by a test, effort 0, risk: the teacher wants to see it live. Option B: a development-only URL parameter that makes a component throw, about 1 hour, risk: it is still an artificial trigger. Recommendation: A.
