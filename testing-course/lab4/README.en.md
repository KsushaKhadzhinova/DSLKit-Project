# Lab 4: automated testing

Russian version: [`README.md`](README.md). Theory for the defence: [`THEORY.en.md`](THEORY.en.md).

Automated tests of the "join the beta" form on the DSLKit main page: 1 positive and 3 negative scenarios taken from the lab 2 test cases ([`../lab2/cases.js`](../lab2/cases.js)). The stack is the project's own: JavaScript, Selenium WebDriver (`selenium-webdriver` package), the built-in `node:test` runner in place of JUnit 5, and the Page Object Model.

## Requirements

- Windows 10 or 11, Node.js 20 or newer.
- Microsoft Edge (part of Windows). Firefox or Chrome are optional.
- Internet on the first run: `npm install` downloads the package and Selenium Manager downloads the browser driver. Later runs use the cache.

## Step by step (PowerShell)

Run the commands from the repository root.

1. Get the branch:

```powershell
git fetch origin
```

```powershell
git switch wip/testing-lab4-selenium
```

If `git switch` says the branch is already used by another working folder (`already used by worktree`), go to that folder (its path is in the message and in `git worktree list`) and continue with step 2:

```powershell
cd .claude/worktrees/lab4-assignment-df6bfc
```

2. Check Node.js (20 or newer):

```powershell
node --version
```

3. Go to the lab folder and install the dependencies:

```powershell
cd testing-course/lab4
```

```powershell
npm install
```

4. Run the tests:

```powershell
npm test
```

No separate site server is needed: the tests start the project's server (`tools/server.js`) on a free port. The default browser is headless Edge, so no window appears.

Expected output (about 30 seconds; test names are in Russian):

```text
▶ DSLKit: форма заявки в бету
  ✔ TC-WL-001 позитивный: корректная заявка принимается
  ✔ TC-WL-002 негативный: имя из 1 символа (ниже границы)
  ✔ TC-WL-008 негативный: email без символа @
  ✔ TC-WL-021 негативный: согласие на обработку не дано
✔ повтор: после сбоя браузера тест запускается заново
✔ повтор: не больше трёх попыток
✔ повтор: проваленная проверка не повторяется
ℹ tests 7
ℹ pass 7
ℹ fail 0
```

## Run modes

A PowerShell variable lives until the window is closed, so remove it afterwards.

Show the browser window (handy at the defence):

```powershell
$env:HEADED = "1"; npm test; Remove-Item Env:HEADED
```

Another browser (`edge`, `firefox`, `chrome`):

```powershell
$env:BROWSER = "firefox"; npm test; Remove-Item Env:BROWSER
```

Save a screenshot after every test into `screenshots/`:

```powershell
$env:SHOTS = "1"; npm test; Remove-Item Env:SHOTS
```

Test an already running site (for example `npm start` in the root, port 5173):

```powershell
$env:BASE_URL = "http://localhost:5173"; npm test; Remove-Item Env:BASE_URL
```

Run a single test:

```powershell
node --test --test-name-pattern="TC-WL-008" tests/waitlist.test.js
```

## Test cases

Precondition for all: the main page is open and the browser storage is empty. Valid base data: name "Анна Иванова", email `anna@example.com`, notation IDEF0, team 5, consent ticked.

| ID        | Type               | Change                   | Expected result                                                            |
| --------- | ------------------ | ------------------------ | -------------------------------------------------------------------------- |
| TC-WL-001 | positive           | none                     | the "thank you" page opens, `localStorage` holds one request with the data |
| TC-WL-002 | negative, boundary | name `A` (1 character)   | error on the name only, focus in the field, nothing saved                  |
| TC-WL-008 | negative           | email `anna.example.com` | error on the email only, focus in the field, nothing saved                 |
| TC-WL-021 | negative           | consent not ticked       | error on the consent only, focus on the checkbox, nothing saved            |

The positive test also checks the address of the privacy policy hyperlink.

## Layout

| File                     | Content                                                                  |
| ------------------------ | ------------------------------------------------------------------------ |
| `pages/BasePage.js`      | abstract base class: open, explicit waits, type, click, select           |
| `pages/WaitlistPage.js`  | locators (private fields) and actions of the form                        |
| `pages/ThanksPage.js`    | the "thank you" page                                                     |
| `tests/waitlist.test.js` | the four tests, without a single locator                                 |
| `support/browser.js`     | driver creation from `BROWSER` and `HEADED`                              |
| `support/server.js`      | starts the site on a free port, or uses `BASE_URL`                       |
| `support/session.js`     | a new browser per test, up to 3 attempts when the browser itself crashes |
| `tests/session.test.js`  | three checks of the retry rule, no browser                               |
| `screenshots/`           | Edge run: the page at the end of each test                               |

A failed test saves `screenshots/fail-<ID>.png` (ignored by Git).

## Verified and not verified

- 3 December 2026, Windows 11, Node.js 24: five Edge runs in a row, one Firefox and one Chrome run, 7 of 7 each (4 scenarios and 3 retry checks).
- Once, on a busy machine, TC-WL-002 failed in Edge because the browser stopped answering (`NoSuchSessionError`, `Unable to receive message from renderer`). Such a crash now restarts the test in a new browser (3 attempts at most, the output says so); a failed assertion is never retried. The crash itself could not be reproduced.
- Check of the tests themselves: with validation deliberately weakened (one-letter name allowed, consent not required) TC-WL-002 and TC-WL-021 fail, and pass again once the code is restored.
- The form has no radio buttons, so none are used. The other element types of the assignment are present: text fields, list, checkbox, button, link.
- The English page `en/index.html` is not covered.
- The tests are not part of the root `npm test` or CI: they need a browser and their own dependencies.

## Troubleshooting

| Message or symptom                         | What to do                                                              |
| ------------------------------------------ | ----------------------------------------------------------------------- |
| `Cannot find package 'selenium-webdriver'` | run `npm install` in `testing-course/lab4`                              |
| driver download error                      | check the internet connection and proxy, run again                      |
| `Unknown BROWSER`                          | use `edge`, `firefox` or `chrome`; reset with `Remove-Item Env:BROWSER` |
| tests run in an unexpected browser         | a variable is left in the window: remove it or open a new window        |
| timeout on a busy computer                 | run again                                                               |
