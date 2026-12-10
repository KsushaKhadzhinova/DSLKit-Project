"""Every palette button of every notation on the bundled templates (RU and EN): the element appears, is selectable, movable, deletable and survives save and reload. Writes palette-all-e2e.json. Needs the site on :5173 (or the address given)."""
import json
import re
import sys
from playwright.sync_api import sync_playwright
from e2e_env import OUT, launch

base = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5173"
only = sys.argv[2].split(",") if len(sys.argv) > 2 else None
langs = ["en", "ru"]
INIT = """() => { try { localStorage.setItem('dslkit.tour-done', 'true'); `dashboard templates docs expert decision`.split(` `).forEach((n) => localStorage.setItem(`dslkit.tour-done-` + n, `true`)); if (localStorage.getItem('dslkit.accounts') === null) {
  localStorage.setItem('dslkit.accounts', JSON.stringify([{ id: 'e2e0000000000001', name: 'Test User', email: 'e2e@example.com', salt: '00', hash: '00', iterations: 1, role: 'user' }]));
  localStorage.setItem('dslkit.session', JSON.stringify({ userId: 'e2e0000000000001' }));
  localStorage.setItem('dslkit.seeded.e2e0000000000001', 'true'); } } catch (e) {} }"""
NOTATIONS = ["idef0", "idef1", "idef1x", "idef3", "idef4", "idef5", "dfd", "erd", "bpmn", "petri", "gost", "graph", "dag", "uml-class", "uml-object",
             "uml-component", "uml-composite", "uml-deployment", "uml-package", "uml-profile", "uml-usecase", "uml-activity", "uml-state", "uml-sequence",
             "uml-communication", "uml-timing", "uml-overview", "mindmap", "orgchart", "c4", "network", "decision", "epc", "gantt"]
if only:
    NOTATIONS = only
failures = []
stats = {"checked": 0, "refused": []}


def fail(key, lang, item, step, note):
    failures.append({"notation": key, "lang": lang, "item": item, "step": step, "note": str(note)[:300]})


with sync_playwright() as p:
    b = launch(p)
    ctx = b.new_context(viewport={"width": 1366, "height": 900})
    ctx.add_init_script("(" + INIT + ")()")
    page = ctx.new_page()
    page.set_default_timeout(6000)
    errs = []
    page.on("pageerror", lambda e: errs.append(str(e)))
    code = lambda: page.evaluate("[...document.querySelectorAll('.code__line code')].map(e=>e.textContent).join(String.fromCharCode(10))")  # noqa: E731

    def pal():
        if page.locator(".board-tools__pop").is_hidden():
            page.click(".board-tools__add")
        return page.locator(".palette__item")

    def load(key, lang):
        page.goto(f"{base}{'/en' if lang == 'en' else ''}/app/editor.html?template={key}&tl={lang}", wait_until="domcontentloaded")
        page.wait_for_timeout(500)

    def msg():
        return page.inner_text(".palette__message")

    def node(id_):
        return page.locator(f'.canvas__remote .notation__node[data-id="{id_}"]')

    for key in NOTATIONS:
        for lang in langs:
            load(key, lang)
            n = pal().count()
            if n == 0:
                fail(key, lang, "-", "palette", "palette empty")
                continue
            page.keyboard.press("Escape")
            for i in range(n):
                load(key, lang)
                name = pal().nth(i).inner_text().strip()
                before = code()
                pal().nth(i).click()
                page.wait_for_timeout(450)
                text = msg()
                stats["checked"] += 1
                if code() == before:
                    stats["refused"].append(f"{key}/{lang}/{name}: {text}")
                    continue
                m = re.search(r"(?:Added|Добавлено): (\S+?)\.", text)
                if not m:
                    fail(key, lang, name, "message", text)
                    continue
                id_ = m.group(1)
                if node(id_).count() == 0:
                    fail(key, lang, name, "appears", f"no node {id_} on canvas; code tail: {code()[-80:]}")
                    continue
                try:
                    node(id_).first.click()
                    page.wait_for_timeout(200)
                    if "notation__node--picked" not in (node(id_).first.get_attribute("class") or ""):
                        fail(key, lang, name, "select", id_)
                except Exception as e:  # noqa: BLE001
                    fail(key, lang, name, "select", e)
                    continue
                try:
                    box = node(id_).first.bounding_box()
                    x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
                    c0 = code()
                    page.mouse.move(x, y)
                    page.mouse.down()
                    page.mouse.move(x + 70, y + 50, steps=8)
                    page.mouse.up()
                    page.wait_for_timeout(500)
                    if code() == c0 and key not in ("uml-sequence", "uml-timing", "graph", "gantt"):
                        fail(key, lang, name, "move", "code did not change after drag")
                except Exception as e:  # noqa: BLE001
                    fail(key, lang, name, "move", e)
                try:
                    page.evaluate("localStorage.removeItem('dslkit.projects.e2e0000000000001')")
                    page.click('[data-action="save"]')
                    page.wait_for_timeout(900)
                    saved = code()
                    if "p=" not in page.url:
                        fail(key, lang, name, "save", f"url after save: {page.url}")
                    page.reload(wait_until="domcontentloaded")
                    page.wait_for_timeout(600)
                    if code() != saved or node(id_).count() == 0:
                        fail(key, lang, name, "reload", "code or node lost after save and reload")
                except Exception as e:  # noqa: BLE001
                    fail(key, lang, name, "reload", e)
                try:
                    if node(id_).count():
                        node(id_).first.click()
                        page.keyboard.press("Delete")
                        page.wait_for_timeout(400)
                        if node(id_).count() != 0:
                            fail(key, lang, name, "delete", f"{id_} still drawn")
                except Exception as e:  # noqa: BLE001
                    fail(key, lang, name, "delete", e)
    b.close()

json.dump({"failures": failures, "refused": stats["refused"], "checked": stats["checked"], "page_errors": errs}, open(OUT / "palette-all-e2e.json", "w", encoding="utf8"), ensure_ascii=False, indent=2)
for f in failures:
    print(f)
print("refused:", *stats["refused"], sep="\n  ")
print({"checked": stats["checked"], "failed": len(failures), "page_errors": errs[:3]})
sys.exit(1 if failures else 0)
