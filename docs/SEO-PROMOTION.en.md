# SEO and promotion of dslkit.app: owner checklist

Russian version: [SEO-PROMOTION.md](SEO-PROMOTION.md).

## What the build already does

`npm run build` (`tools/seo.js`) stamps every page of `dist/`:

- unique `<title>` and description, canonical `https://dslkit.app/...`, `hreflang` ru / en / x-default;
- Open Graph and Twitter cards with `images/og-image.png` (1200x630), JSON-LD (Organization, WebSite, SoftwareApplication for the editor, BreadcrumbList);
- `noindex` for login, registration, password reset, my projects, settings, request pages and the offline page;
- `sitemap.xml` (all language pages with `hreflang` alternates and `lastmod` from git; it turns into a sitemap index above 5000 URLs), `robots.txt` with the `Sitemap:` line, the IndexNow key file `/<key>.txt`.

Indexed pages: landing, pricing, privacy, documentation, editor, getting started (RU and EN).

## Verification slots (tools/seo.config.json)

The file holds empty slots; nothing is invented. Fill them after the consoles give you the codes, commit, deploy:

| Field                 | Console                            | Result                                                                                               |
| --------------------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `verification.google` | Search Console                     | `<meta name="google-site-verification">` on both home pages                                          |
| `verification.bing`   | Bing Webmaster Tools               | `<meta name="msvalidate.01">`                                                                        |
| `verification.yandex` | Yandex Webmaster                   | `<meta name="yandex-verification">`                                                                  |
| `verificationFiles`   | Bing / Yandex XML or HTML fallback | `{ "BingSiteAuth.xml": "<file text>", "yandex_<id>.html": "<file text>" }`, written to the site root |

`indexNowKey` is public by design (the search engine downloads it from `https://dslkit.app/<key>.txt`); it is not a secret.

## Steps for the owner

1. **Google Search Console.** Add property `dslkit.app`.
   - Domain property: copy the TXT record and add it at Porkbun (DNS, type TXT, host empty). Verification takes minutes to hours.
   - Or URL-prefix property `https://dslkit.app/`: put the code into `verification.google`, deploy, press Verify.
2. **Bing Webmaster Tools.** Sign in, choose "Import from Google Search Console" (no second verification). Otherwise use `verification.bing` or the XML file through `verificationFiles`.
3. **Yandex Webmaster.** Add the site, verify with `verification.yandex` or the HTML file through `verificationFiles`. Region and language: Belarus / Russia, Russian.
4. **Sitemap.** In each console submit `https://dslkit.app/sitemap.xml`.
5. **Request indexing** (Google: URL Inspection, Request indexing; Yandex: Page re-crawl) for `/`, `/en/`, `/pricing.html`, `/app/editor.html`, `/app/docs.html`.
6. **IndexNow** (Bing, Yandex, Seznam, Naver) after the deploy of main: run the manual workflow "IndexNow ping" (Actions tab, Run workflow). It builds the site, prints the payload with `node tools/indexnow.mjs dist > payload.json` and posts it with `curl`. The script itself sends nothing; `npm run seo:ping` only writes `payload.json` locally. Never part of CI.
7. **Check.** After a few days search `site:dslkit.app`, then the brand name "DSLKit". In Search Console look at Pages (indexed, excluded) and Enhancements. Check a card in a social network debugger.

## What not to do

- Do not buy links and do not join link exchanges.
- Do not submit the site to spam directories or mass "add URL" services.
- Do not hide text, stuff keywords, or copy pages between languages without translation.
- Do not put private screens into the sitemap or remove their `noindex`.
- Do not commit console codes into chat or issues; they go only into `tools/seo.config.json`.
