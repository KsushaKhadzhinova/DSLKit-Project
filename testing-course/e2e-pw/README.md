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
- `tests/a11y.spec.js`: axe-core по всем страницам `site/` в светлой и темной теме и порядок Tab. Только отчет: тесты не падают от найденных нарушений.
- Lighthouse CI и Stylelint только формируют отчет. Результаты пишутся в `reports/` в корне (не коммитится).
- Список найденных дефектов: `docs/testing/DEFECTS.md`.

## English

Run from this folder, after `npm install` in the repository root and the commands above. `flows.spec.js` covers sign up, sign in, create, save, rename, open and export in five browser configurations. `a11y.spec.js` runs axe-core and records the Tab order, report only. Lighthouse CI and Stylelint are report only. Output goes to `reports/` (not committed). Defects: `docs/testing/DEFECTS.en.md`.
