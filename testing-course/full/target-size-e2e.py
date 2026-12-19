"""Click targets of at least 24 x 24 px (WCAG 2.5.8): every public page, RU and EN, desktop and 200% zoom (683 px wide).

Links inside a sentence are exempt, as in the standard. Fails (exit 1) when a target is smaller. Writes target-size-e2e.json to E2E_OUT.
Needs the site on :5173 (or the address in the first argument).
"""
import json
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright
from e2e_env import OUT, launch

base = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5173"
SITE = Path(__file__).resolve().parents[2] / "site"
PAGES = sorted(str(f.relative_to(SITE)).replace("\\", "/") for pattern in ("*.html", "app/*.html", "en/*.html", "en/app/*.html") for f in SITE.glob(pattern))
SMALL = """() => [...document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button]')]
  .filter((e) => {
    const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
    if (r.width <= 2 || r.height === 0 || cs.visibility === 'hidden' || e.disabled) return false;
    if (e.tagName === 'A' && cs.display === 'inline' && [...e.parentElement.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return false;
    return r.width < 24 || r.height < 24;
  })
  .map((e) => { const r = e.getBoundingClientRect(); return e.tagName + '.' + String(e.className).slice(0, 30) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height); })"""
INIT = "(() => { try { localStorage.setItem('dslkit.tour-done', 'true'); } catch (e) { /* storage unavailable */ } })()"
results = []
with sync_playwright() as p:
    b = launch(p)
    for width in (1366, 683):
        ctx = b.new_context(viewport={"width": width, "height": 800})
        ctx.add_init_script(INIT)
        for path in PAGES:
            for attempt in (1, 2):  # a headless browser sometimes crashes on a page: one more try
                page = ctx.new_page()
                try:
                    page.goto(f"{base}/{path}", wait_until="load")
                    page.wait_for_timeout(300)
                    found = page.evaluate(SMALL)
                    break
                except Exception:
                    if attempt == 2:
                        raise
                finally:
                    page.close()
            results.append({"id": f"TS-{width}-{path}", "kind": "target-size", "title": f"{path} at {width} px: every target is at least 24 x 24", "status": "Failed" if found else "Passed", "note": "; ".join(found)})
        ctx.close()
    b.close()
json.dump({"results": results}, open(OUT / "target-size-e2e.json", "w", encoding="utf8"), ensure_ascii=False, indent=2)
failed = [r for r in results if r["status"] != "Passed"]
for r in failed:
    print(r["status"], r["id"], r["note"])
print(f"{len(results) - len(failed)} of {len(results)} passed")
sys.exit(1 if failed else 0)
