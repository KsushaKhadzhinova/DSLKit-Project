# Live check of dslkit.app, 9 December 2026

Russian version: [`LIVE-CHECK-2026-12-09.md`](LIVE-CHECK-2026-12-09.md). Method: `curl` against the live site at 16:15 UTC, then a local build (`npm run build`) of `origin/main` at `21d353e3`.

## 1. The live site does not serve the latest main

The live responses come from an older build (`last-modified` 11:39 UTC, before the merges of #165 to #171). Nothing in this section is a code defect: the code on main is right, the deploy is not live yet.

| Check                         | Live result                                     | Expected on main                      |
| ----------------------------- | ----------------------------------------------- | ------------------------------------- |
| canonical, `og:url`, hreflang | `https://dslkit.io/`                            | `https://dslkit.app/`                 |
| `robots.txt` Sitemap line     | `https://dslkit.io/sitemap.xml`                 | `https://dslkit.app/sitemap.xml`      |
| `sitemap.xml` `<loc>`         | `dslkit.io`, `lastmod` 2026-10-11               | `dslkit.app`                          |
| `llms.txt`                    | 404                                             | 200                                   |
| `offline.html`                | 404                                             | 200                                   |
| Template pages                | 404                                             | 200                                   |
| CSP, HSTS, X-Frame-Options    | absent (only `x-content-type-options: nosniff`) | set by the `render.yaml` headers      |
| Unknown address               | plain text `Not Found`                          | the branded 404 page (see section 3)  |
| `manifest.webmanifest`        | 200, but `binary/octet-stream`                  | `application/manifest+json` preferred |

For the owner (Render dashboard, not code): start a manual deploy of `dslkit-site` from main and check that the service is managed by the blueprint. The security headers of `render.yaml` apply only to a service created from the blueprint (or to the same headers typed by hand on the Headers tab); the missing HSTS and CSP point to the second case. Also set the `Content-Type` of `*.webmanifest` on the Headers tab.

Not verified, because the live site is still the old build: the consent banner and its withdrawal, GTM loading only after consent, the service worker, offline page behaviour and CSP violations in the console. Repeat this check after the deploy.

## 2. Checked on the local build of main

- No `dslkit.io` is left in `dist/` except the contact address in the footer of the comparison page (fixed, section 3).
- `dist/` has `robots.txt`, `sitemap.xml`, `llms.txt`, `llms-full.txt`, `offline.html`, `manifest.webmanifest`, `sw.js` and the template pages in `dist/templates/`.
- The CSP of `render.yaml` equals the one of `tools/csp.js` (a test keeps them equal); the Google hosts are allowed only for the tag that loads after consent.

## 3. Defects found and fixed in this branch

| No. | Defect                                                                                                                                                                                  | Fix                                                                                                                                                                                       |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L1  | The comparison page (RU and EN) still had `hello@dslkit.io` as the contact address.                                                                                                     | Changed to `hello@dslkit.app`.                                                                                                                                                            |
| L2  | The branded 404 page lived only in `errors/404.html`; the static host serves `404.html` from the site root, so an unknown address got bare text.                                        | The build copies `errors/404.html` to `404.html` (`tools/build-site.js`, test added).                                                                                                     |
| L3  | Footer links differed from page to page (4, 5 or 8 links).                                                                                                                              | One list of 7 links plus the language link on all 7 public pages, RU and EN.                                                                                                              |
| L4  | The Documentation link in the app navigation replaced the editor and could lose the work in progress.                                                                                   | `target="_blank" rel="noopener"` on the link in all 12 app pages.                                                                                                                         |
| L5  | The document title of the editor did not follow the notation: after a starter was loaded it kept the first name.                                                                        | The title names the notation of the loaded starter; an open project keeps the name of its file.                                                                                           |
| L6  | The flowchart lacked symbols of GOST 19.701: display, manual input, loop limits (start, end), parallel actions; the `manual` symbol was drawn as manual input, not as manual operation. | Added `display`, `keyboard`, `loopstart`, `loopend`, `concurrent`; `manual` is now the trapezoid of manual operation. Names added for the whole flowchart palette; documentation updated. |
| L7  | On a desktop with a mouse the hit area of controls was 34 px.                                                                                                                           | `--target-size` and `--target-size-small` are 40 px for a mouse; the 34 px control height stays, as the design rules demand.                                                              |

## 4. Leftovers checked and left as they are

- IDEF0 label clipping: a long label with a 20-letter word and 9 wrapped lines is drawn inside the box, which grows with the text; not reproduced on main.
- Onboarding tour placement: the card is limited to a third of the screen and sits by its target (U2 of the UI audit, fixed earlier); not re-tested in a running browser here.
- Uneven palette counts (1 element in IDEF1, ERD, graph and DAG; 13 before and 18 now in the flowchart): the palette lists the statement kinds of each notation, so a notation with one kind of block has one card. More cards need new statements in the parser of each notation. This is the owner's decision, not a defect.

## 5. Checks

`npm run build` passes; the tests of the changed areas pass. The reports of labs 4 and 5 are generated from the sources and were rebuilt (`npm run lab4:report`, `npm run lab5:report`); the full test run and the coverage thresholds pass.
