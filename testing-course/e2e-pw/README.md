# Проверки DSLKit (Playwright, axe, Lighthouse CI, Stylelint)

English below. Команды выполняются из этой папки, зависимости корня тоже должны быть установлены (`npm install` в корне).

```bash
npm install
npx playwright install chromium firefox webkit
npm run e2e
npm run stylelint
npm run lighthouse
```

- `tests/flows.spec.js`: регистрация, вход, создание, сохранение, переименование, открытие, экспорт SVG, PNG, draw.io (ru и en; Chromium, Firefox, WebKit, эмуляция Pixel 7 и iPhone 13).
- `tests/user-scenarios.spec.js`: сквозные сценарии гостя кликами при 375 и 1440 px (шаблон, код, перетаскивание, F2, отмена и повтор, масштаб, сохранение, экспорт SVG/PNG/PDF/ZIP, язык, тема, ссылка для чтения, урок, вход). Запуск в CI: `.github/workflows/user-scenarios.yml`, скриншот и трасса упавших сценариев в артефакте. Найденные дефекты, не останавливающие сценарий, пишутся как аннотации `defect`.
- `tests/a11y.spec.js`: axe-core по всем страницам `site/` в светлой и темной теме и порядок Tab. Только отчет: тесты не падают от найденных нарушений.
- Lighthouse CI и Stylelint только формируют отчет. Результаты пишутся в `reports/` в корне (не коммитится).
- Список найденных дефектов: `docs/testing/DEFECTS.md`.

## English

`tests/user-scenarios.spec.js` is a set of click-through guest scenarios at 375 and 1440 px (see `.github/workflows/user-scenarios.yml`; a screenshot and a trace of each failed scenario go to the artifact; non-blocking defects are written as `defect` annotations).

Run from this folder, after `npm install` in the repository root and the commands above. `flows.spec.js` covers sign up, sign in, create, save, rename, open and export in five browser configurations. `a11y.spec.js` runs axe-core and records the Tab order, report only. Lighthouse CI and Stylelint are report only. Output goes to `reports/` (not committed). Defects: `docs/testing/DEFECTS.en.md`.
