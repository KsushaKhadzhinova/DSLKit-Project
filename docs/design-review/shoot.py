"""Screenshots of every page of a site folder plus layout facts. Usage: shoot.py SITE_DIR OUT_DIR [PORT]"""
import json
import subprocess
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[2]
site, out, port = Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve(), sys.argv[3] if len(sys.argv) > 3 else "5391"
out.mkdir(parents=True, exist_ok=True)
pages = sorted(p.relative_to(site).as_posix() for p in site.rglob("*.html") if p.relative_to(site).parts[0] != "design")
FACTS = """() => {
  const w = document.documentElement.clientWidth;
  const h = [...document.querySelectorAll('.button')].filter(e => e.offsetParent).map(e => Math.round(e.getBoundingClientRect().height));
  const wide = [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > w + 1 && e.offsetParent).slice(0, 3).map(e => e.tagName + '.' + e.className);
  const covered = [...document.querySelectorAll('main :is(button, input, a.button)')].filter(e => {
    const r = e.getBoundingClientRect();
    if (!r.width || r.top < 0 || r.bottom > innerHeight) return false;
    const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return top && top.closest('header a');
  }).map(e => e.id || e.className);
  return { scroll: document.documentElement.scrollWidth - w, wide, buttons: [...new Set(h)].sort((a, b) => a - b), covered };
}"""
server = subprocess.Popen(["node", str(root / "tools/serve.js"), str(site), port], stdout=subprocess.DEVNULL)
facts = {}
try:
    time.sleep(1.5)
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge")
        for theme in ("light", "dark"):
            for width in (320, 360, 768, 1280, 1920):
                context = browser.new_context(viewport={"width": width, "height": 800}, color_scheme=theme, reduced_motion="reduce", service_workers="block")
                page = context.new_page()
                for name in pages:
                    page.goto(f"http://localhost:{port}/{name}", wait_until="load")
                    page.wait_for_timeout(150)
                    key = f"{name[:-5].replace('/', '_')}-{theme}-{width}"
                    facts[key] = page.evaluate(FACTS)
                    if width != 320:
                        page.screenshot(path=out / f"{key}.jpg", type="jpeg", quality=55)
                context.close()
        browser.close()
finally:
    server.terminate()
(out / "facts.json").write_text(json.dumps(facts, indent=1), encoding="utf-8")
bad = {k: v for k, v in facts.items() if v["scroll"] > 0 or v["covered"]}
print(len(facts), "checked;", len(bad), "with horizontal scroll or covered controls")
for k, v in list(bad.items())[:40]:
    print(k, v["scroll"], v["wide"], v["covered"])
