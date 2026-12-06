"""Design audit of the real pages: screenshots at 375, 820 and 1440 px in both themes, and the computed styles of the controls
against the scale of docs/project/DESIGN-TOKENS.md. Usage: python design-audit.py [base url] [folder for the screenshots]."""
import json
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright
from e2e_env import launch

base = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5173"
shots = Path(sys.argv[2]) if len(sys.argv) > 2 else Path("design-audit")
shots.mkdir(parents=True, exist_ok=True)
PAGES = {"home": "/index.html", "projects": "/app/dashboard.html", "editor": "/app/editor.html", "docs": "/app/docs.html", "settings": "/app/settings.html"}
WIDTHS = {"375": (375, 800), "820": (820, 1100), "1440": (1440, 900)}
if len(sys.argv) > 3: WIDTHS = {k: v for k, v in WIDTHS.items() if k in sys.argv[3].split(',')}
TYPE_SCALE = {13, 14, 16, 20, 26, 33, 42}
AUDIT = """() => {
  const visible = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const size = new Map(); const fam = new Set(); const buttons = [];
  for (const e of document.querySelectorAll('body *')) {
    if (!visible(e)) continue;
    const s = getComputedStyle(e);
    if ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) {
      size.set(s.fontSize, (size.get(s.fontSize) || 0) + 1);
      fam.add(s.fontFamily.split(',')[0].replaceAll('"', '').trim());
    }
    if (e.matches('.button, button, select, input:not([type=checkbox]):not([type=radio]):not([type=hidden])')) {
      buttons.push({ cls: e.className.toString().split(' ').filter((c) => c.startsWith('button')).join(' ') || e.tagName.toLowerCase(), who: e.tagName.toLowerCase() + '.' + e.className.toString().split(' ')[0] + ':' + (e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 18), h: Math.round(e.getBoundingClientRect().height), bg: s.backgroundColor, fs: s.fontSize });
    }
  }
  return { sizes: Object.fromEntries(size), families: [...fam], buttons, primary: [...document.querySelectorAll('.button--primary')].filter(visible).length, odd: buttons.filter((x) => ![34, 44, 55].includes(x.h) && !x.who.includes('docs__link')).map((x) => x.h + ' ' + x.who), bigtext: [...document.querySelectorAll('body *')].filter((e) => visible(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && !['13px','14px','16px','20px','26px','33px','42px'].includes(getComputedStyle(e).fontSize) && !e.closest('svg, .visually-hidden')).map((e) => getComputedStyle(e).fontSize + ' ' + e.tagName + '.' + e.className.toString().split(' ')[0]).slice(0, 12) };
}"""
report = {}
with sync_playwright() as p:
    b = launch(p)
    for width, (w, h) in WIDTHS.items():
        ctx = b.new_context(viewport={"width": w, "height": h})
        page = ctx.new_page()
        for name, path in PAGES.items():
            for theme in ("light", "dark"):
                page.goto(base + path)
                page.wait_for_timeout(500)
                page.evaluate("t => { document.documentElement.dataset.theme = t; }", theme)
                page.wait_for_timeout(200)
                page.screenshot(path=str(shots / f"{name}-{width}-{theme}.png"), full_page=(name != "editor"))
                if theme == "light":
                    data = page.evaluate(AUDIT)
                    off = {k: v for k, v in data["sizes"].items() if round(float(k[:-2])) not in TYPE_SCALE}
                    heights = sorted({x["h"] for x in data["buttons"]})
                    report[f"{name}-{width}"] = {"off_scale_sizes": off, "families": data["families"], "control_heights": heights, "primary_buttons": data["primary"], "odd": data["odd"], "bigtext": data["bigtext"]}
        ctx.close()
    b.close()
print(json.dumps(report, indent=1, ensure_ascii=False))
