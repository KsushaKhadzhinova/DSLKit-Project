"""Layout audit at 320x568, 390x844, 667x375, 960x700 and 1440x900: the work section of Decisions is on the first screen, the header block is slim,
the menu can be reached, the editor keeps room for the canvas, nothing is smaller than 14 px, the documentation buttons keep a word in one line."""
import sys
from playwright.sync_api import sync_playwright
from e2e_env import launch

base = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5173"
SIZES = [(320, 568), (390, 844), (667, 375), (960, 700), (1440, 900)]
JS = """() => {
  const top = (s) => { const e = document.querySelector(s); return e ? Math.round(e.getBoundingClientRect().top + scrollY) : null; };
  const bottom = (s) => { const e = document.querySelector(s); return e ? Math.round(e.getBoundingClientRect().bottom + scrollY) : null; };
  const nav = document.querySelector('.app-nav__list');
  const small = [...document.querySelectorAll('body *')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && e.getBoundingClientRect().width > 0 && parseFloat(getComputedStyle(e).fontSize) < 14 && !e.closest('svg')).map((e) => e.className || e.tagName);
  return { setup: top('.decision__setup'), headBottom: Math.max(bottom('.app-nav'), bottom('.app-nav__quota')), h1: document.querySelector('main h1') && document.querySelector('main h1').getBoundingClientRect().height, which: document.querySelectorAll('.which').length, navFit: nav ? nav.parentElement.scrollWidth <= nav.parentElement.clientWidth + 1 || /(auto|scroll)/.test(getComputedStyle(nav.parentElement).overflowX) : true, small };
}"""
bad = []
with sync_playwright() as p:
    b = launch(p)
    for w, h in SIZES:
        page = b.new_page(viewport={"width": w, "height": h})
        page.add_init_script("localStorage.setItem('dslkit.tour-done','1')")
        page.goto(base + "/app/decision.html")
        r = page.evaluate(JS)
        print(w, h, "decision", r)
        if r["setup"] is None or r["setup"] > h * 0.6:
            bad.append(f"{w}x{h}: the task section starts at {r['setup']}")
        if not r["h1"] or r["h1"] < 8:
            bad.append(f"{w}x{h}: Decisions has no visible title")
        if r["which"]:
            bad.append(f"{w}x{h}: the block 'what to choose' is repeated in Decisions")
        if not r["navFit"]:
            bad.append(f"{w}x{h}: the menu does not fit and does not scroll")
        if r["small"]:
            bad.append(f"{w}x{h}: text under 14 px {r['small'][:3]}")
        if 576 <= w < 1024 and h > 500 and r["headBottom"] > h * 0.25:
            bad.append(f"{w}x{h}: the header block takes {r['headBottom']} px")
        page.goto(base + "/app/expert.html")
        r = page.evaluate(JS)
        if r["which"] != 1:
            bad.append(f"{w}x{h}: Expert must keep one 'what to choose' block")
        page.goto(base + "/app/docs.html")
        wrap = page.evaluate("() => [...document.querySelectorAll('.docs__kinds .button')].filter((e) => e.getBoundingClientRect().width && e.scrollHeight > e.clientHeight + 1).length")
        if wrap:
            bad.append(f"{w}x{h}: a documentation button wraps its word")
        page.goto(base + "/app/editor.html")
        page.wait_for_timeout(500)
        panel = page.evaluate("() => { const e = document.querySelector('.editor-panel'); return e ? e.getBoundingClientRect().height : 0; }")
        print(w, h, "editor panel", panel)
        if (w, h) == (667, 375) and panel < 230:
            bad.append(f"{w}x{h}: the editor work area is {panel} px")
        page.close()
    b.close()
if bad:
    print("FAIL")
    print("\n".join(bad))
    sys.exit(1)
print("OK")
