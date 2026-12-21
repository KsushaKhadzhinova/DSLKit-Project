"""CSP check in chromium, firefox and webkit: every page of site/ under the policy of tools/csp.js, in Report-Only and in enforce mode,
with and without the analytics consent. https://dslkit.app is served from the local static server (node tools/serve.js site 5173), so the
tag of the analytics (it loads only on that origin) really runs. Violations come from the securitypolicyviolation event.

Usage: python testing-course/full/csp-e2e.py [local-base] [browsers]   e.g. http://localhost:5173 chromium,firefox,webkit
Writes csp-e2e-<browsers>.json (E2E_OUT) and exits 1 when any violation is found.
"""
import json
import os
import subprocess
import sys
from pathlib import Path
from urllib.request import urlopen
from playwright.sync_api import sync_playwright
from e2e_env import OUT

ROOT = Path(__file__).parents[2]
local = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:5173"
engines = (sys.argv[2] if len(sys.argv) > 2 else "chromium,firefox,webkit").split(",")
POLICY = subprocess.run(["node", "-e", "import('./tools/csp.js').then(m=>console.log(m.buildCsp()))"], cwd=ROOT, capture_output=True, text=True, check=True).stdout.strip()
PAGES = sorted("/" + p.relative_to(ROOT / "site").as_posix() for p in (ROOT / "site").rglob("*.html"))
PAGES = ["/"] + [p for p in PAGES if p != "/index.html"]
PAGES += ["/app/editor.html?template=idef0&tl=en", "/en/app/editor.html?template=idef0"]
KEY = ["/", "/en/", "/app/editor.html?template=idef0&tl=en", "/app/dashboard.html", "/app/docs.html", "/app/expert.html", "/app/decision.html", "/en/app/editor.html?template=idef0"]  # Report-Only: the key pages; enforce: all of them
# The editor opens a page with a query: the tag stays away there by design, so the consent run uses only the clean address too.
WATCH = "(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.effectiveDirective + ' ' + (e.blockedURI || 'inline') + ' ' + e.sourceFile + ':' + e.lineNumber + ' ' + e.disposition)); })()"
SEED = """(() => { try { localStorage.setItem('dslkit.tour-done', 'true'); `dashboard templates docs expert decision`.split(` `).forEach((n) => localStorage.setItem(`dslkit.tour-done-` + n, `true`));
  if (%s) localStorage.setItem('dslkit.analytics-consent', 'granted'); } catch (e) {} })()"""
TYPES = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".json": "application/json"}


def serve(route, header):
    url = route.request.url.replace("https://dslkit.app", local)
    try:
        body = urlopen(url).read()
    except Exception:  # noqa: BLE001
        route.fulfill(status=404, body="")
        return
    path = url.split("?")[0]
    kind = TYPES.get(Path(path).suffix, "text/html" if path.endswith("/") else "application/octet-stream")
    route.fulfill(status=200, body=body, headers={"content-type": kind, header: POLICY})


RETRY = {}  # CSP_RETRY=<earlier json>: run again only the pages that failed to load there (a loaded machine times out)
if os.environ.get("CSP_RETRY"):
    for r in json.load(open(os.environ["CSP_RETRY"], encoding="utf8"))["violations"]:
        if all(v.startswith("ERROR") for v in r["violations"]):
            RETRY.setdefault((r["engine"], r["mode"], r["consent"]), []).append(r["page"])
report = []
with sync_playwright() as p:
    for engine in engines:
        browser = getattr(p, engine).launch()
        for mode, header in (("report-only", "content-security-policy-report-only"), ("enforce", "content-security-policy")):
            for consent in ((True,) if os.environ.get("CSP_CONSENT_ONLY") else (False, True)):
                ctx = browser.new_context(viewport={"width": 1366, "height": 800})
                ctx.add_init_script(WATCH)
                ctx.add_init_script(SEED % ("true" if consent else "false"))
                ctx.route("https://dslkit.app/**", (lambda hd: lambda r, _q=None: serve(r, hd))(header))
                for path in (RETRY.get((engine, mode, consent)) if RETRY else (PAGES if mode == "enforce" else KEY)) or []:
                    page = ctx.new_page()
                    page.set_default_timeout(25000)
                    try:
                        page.goto("https://dslkit.app" + path, wait_until="domcontentloaded")
                        page.wait_for_timeout(1500)
                        if "editor" in path:
                            page.locator("[data-export='svg']").first.evaluate("e => e.click()") if page.locator("[data-export='svg']").count() else None
                            page.wait_for_timeout(400)
                        found = page.evaluate("window.__csp || []")
                        gtm = page.evaluate("!!document.querySelector('script[src*=googletagmanager]')")
                    except Exception as e:  # noqa: BLE001
                        found, gtm = ["ERROR " + str(e).splitlines()[0][:200]], False
                    report.append({"engine": engine, "mode": mode, "consent": consent, "page": path, "gtm_tag": gtm, "violations": found})
                    print(engine, mode, consent, path, len(found), flush=True)
                    page.close()
                ctx.close()
        browser.close()
bad = [r for r in report if r["violations"]]
OUT.joinpath("csp-e2e-" + "-".join(engines) + ".json").write_text(json.dumps({"policy": POLICY, "runs": len(report), "violations": bad}, indent=2, ensure_ascii=False), encoding="utf-8")
print(f"{len(report)} page loads, {len(bad)} with violations; GTM tag inserted in {sum(r['gtm_tag'] for r in report)}")
for r in bad[:40]:
    print(r["engine"], r["mode"], "consent" if r["consent"] else "no-consent", r["page"], r["violations"])
sys.exit(1 if bad else 0)

