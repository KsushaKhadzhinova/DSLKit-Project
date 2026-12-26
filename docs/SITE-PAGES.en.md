# Site pages from one template

The Russian and English versions of the pages are built from one template and a dictionary in `tools/site-pages.js`: the header, the footer and `<head>` are shared, the texts live in `PAGES` (per page: the tab title and the content of `<main>` in both languages) and in `CHROME` (the strings of the header and the footer). The output is byte-identical to the former files, the addresses did not change.

Now `thanks`, `request-received` and `pricing` are built this way (the prices and quotas are kept once in `tools/site-pages-pricing.js`) (`site/*.html` and `site/en/*.html`). The other pages move in small PRs.

## How to edit

1. Change the template or the dictionary in `tools/site-pages.js`.
2. `npm run pages` rewrites `site/<page>.html` and `site/en/<page>.html`.
3. Do not edit the generated files by hand: the test `tools/site-pages.test.js` compares them with the template output and fails on a difference.
