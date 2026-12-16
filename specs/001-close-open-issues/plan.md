# План 001 / Plan 001

## Технический подход / Approach
Ванильный ES-модульный сайт `site/`, Node-тесты (покрытие 100%), Playwright e2e. Изменения малыми PR из `origin/main` (GitHub Flow), автослияние после зелёного CI.

| Область | Файлы | Решение |
|---|---|---|
| Синхронизация | `site/js/storage/server-sync.js`, `editor-projects.js` | Результат `gone` вместо тихого восстановления/пересоздания; `revive`/`release`; диалог выбора |
| Конфликт метаданных | `site/js/storage/projects.js` | Версия учитывает title/notation, не только source |
| Список после удаления | `server-sync.js` `pull` | Сверка известных id со списками сервера; локальный текст сохраняется как черновик |
| Статус холста | `diagram-runner.js`, `export-menu.js` | Состояние «неполная/предыдущая схема»; предупреждение в меню экспорта |
| Мобильный холст | `canvas-view.js`, `navigation.css` | Сделано в PR «Phone canvas» |
| Имена и подсказки | `problems-panel.js`, `editor-projects.js`, `editor.html` | Один источник текста |
| Решения | `site/js/decision/methods.js`, `components/decision.js`, `decision/store.js` | Ничья, метод в таблице чувствительности, нормализация TOPSIS, лимит/уведомление |
| Черновики | `site/js/storage/drafts.js` | Уведомление о вытеснении или лимит |
| Квота | `projects.js`, `server/src/routes-projects.js` | Скользящие 24 часа в обоих местах |
| Прямая ссылка | `editor-projects.js` | Повторное чтение после `pull` |

## Проверки / Verification
Юнит-тесты на каждый пункт; два изолированных профиля Chrome (скрипты в `dslkit-sync-test-runtime`); Playwright на трёх ширинах; axe с CSS и JS.

## Риски / Risks
Изменение конфликтной модели затрагивает сервер и клиент одновременно; нужна обратная совместимость очереди `server.queue.*` в localStorage.
