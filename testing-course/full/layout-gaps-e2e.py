"""T110 test plan, group "layout and names": RS-01, AC-02. Writes layout-gaps-e2e.json. Needs the site on :5173 (or the address in argv[1]).
RS-01  no horizontal scroll on 240, 280, 320, 390 and 768 px on every page of the application (and the public pages), in both languages;
AC-02  every button, link, field, list and summary on the pages and in the opened menus has an accessible name."""
import json
import sys
from playwright.sync_api import sync_playwright
from e2e_env import OUT, launch

base = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5173"
results = []

SIGN_IN = """() => { try { localStorage.setItem('dslkit.tour-done', 'true'); `dashboard templates docs expert decision`.split(` `).forEach((n) => localStorage.setItem(`dslkit.tour-done-` + n, `true`));
    if (localStorage.getItem('dslkit.accounts') === null) {
    localStorage.setItem('dslkit.accounts', JSON.stringify([{ id: 'e2e0000000000001', name: 'Test User', email: 'e2e@example.com', salt: '00', hash: '00', iterations: 1, role: 'user' }]));
    localStorage.setItem('dslkit.session', JSON.stringify({ userId: 'e2e0000000000001' }));
    localStorage.setItem('dslkit.seeded.e2e0000000000001', 'true'); } } catch (e) { /* storage unavailable */ } }"""

APP_PAGES = ["dashboard", "editor", "decision", "expert", "welcome", "settings", "docs"]
PUBLIC_PAGES = ["/", "/en/", "/pricing.html", "/privacy.html"]
WIDTHS = [240, 280, 320, 390, 768]

# The widest thing of the page that sticks out of the window, for the message.
SCROLL = """() => {
  const w = document.documentElement.clientWidth;
  const out = [...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > w + 1 && getComputedStyle(e).position !== 'fixed' && !e.closest('[hidden], .sr-only, [aria-hidden=true]'); });
  const own = (e) => { for (let p = e.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden') return true; } return false; };
  const wide = out.filter((e) => !own(e)).slice(0, 2).map((e) => e.tagName.toLowerCase() + '.' + String(e.className).split(' ')[0]);
  return { scroll: document.documentElement.scrollWidth, width: w, wide };
}"""

# A rough accessible name: aria-labelledby, aria-label, the label of a field, the content, the title, the alt of an image inside.
NAMES = """() => {
  const text = (e) => (e.textContent || '').replace(/\\s+/g, ' ').trim();
  const nameOf = (e) => {
    const by = e.getAttribute('aria-labelledby');
    if (by) { const t = by.split(/\\s+/).map((id) => { const n = document.getElementById(id); return n ? text(n) : ''; }).join(' ').trim(); if (t) return t; }
    const aria = (e.getAttribute('aria-label') || '').trim();
    if (aria) return aria;
    if (e.labels && e.labels.length) { const t = [...e.labels].map(text).join(' ').trim(); if (t) return t; }
    if (e.matches('input[type=button], input[type=submit], input[type=reset]') && e.value) return e.value;
    if (e.tagName === 'SELECT' || e.tagName === 'INPUT' || e.tagName === 'TEXTAREA') return (e.getAttribute('title') || e.getAttribute('placeholder') || '').trim();
    const t = text(e);
    if (t) return t;
    const img = e.querySelector('img[alt], svg title, [aria-label]');
    if (img) return (img.getAttribute('alt') || img.getAttribute('aria-label') || text(img)).trim();
    return (e.getAttribute('title') || '').trim();
  };
  const visible = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[aria-hidden=true]');
  const selector = 'button, [role=button], a[href], input:not([type=hidden]), select, textarea, summary, [role=tab], [role=menuitem], [role=checkbox], [role=switch]';
  return [...document.querySelectorAll(selector)].filter(visible).filter((e) => !nameOf(e)).map((e) => e.tagName.toLowerCase() + (e.className ? '.' + String(e.className).split(' ')[0] : '') + (e.getAttribute('data-action') ? '[' + e.getAttribute('data-action') + ']' : ''));
}"""


def check(id_, title, fn):
    try:
        fn()
        results.append({"id": id_, "kind": "layout-gaps", "title": title, "status": "Passed", "note": ""})
    except Exception as e:  # noqa: BLE001
        results.append({"id": id_, "kind": "layout-gaps", "title": title, "status": "Failed", "note": " ".join(str(e).splitlines()[:5])[:500]})


def yes(v, msg):
    if not v:
        raise AssertionError(msg)


with sync_playwright() as p:
    b = launch(p)
    ctx = b.new_context(viewport={"width": 1366, "height": 800}, locale="ru-RU")
    ctx.add_init_script("(" + SIGN_IN + ")()")
    pg = ctx.new_page()
    pg.set_default_timeout(45000)

    def open_page(url):
        pg.goto(base + url, wait_until="domcontentloaded")
        pg.wait_for_timeout(500)

    def no_scroll():
        bad = []
        urls = [f"/app/{name}.html" for name in APP_PAGES] + PUBLIC_PAGES
        for width in WIDTHS:
            pg.set_viewport_size({"width": width, "height": 700 if width < 768 else 1024})
            for url in urls:
                open_page(url)
                r = pg.evaluate(SCROLL)
                if r["scroll"] > r["width"]:
                    bad.append(f"{width}px {url}: {r['scroll']} > {r['width']} ({', '.join(r['wide'])})")
        yes(not bad, f"горизонтальная прокрутка ({len(bad)}): " + "; ".join(bad[:4]))

    check("RS-01", "Нет горизонтальной прокрутки на 240, 280, 320, 390 и 768 px на страницах приложения и публичных страницах", no_scroll)

    def names():
        bad = []
        pg.set_viewport_size({"width": 1366, "height": 800})
        open_page("/app/editor.html?template=idef0")
        pg.evaluate("document.querySelectorAll('details').forEach((d) => { d.open = true; })")
        pg.click('[data-action="save"]')
        pg.wait_for_timeout(400)
        for url in [f"/app/{name}.html" for name in APP_PAGES] + ["/app/editor.html?template=bpmn", "/app/login.html", "/app/register.html"] + PUBLIC_PAGES:
            open_page(url)
            pg.evaluate("document.querySelectorAll('details').forEach((d) => { d.open = true; })")
            for item in pg.evaluate(NAMES):
                bad.append(f"{url}: {item}")
        # The menus that open on a click: the menu of a project card and the panels of the editor.
        open_page("/app/dashboard.html")
        menu = pg.locator(".project-list__item[data-project] .project-card__menu")
        if menu.count():
            menu.first.click()
            pg.wait_for_timeout(200)
            bad += [f"меню проекта: {item}" for item in pg.evaluate(NAMES)]
        open_page("/app/editor.html?template=bpmn")
        for opener in ("[data-auto-open]", "[data-clarify-open]"):
            pg.evaluate(f"document.querySelector('{opener}').click()")
            pg.wait_for_timeout(300)
            bad += [f"{opener}: {item}" for item in pg.evaluate(NAMES)]
            pg.keyboard.press("Escape")
        yes(not bad, f"элементы без доступного имени ({len(bad)}): " + "; ".join(sorted(set(bad))[:6]))

    check("AC-02", "У всех кнопок, ссылок, полей и сводок на страницах и в открытых меню есть доступное имя", names)
    b.close()

json.dump({"results": results}, open(OUT / "layout-gaps-e2e.json", "w", encoding="utf8"), ensure_ascii=False, indent=2)
for r in results:
    print(r["id"], r["status"], r["title"], r["note"])
sys.exit(0 if all(r["status"] == "Passed" for r in results) else 1)
