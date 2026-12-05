# Interface review, 03.12.2026

[Русская версия](README.md)

## Done

- Three control heights: compact (application and editor, 44 px), regular (site buttons and fields, 52 px), large (main action, 64 px).
- Radii by purpose: controls, panels, pills. Duplicate `.button--icon` and `.form__checkbox` rules removed; `adaptive.css` no longer overrides the large button.
- Fixed: the three-line "Remember me" label; the tour covering zoom and status; the header intercepting clicks at 768–1023 px; with autosave off the old "Saved" now reads "Unsaved changes".
- Spacing of "Forgot the password?", no second frame in settings, padding of the documentation article, calmer titles of inner pages.
- Home: the beta pill, the dotted glow background, the row of large figures and the audience block are gone; one main button and a beta link.
- Error pages: the cat, cause, fix, workaround, when to retry, contact; with scripts only one language shows.
- Card lifts, header blur, extra shadows and gradients removed; em dashes in page markup replaced by en dashes; a neutral title instead of "Welcome".
- The beta form and the thank-you title are unchanged.

## Verification

- `npm test`: 1474 tests pass, coverage 100%.
- `shoot.py`: 30 pages, two themes, widths 320, 360, 768, 1280, 1920: no horizontal scroll and no controls covered by the header. The "after" shots predate the last changes to error pages, dashes and shadows.

## Not done

- Diagram previews, notation icons and favourites on welcome and dashboard cards.
- A notation table instead of cards, a pricing table, a new "How it works" block, further trimming of the thank-you page (only the repeated paragraph is gone).
- Em dashes in JavaScript strings and docs; "not a neural network" notes; a request id on error pages (the server gives none).
- The quota block in the editor, the danger button, the file input, shared headers and footers, the full type and spacing scale of the second audit.
- Not checked: 200% zoom, width 1366.

## Before and after

| Screen          | Before                                        | After                                        |
| --------------- | --------------------------------------------- | -------------------------------------------- |
| home            | ![](pairs/index-light-1280-before.jpg)        | ![](pairs/index-light-1280-after.jpg)        |
| home, dark, 360 | ![](pairs/index-dark-360-before.jpg)          | ![](pairs/index-dark-360-after.jpg)          |
| sign in         | ![](pairs/app_login-light-768-before.jpg)     | ![](pairs/app_login-light-768-after.jpg)     |
| registration    | ![](pairs/app_register-light-1280-before.jpg) | ![](pairs/app_register-light-1280-after.jpg) |
| editor          | ![](pairs/app_editor-light-1280-before.jpg)   | ![](pairs/app_editor-light-1280-after.jpg)   |
| settings        | ![](pairs/app_settings-light-1280-before.jpg) | ![](pairs/app_settings-light-1280-after.jpg) |
| 404             | ![](pairs/errors_404-light-768-before.jpg)    | ![](pairs/errors_404-light-768-after.jpg)    |
| thank you       | ![](pairs/thanks-light-360-before.jpg)        | ![](pairs/thanks-light-360-after.jpg)        |

## Home page, 5 December 2026

The first screen shows an editor window (the ERD template, drawn by the project renderer), a notation table with small schemes (34 in the code), a pricing table, one primary button. Pictures are rebuilt with `node tools/home-diagrams-cli.js`. The beta form is unchanged.

| Screen          | Before                                    | After                                    |
| --------------- | ----------------------------------------- | ---------------------------------------- |
| ru, light, 1366 | ![](pairs/juice-ru-light-1366-before.jpg) | ![](pairs/juice-ru-light-1366-after.jpg) |
| en, light, 1366 | ![](pairs/juice-en-light-1366-before.jpg) | ![](pairs/juice-en-light-1366-after.jpg) |
| ru, light, 768  | ![](pairs/juice-ru-light-768-before.jpg)  | ![](pairs/juice-ru-light-768-after.jpg)  |
| ru, dark, 320   | ![](pairs/juice-ru-dark-320-before.jpg)   | ![](pairs/juice-ru-dark-320-after.jpg)   |
| ru, dark, 1920  | ![](pairs/juice-ru-dark-1920-before.jpg)  | ![](pairs/juice-ru-dark-1920-after.jpg)  |
