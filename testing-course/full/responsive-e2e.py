"""Layout check at the real viewport sizes: no horizontal scroll of the page, no clipped toolbar, My projects reachable; lists the remaining scroll containers."""
import sys
from playwright.sync_api import sync_playwright
from e2e_env import launch

base = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5173"
SIZES = [(390, 844, True), (768, 1024, True), (844, 390, True), (960, 850, False), (1280, 800, False), (1920, 920, False)]
PAGES = {"home": "/index.html", "editor": "/app/editor.html", "projects": "/app/dashboard.html", "docs": "/app/docs.html"}
GENUINE = {"canvas__remote", "editor-panel", "file-tree", "app-nav", "filter"}
JS = """() => {
  const root = document.documentElement;
  const found = [];
  for (const e of document.querySelectorAll('body *')) {
    if (e.closest('details:not([open])')) continue;
    const c = getComputedStyle(e);
    if (c.display === 'none' || c.visibility === 'hidden') continue;
    const x = /(auto|scroll)/.test(c.overflowX) && e.scrollWidth > e.clientWidth + 1;
    const y = /(auto|scroll)/.test(c.overflowY) && e.scrollHeight > e.clientHeight + 1;
    if (x || y) found.push(String(e.className).split(' ')[0] || e.tagName);
  }
  const bar = document.querySelector('.editor-toolbar__row');
  const clipped = bar ? [...bar.querySelectorAll(':scope > *, .board-tools > *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && getComputedStyle(e).display !== 'none' && r.right > innerWidth + 1; }).length : 0;
  return { page: root.scrollWidth - root.clientWidth, body: document.body.scrollWidth - document.body.clientWidth, found, clipped };
}"""
failures = []
with sync_playwright() as p:
    b = launch(p)
    for w, h, touch in SIZES:
        ctx = b.new_context(viewport={"width": w, "height": h}, has_touch=touch, is_mobile=touch and w < 800)
        ctx.add_init_script('localStorage.setItem("dslkit.tour-done","true")')
        page = ctx.new_page()
        page.goto(base + "/app/register.html")
        page.fill("#name", "Layout Tester")
        page.fill("#email", f"layout{w}@example.com")
        page.fill("#password", "Zq7-layout-check-91")
        page.fill("#confirm", "Zq7-layout-check-91")
        page.click("#auth-form [type=submit]")
        page.wait_for_url("**/app/welcome.html")
        for name, path in PAGES.items():
            page.goto(base + path)
            page.wait_for_timeout(400)
            r = page.evaluate(JS)
            extra = sorted(set(r["found"]) - GENUINE)
            print(w, h, name, "scroll containers:", len(r["found"]), sorted(set(r["found"])))
            if r["page"] > 0 or r["body"] > 0:
                failures.append(f"{w}x{h} {name}: page scrolls sideways by {r['page']}px")
            if r["clipped"]:
                failures.append(f"{w}x{h} {name}: {r['clipped']} toolbar controls are clipped")
            if extra:
                failures.append(f"{w}x{h} {name}: unexpected scroll containers {extra}")
        page.goto(base + "/app/editor.html")
        page.wait_for_timeout(300)
        link = page.locator(".editor-toolbar__projects")
        if not link.is_visible():
            failures.append(f"{w}x{h}: My projects link is not visible")
        else:
            link.click()
            page.wait_for_url("**/dashboard.html")
            page.go_back()
            page.wait_for_url("**/editor.html**")
        page.goto(base + "/app/editor.html?template=c4")
        page.wait_for_timeout(500)
        page.locator("summary.editor-menu__summary[aria-label]").first.click()
        page.locator(".board-tools__add").click()
        pop = page.locator(".board-tools__pop")
        box = pop.bounding_box()
        bar = page.locator(".editor-toolbar").bounding_box()
        if not box:
            failures.append(f"{w}x{h}: the add-element popup is not shown")
        else:
            if box["x"] < -1 or box["x"] + box["width"] > w + 1:
                failures.append(f"{w}x{h}: the add-element popup leaves the viewport sideways")
            if box["y"] < bar["y"] + bar["height"] - 1:
                failures.append(f"{w}x{h}: the add-element popup covers the toolbar")
        page.keyboard.press("Escape")
        if pop.is_visible():
            failures.append(f"{w}x{h}: Escape does not close the add-element popup")
        ctx.close()
    b.close()
print("\n".join(failures) or "ok")
sys.exit(1 if failures else 0)
