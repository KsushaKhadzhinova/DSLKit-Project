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

## The name problem: "dsl kit app"

A search for "dsl kit app" returns the football game Dream League Soccer. The site therefore always pairs the brand with context words (diagram, code, UML, BPMN, editor) in titles, descriptions and headings, names both spellings ("DSLKit", "DSL Kit App") on the home page, and lists them as `alternateName` in the JSON-LD. Keep doing the same in every post: write "DSLKit, a diagram-as-code editor", never the bare name.

`/llms.txt` and `/llms-full.txt` describe the product for language models, `robots.txt` lets the main search and AI crawlers in, and `/compare.html` is an honest comparison with PlantUML, Mermaid and draw.io. Update these files when the product changes (notations, limits, plans).

## Launch checklist (nothing is posted automatically)

Prepare first: the editor opens without sign-up, three ready examples (IDEF0, BPMN, DFD) with links like `app/editor.html?template=idef0`, a short screen recording, the og image.

1. **Product Hunt**: create the product page, a maker comment, first-day plan; launch on a Tuesday to Thursday.
2. **Show HN** on Hacker News: title "Show HN: DSLKit, diagrams as code for IDEF0, BPMN and DFD", a first comment with the story and honest limits.
3. **Reddit**: read the rules of each community first, many forbid self-promotion. Candidates: r/softwarearchitecture, r/businessanalysis, r/SideProject. Post as a question or a story, not an advert; one community per day.
4. **Articles**: Habr and VC.ru (Russian), Dev.to (English). Outline below.
5. **Awesome-lists**: find lists about diagram-as-code and text-based diagramming on GitHub and send a pull request that follows the list's own format.
6. **Profiles**: GitHub (repository description, topics, website link), Telegram channel or profile bio, LinkedIn.
7. After each post look at Search Console and the traffic source, and answer every comment.

### Draft launch post (EN)

> **DSLKit: write IDEF0, BPMN and DFD as text**
> I got tired of moving arrows in a mouse editor every time a process changed, so I built DSLKit, a diagram-as-code editor. You write `diagram idef0 "Order process"` and a few lines, and the editor checks the rules of the notation and draws the diagram next to the code. It covers more than 35 notations (UML, BPMN, ERD, DFD, IDEF0, Petri nets and others), works offline in the browser and exports SVG, PNG and draw.io. It is a student project in beta: up to five new diagrams a day, the paid plans on the pricing page cannot be bought yet. Try it without sign-up: https://dslkit.app. I would like to hear which notation or check you miss.

### Черновик поста (RU)

> **DSLKit: IDEF0, BPMN и DFD текстом**
> Надоело двигать стрелки мышью при каждом изменении процесса, поэтому я сделал DSLKit, редактор диаграмм как кода. Пишете `diagram idef0 "Процесс заказа"` и несколько строк, редактор проверяет правила нотации и рисует диаграмму рядом с кодом. Более 35 нотаций (UML, BPMN, ERD, DFD, IDEF0, сети Петри и другие), работает в браузере без сети, экспорт в SVG, PNG и draw.io. Это студенческий проект в бете: до пяти новых диаграмм в день, платные тарифы на странице цен пока купить нельзя. Попробовать без регистрации: https://dslkit.app. Расскажите, какой нотации или проверки не хватает.

### Article outline: "How to stop moving arrows in draw.io: IDEF0 and BPMN as code"

1. The pain: a process changes, forty arrows have to be moved by hand, the diagram and the text drift apart.
2. The idea: a diagram is text; text is versioned, compared and reviewed like code.
3. A small IDEF0 example in text, and the same diagram drawn (screenshot).
4. The same for BPMN and DFD; what the rule checks catch (an unconnected block, a missing control).
5. Honest comparison with draw.io, PlantUML and Mermaid (link to /compare.html); when draw.io is still the better choice.
6. Export to draw.io for the cases where hand layout is needed.
7. Limits of the beta and what is next; a link to the editor and the repository.

## What not to do in launches

- Do not post the same text in many communities at once, and do not ask friends to upvote in bulk.
- Do not claim features that are not there (no payments, no team plans, no comparison numbers you cannot show).
- Do not post anywhere without reading its rules first.
