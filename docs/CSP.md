# Content-Security-Policy для dslkit.app

Источник политики один: [tools/csp.js](../tools/csp.js). Из него берут строку локальный сервер (`tools/server.js`), `render.yaml` и meta-тег сборки; тест `tools/csp.test.js` держит их равными, а `tools/csp-guard.test.js` падает при новом inline-скрипте, обработчике `on…=`, `javascript:` или новом внешнем хосте без записи в политике.

## Инвентаризация (site/ и site/en/)

| Что                                           | Как используется                                                                                                                                       | Директива                                                 |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| Скрипты                                       | только файлы `/js/*.js` (`type="module"` и `early.js`); inline-скриптов нет, хэши и nonce не нужны                                                     | `script-src 'self'`                                       |
| Аналитика                                     | `js/analytics.js` вставляет `https://www.googletagmanager.com/gtm.js` только на `https://dslkit.app` и только после согласия                           | `script-src` + GTM                                        |
| Стили                                         | файлы `/css/*.css`; `style="…"` в HTML нет, но SVG-рисунки внешнего движка несут `style` (очищаются `sanitizeSvg`)                                     | `style-src 'self' 'unsafe-inline'`                        |
| Шрифты                                        | `/fonts/*.woff2`, плюс пользовательские через `fetch` и `FontFace` из blob                                                                             | `font-src 'self'`                                         |
| Картинки                                      | `/images/*`, `data:` и `blob:` (экспорт, предпросмотр), пиксели GA после согласия                                                                      | `img-src 'self' data: blob: GTM GA`                       |
| Подключения                                   | `https://api.dslkit.app` (`storage/server-api.js`), `https://kroki.io` (движок Kroki), GA4: `www.google-analytics.com`, `region1.google-analytics.com` | `connect-src`                                             |
| Service worker, манифест                      | `/sw.js`, `manifest.webmanifest`                                                                                                                       | `worker-src 'self'`, `manifest-src 'self'`                |
| Iframe, object, embed, WebSocket, EventSource | не используются                                                                                                                                        | `object-src 'none'`, `frame-src` берётся из `default-src` |
| Формы                                         | `action` на свои страницы                                                                                                                              | `form-action 'self'`                                      |
| Blob                                          | только ссылки скачивания (`createObjectURL`), воркеров из blob нет                                                                                     | без `blob:` в `worker-src`                                |

Resend на клиенте не используется (письма шлёт сервер).

## Строки для панели Render

Статический сайт, раздел Headers. Сначала Report-Only (ничего не блокирует), через несколько дней без нарушений заменить на enforce.

Report-Only: имя `Content-Security-Policy-Report-Only`, путь `/*`:

```
default-src 'self'; script-src 'self' https://www.googletagmanager.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://www.googletagmanager.com https://www.google-analytics.com; font-src 'self'; connect-src 'self' https://api.dslkit.app https://kroki.io https://www.googletagmanager.com https://www.google-analytics.com https://region1.google-analytics.com; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'
```

Enforce: имя `Content-Security-Policy`, то же значение плюс `; upgrade-insecure-requests` в конце (в Report-Only эта директива не работает, поэтому там её нет).

Строки печатает `panelHeader()` из `tools/csp.js`:

```powershell
node -e "import('./tools/csp.js').then(m=>{console.log(m.panelHeader());console.log(m.panelHeader({reportOnly:false}))})"
```

## Проверка в браузерах

`testing-course/full/csp-e2e.py` открывает все страницы site/ в chromium, firefox и webkit: Report-Only и enforce, с согласием на аналитику и без. Адрес `https://dslkit.app` отдаётся из локального `npm start`, поэтому тег аналитики реально загружается. Результат: `csp-e2e-<браузер>.json`.

```powershell
npm start
python testing-course/full/csp-e2e.py http://localhost:5173 chromium,firefox,webkit
```

## Как добавить новый внешний хост

Дописать его в `DIRECTIVES` в `tools/csp.js`, поправить `EXPECTED` в `tools/csp.test.js` и значение в `render.yaml`, затем обновить заголовок в панели Render.

## Сервис dslkit-app (render-app.yaml): Report-Only и план включения

Сервис `runtime: node` не принимает блок `headers:` (он есть только у статических сайтов Render), поэтому заголовки ставит `tools/server.js`. Переменная `CSP_REPORT_ONLY=1` в `render-app.yaml` переключает политику на `Content-Security-Policy-Report-Only`; `X-Content-Type-Options`, `Referrer-Policy`, `Cross-Origin-Opener-Policy` и остальные остаются без изменений.

Аудит site/: inline-скриптов, `on…=`, `<style>`, `style="…"`, `eval`, `new Function` и `document.write` нет (держат `tools/csp-guard.test.js`). `innerHTML` получает только фиксированные значки и шаблоны, текст ставится через `textContent`. Единственное послабление: `style-src 'unsafe-inline'` из-за SVG внешнего движка.

План включения: 1) выкатить с `CSP_REPORT_ONLY=1`; 2) неделю смотреть консоль браузера и отчёты о нарушениях; 3) при нуле нарушений удалить переменную в панели Render и в `render-app.yaml` (политика станет enforcing); 4) `upgrade-insecure-requests` добавляется отдельно, как в `panelHeader({ reportOnly: false })`. Без подтверждения владельца шаги 3 и 4 не выполнять.
