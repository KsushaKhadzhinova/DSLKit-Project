# Theory for lab 4: automated testing

Russian version: [`THEORY.md`](THEORY.md). How to run: [`README.en.md`](README.en.md).

## 1. What automated testing is

A program runs the tests: it drives the application, compares the actual result with the expected one and writes a report. Test design (what to check and with which data) stays with a person.

| Pros                               | Cons                                   |
| ---------------------------------- | -------------------------------------- |
| fast regression after every change | writing and maintenance take time      |
| the same execution every time      | finds only what the checks look for    |
| runs in several browsers and in CI | does not judge usability or appearance |

Worth automating: smoke and regression checks, the critical path, data-driven sets. Not worth it: one-off checks, a rapidly changing interface, usability judgement.

**Test pyramid:** many fast unit tests at the bottom, fewer integration tests above, a few slow UI tests on top. The project follows it: `validateWaitlist` is covered by unit tests and the 22 cases of lab 2, and only 4 key scenarios go through the browser.

## 2. Selenium WebDriver

A library that controls a real browser from code. The chain:

```text
test → selenium-webdriver → driver (msedgedriver, geckodriver) → browser
```

The client–driver protocol is the W3C WebDriver standard, so one test runs in different browsers. **Selenium Manager** (since 4.6) finds the browser and downloads the matching driver.

Main calls (JavaScript, with the Java counterpart):

| Action          | JavaScript                                 | Java                                      |
| --------------- | ------------------------------------------ | ----------------------------------------- |
| open a page     | `driver.get(url)`                          | `driver.get(url)`                         |
| find an element | `driver.findElement(By.id('name'))`        | `driver.findElement(By.id("name"))`       |
| type and clear  | `sendKeys()`, `clear()`                    | `sendKeys()`, `clear()`                   |
| click           | `click()`                                  | `click()`                                 |
| checkbox state  | `isSelected()`                             | `isSelected()`                            |
| attribute       | `getAttribute('href')`                     | `getAttribute("href")`                    |
| drop-down list  | `new Select(el).selectByVisibleText(text)` | `new Select(el).selectByVisibleText(...)` |
| close browser   | `driver.quit()`                            | `driver.quit()`                           |

In JavaScript every call is asynchronous and needs `await`. `close()` closes one window, `quit()` ends the whole session and the driver process.

## 3. Locators

A locator says how to find an element. In order of preference:

1. `By.id`: unique and fast (`name`, `email`, `team`, `consent`).
2. `By.name`.
3. `By.css`: short and readable (`#waitlist-form button[type="submit"]`).
4. `By.xpath`: to search by text or walk up the tree, for example `//label[.='Имя']/following-sibling::input`.

Fragile locators: absolute XPath (`/html/body/div[2]/…`), styling classes, positions. Interface texts depend on the language, so rely on them only when there is no `id`.

`findElement` throws `NoSuchElementError` when nothing matches. `findElements` returns an empty array, handy to check absence.

## 4. Element types and operations

| Element        | In our form                | Operations                   |
| -------------- | -------------------------- | ---------------------------- |
| text box       | name, email, team, comment | `clear`, `sendKeys`          |
| drop-down list | notation                   | `Select.selectByVisibleText` |
| checkbox       | consent                    | `click`, `isSelected`        |
| button         | submit                     | `click`                      |
| hyperlink      | privacy policy             | `getAttribute('href')`       |
| radio button   | none                       | `click`, `isSelected`        |

## 5. Waits

The page and its scripts do not load instantly. Touching an element too early gives `NoSuchElementError` or `ElementNotInteractableError`.

| Kind     | How it works                                        | Verdict                     |
| -------- | --------------------------------------------------- | --------------------------- |
| `sleep`  | waits a fixed time                                  | bad: too long or too short  |
| implicit | one search timeout for every `findElement`          | covers presence in DOM only |
| explicit | `driver.wait(condition, timeout)` for a given event | used in this work           |

`BasePage` uses `elementLocated`, `elementIsVisible`, `elementIsEnabled` and `urlContains`. Do not mix implicit and explicit waits: the total time becomes unpredictable.

Two features of this page:

- The site script switches native validation off (`form.noValidate = true`). `load()` waits for it, otherwise a click could come before the handler is attached.
- The page scrolls smoothly, so before a click the element is moved to the centre without animation.

## 6. node:test instead of JUnit 5

The assignment allows the language of the project. The mapping:

| JUnit 5                    | `node:test`                                        |
| -------------------------- | -------------------------------------------------- |
| `@Test`                    | `it()`                                             |
| `@BeforeEach`              | `beforeEach()` (here the `onForm` wrapper)         |
| `@AfterEach`               | `afterEach()`                                      |
| `@BeforeAll` / `@AfterAll` | `before()` / `after()`                             |
| `@ParameterizedTest`       | a `for` loop over the `NEGATIVE` array with `it()` |
| `assertEquals`             | `assert.equal`, `assert.deepEqual`                 |

Every test gets a new browser: tests are independent, order does not matter, storage is always empty. It is slower, but one failure does not break the others.

Test structure is **Arrange, Act, Assert**: set up (`load`), act (`fill`, `submit`), check.

## 7. Page Object Model

Each page is a class. Locators are private, the outside sees actions in user terms: `fill`, `submit`, `visibleErrors`. Tests contain no locators.

```text
BasePage (abstract: waits, click, type, select)
 ├─ WaitlistPage (locators and actions of the form)
 └─ ThanksPage   (heading of the "thank you" page)
```

- The markup changes: one class is edited.
- Waits are written once, in `BasePage`.
- A test reads like a scenario.

Assertions stay in the tests, not in the pages: a page reports the state, the test decides whether it is right.

OOP means used: inheritance (`extends`), encapsulation (`#name` fields), an abstract class guarded by `new.target` (Java has the `abstract` keyword; JavaScript has no `protected` methods, so the shared ones are public).

## 8. Test design of the chosen scenarios

- The **positive** scenario comes first: if it fails, negative ones are meaningless.
- A **negative** scenario changes exactly one field of the valid set, so the error shows what reacted and defects do not mask each other.
- **Equivalence classes:** values handled the same way. Email: "has `@` and a domain" (valid) and "no `@`" (invalid, TC-WL-008). Consent: ticked and not ticked (TC-WL-021).
- **Boundary values:** the name allows 2–60 characters, so check 1, 2, 60, 61. TC-WL-002 takes 1.

A negative test checks the consequences as well as the message: the page did not change, focus is on the wrong field, storage is empty.

## 9. Likely questions

**How does a WebDriver test differ from a unit test?** A unit test calls a function directly; WebDriver acts through the browser like a user and checks markup, scripts and their connection.

**What is a flaky test?** One that passes and fails without code changes. Causes: sleeps instead of waits, dependent tests, animations, external services.

**Does the retry hide defects?** No: only a test whose browser itself died is started again (`support/session.js`). A failed assertion fails the first time.

**Why headless?** A browser without a window: faster, out of the way, suitable for CI.

**How do you know a test checks anything?** Break the code on purpose and watch it fail. Done here for TC-WL-002 and TC-WL-021.

**Why are not all 22 cases automated through the UI?** The assignment asks for 1 + 3. The rest are cheaper at function level (`npm run tc:lab2`).

**What do UI tests add to testing the function?** That the field is wired to the check, the message is visible, focus moves, the request is saved and the page changes.

## 10. Add it in front of me

1. **Negative test for team size 501 (TC-WL-014).** A line in `NEGATIVE`: `{ id: 'TC-WL-014', title: 'команда 501', patch: { team: 501 }, field: 'team', message: 'Число не принято' }`.
2. **Positive test at the name boundary (TC-WL-003).** Copy the positive test and use `await form.fill({ ...VALID, name: 'Ян' })`.
3. **Locator by label text.** `By.xpath("//label[.='Имя']/following-sibling::input")`.
4. **The error disappears after a fix.** At the end of TC-WL-002: `await form.fill({ name: 'Анна' }); assert.deepEqual(await form.visibleErrors(), []);`.
