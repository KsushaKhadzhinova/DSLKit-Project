"""Layout check at the real viewport sizes: no horizontal scroll of the page, no clipped toolbar, My projects reachable; lists the remaining scroll containers. The editor matrix covers 13 viewports, device scales, page zoom 50-200 percent, rotation without reload, Russian and English. The editor matrix covers 14 viewports, device scales, page zoom 50-200 percent, rotation without reload, Russian and English."""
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
  const clipped = bar ? [...bar.querySelectorAll(':scope > *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && getComputedStyle(e).display !== 'none' && r.right > innerWidth + 1; }).length : 0;
  return { page: root.scrollWidth - root.clientWidth, body: document.body.scrollWidth - document.body.clientWidth, found, clipped };
}"""
MATRIX = (
    [(w, h, 1, 1, w < 800 or h < 500) for w, h in [(568, 320), (600, 960), (720, 720), (800, 400), (844, 390), (960, 850), (1280, 800), (1920, 920), (2880, 1620), (3440, 1440)]]
    + [(2880, 1620, scale, 1, False) for scale in (1.25, 1.5, 2)]
    + [(1280, 800, 1, zoom, False) for zoom in (0.5, 0.75, 1.25, 1.5, 2)]
)
ACTIONS = [
    '[data-action="save"]', '.editor-toolbar__projects', '.editor-toolbar .button--run', '[data-action="undo"]', '[data-action="redo"]',
    '[data-action="zoom-in"]', '[data-action="zoom-out"]', '[data-action="zoom-fit"]', '[data-action="check"]', '[data-action="format"]',
    '[data-action="layout"]', '[data-action="share"]', '[data-action="theme"]', '[data-export="svg"]', '[data-export="png"]', '[data-proxy="templates"]',
    '.board-tools__add', '[data-view="code"]', '[data-view="canvas"]', '[data-view="both"]',
]
CHECK = """(actions) => {
  const out = [];
  const vw = innerWidth, vh = innerHeight, root = document.documentElement;
  if (root.scrollWidth > root.clientWidth + 1 || document.body.scrollWidth > document.body.clientWidth + 1) out.push('the page scrolls sideways');
  const name = (e) => String(typeof e.className === 'string' ? e.className : e.tagName).split(' ')[0] || e.tagName;
  const shown = (e) => { const c = getComputedStyle(e); const r = e.getBoundingClientRect(); return c.display !== 'none' && c.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
  document.querySelectorAll('.editor-toolbar :is(a, button, summary), .editor-bottom-nav button').forEach((e) => {
    if (e.closest('details:not([open]) > :not(summary)') || !shown(e)) return;
    const r = e.getBoundingClientRect();
    if (r.left < -1 || r.right > vw + 1 || r.top < -1 || r.bottom > vh + 1) out.push('clipped control ' + name(e) + ' ' + Math.round(r.left) + '..' + Math.round(r.right) + 'x' + Math.round(r.top) + '..' + Math.round(r.bottom));
  });
  const lost = [];
  for (const sel of actions) {
    if (sel === '[data-view="both"]' && vw < 576) continue;
    document.querySelectorAll('details[open]').forEach((d) => d.removeAttribute('open'));
    const all = [...document.querySelectorAll(sel)].filter((n) => !n.closest('[hidden]'));
    if (!all.length) { lost.push(sel + ' (missing)'); continue; }
    const openFor = (n) => { let d = n.closest('details'); while (d) { d.open = true; d = d.parentElement && d.parentElement.closest('details'); } };
    let e = all.find((n) => !n.closest('details') && shown(n));
    if (!e) { for (const n of all) { openFor(n); if (shown(n)) { e = n; break; } document.querySelectorAll('details[open]').forEach((d) => d.removeAttribute('open')); } }
    if (!e) { lost.push(sel + ' (hidden)'); continue; }
    e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const r = e.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!hit || !(e === hit || e.contains(hit) || hit.contains(e))) lost.push(sel + ' (covered by ' + (hit ? name(hit) : 'nothing') + ')');
    else if (r.left < -1 || r.right > vw + 1) lost.push(sel + ' (outside)');
  }
  if (lost.length) out.push('unreachable: ' + lost.join(', '));
  document.querySelectorAll('details[open]').forEach((d) => d.removeAttribute('open'));
  return out;
}"""
POP = """() => {
  const out = [];
  const vw = innerWidth, vh = innerHeight;
  const pop = document.querySelector('.board-tools__pop');
  if (!pop || pop.hidden) return ['the add-element popup is not shown'];
  pop.scrollIntoView({ block: 'nearest' });
  const r = pop.getBoundingClientRect();
  if (r.left < -1 || r.right > vw + 1) out.push('the add-element popup leaves the viewport sideways');
  if (r.top < -1 || (r.bottom > vh + 1 && r.height <= vh)) out.push('the add-element popup leaves the viewport vertically');
  const docked = pop.closest('.editor-menu__panel');
  const panel = document.querySelector('#editor-panel');
  const code = panel.getBoundingClientRect();
  const apart = r.right <= code.left || r.left >= code.right || r.bottom <= code.top || r.top >= code.bottom;
  if (!docked && !apart && getComputedStyle(panel).display !== 'none') out.push('the add-element popup overlaps the code panel');
  if (docked) {
    const p = docked.getBoundingClientRect();
    if (r.left < p.left - 1 || r.right > p.right + 1) out.push('the add-element popup is wider than its menu');
  }
  const item = pop.querySelector('.palette__item');
  if (item) {
    item.scrollIntoView({ block: 'nearest' });
    const ir = item.getBoundingClientRect();
    const hit = document.elementFromPoint(ir.left + ir.width / 2, ir.top + ir.height / 2);
    if (!hit || !(item === hit || item.contains(hit))) out.push('the first popup item is not reachable');
  }
  return out;
}"""
CLOSE = "() => document.querySelectorAll('details[open]').forEach((d) => d.removeAttribute('open'))"


def editor_checks(page):
    found = list(page.evaluate(CHECK, ACTIONS))
    page.evaluate(CLOSE)
    page.locator("details.editor-menu:not(.editor-menu--export) > summary").click()
    page.locator(".board-tools__add").click()
    found += page.evaluate(POP)
    page.keyboard.press("Escape")
    if page.locator(".board-tools__pop").is_visible():
        found.append("Escape does not close the add-element popup")
    page.evaluate(CLOSE)
    return found


failures = []
with sync_playwright() as p:
    b = launch(p)
    for w, h, touch in SIZES:
        ctx = b.new_context(viewport={"width": w, "height": h}, has_touch=touch, is_mobile=touch and w < 800)
        ctx.add_init_script('localStorage.setItem("dslkit.tour-done","true"); `dashboard templates docs expert decision`.split(` `).forEach((n) => localStorage.setItem(`dslkit.tour-done-` + n, `true`))')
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
        ctx.close()
    for lang, path in (("ru", "/app/editor.html"), ("en", "/en/app/editor.html")):
        for w, h, scale, zoom, touch in MATRIX:
            vw, vh = round(w / zoom), round(h / zoom)
            tag = f"{lang} {w}x{h}@{scale}" + (f" zoom{round(zoom * 100)}" if zoom != 1 else "")
            ctx = b.new_context(viewport={"width": vw, "height": vh}, device_scale_factor=scale * zoom, has_touch=touch, is_mobile=touch and vw < 800)
            ctx.add_init_script('localStorage.setItem("dslkit.tour-done","true"); `dashboard templates docs expert decision`.split(` `).forEach((n) => localStorage.setItem(`dslkit.tour-done-` + n, `true`))')
            page = ctx.new_page()
            page.goto(base + path + "?template=c4")
            page.wait_for_timeout(500)
            failures += [f"{tag}: {m}" for m in editor_checks(page)]
            if zoom == 1 and scale == 1:
                page.set_viewport_size({"width": vh, "height": vw})
                page.wait_for_timeout(500)
                failures += [f"{tag} rotated to {vh}x{vw}: {m}" for m in editor_checks(page)]
                page.set_viewport_size({"width": vw, "height": vh})
                page.wait_for_timeout(500)
                failures += [f"{tag} rotated back: {m}" for m in editor_checks(page)]
            ctx.close()
    b.close()
print("\n".join(failures) or "ok")
sys.exit(1 if failures else 0)
