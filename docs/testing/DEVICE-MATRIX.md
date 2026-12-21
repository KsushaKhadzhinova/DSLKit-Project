# Device matrix (T120)

Workflow `.github/workflows/device-matrix.yml`, config `testing-course/e2e-pw/device-matrix.config.js`, specs `testing-course/e2e-pw/matrix/`.

Run: from `testing-course/e2e-pw`, `MATRIX=smoke npx playwright test --config device-matrix.config.js` (PR set) or without `MATRIX` (full set).

The full matrix runs on every PR that touches `site/` or the matrix itself, in 8 parallel shards, and daily at 03:23 UTC. The nightly run opens one GitHub issue per failed test (label `device-matrix`, no duplicates). `MATRIX=smoke` is a quick local subset (3 engines x 3 sizes x 5 pages). Engines: chromium, Edge (msedge channel), firefox, webkit, plus 6 device emulations and 4 old user agents. Languages: ru, en, ar, zh, ja, pl, de. Input: mouse, touch and pen in one session (Chromium).

Known defects skipped in the tests until fixed: D-120-01 (narrow pages wider than the window at 280 px and below). D-120-02 (no noscript message in the editor) is fixed: both editor pages carry an `.editor-noscript` block (Russian and English by page).

Conditions covered: reduced motion, dark and light scheme, forced colors, more contrast, font size 200 percent, no JavaScript, slow network (Chromium), offline with the service worker, blocked localStorage, no cookies, blocked fonts, RTL (ar), long words, emoji, long titles and file names, Tab held, double click, lost focus, touch, resize and rotation during work, four old user agents, feature detection.

## Not covered by Playwright

- Real iOS and Android versions (firmware, system WebView updates, Safari 15/16 engine itself): a user agent changes only the string, the engine stays the installed one. Real versions need cloud devices (BrowserStack, Sauce Labs, AWS Device Farm). Not connected: paid.
- Physical foldables (hinge, spanned windows), real touch pressure, on-screen keyboard resize, system font scale on a phone, real Windows high contrast themes (only the `forced-colors` media emulation).
- Browsers other than the three engines: real Edge, Samsung Internet, Firefox for Android, Opera.
- Real slow radio networks, packet loss, captive portals; CDP throttling is Chromium only.
- Private mode of a real browser (emulated by an empty context and blocked storage).

Question for the owner: connect a cloud device service (free tier of BrowserStack for open source, or paid) for a monthly run on real devices?
