"""State of the canvas in a real browser: Ready, then Has errors with the last good drawing kept, and the announcement to a screen reader. Writes canvas-state-e2e.json."""
import json
import sys
from playwright.sync_api import sync_playwright
from e2e_env import OUT, launch

base = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5173"
results = []

INIT = """(() => { try { localStorage.setItem('dslkit.tour-done', 'true'); `dashboard templates docs expert decision`.split(` `).forEach((n) => localStorage.setItem(`dslkit.tour-done-` + n, `true`));
  localStorage.setItem('dslkit.accounts', JSON.stringify([{ id: 'e2e0000000000001', name: 'Test User', email: 'e2e@example.com', salt: '00', hash: '00', iterations: 1, role: 'user' }]));
  localStorage.setItem('dslkit.session', JSON.stringify({ userId: 'e2e0000000000001' }));
  localStorage.setItem('dslkit.seeded.e2e0000000000001', 'true'); } catch (e) { /* storage unavailable */ } })()"""

LANGS = [("/app/editor.html", "Готово", "Есть ошибки, показана последняя успешная диаграмма"), ("/en/app/editor.html", "Ready", "Has errors, the last successful diagram is shown")]


def check(id_, title, fn):
    try:
        fn()
        results.append({"id": id_, "kind": "e2e", "title": title, "status": "Passed", "note": ""})
    except Exception as e:  # noqa: BLE001
        results.append({"id": id_, "kind": "e2e", "title": title, "status": "Failed", "note": " ".join(str(e).splitlines()[:5])[:500]})


def yes(v, msg):
    if not v:
        raise AssertionError(msg)


with sync_playwright() as p:
    b = launch(p)

    def run(url, ready, errors):
        ctx = b.new_context(viewport={"width": 1366, "height": 800})
        ctx.add_init_script(INIT)
        page = ctx.new_page()
        page.set_default_timeout(60000)
        page.goto(base + url, wait_until="domcontentloaded", timeout=90000)
        page.locator(".canvas__remote svg").wait_for()
        yes(page.locator(".canvas__state").inner_text().strip() == ready, f"no '{ready}' state: {page.locator('.canvas__state').inner_text()!r}")
        bar = page.locator(".editor-status__canvas")
        yes(bar.get_attribute("aria-live") == "polite" and bar.get_attribute("role") == "status", "the status bar does not announce the state")
        yes(page.locator("#canvas-figure").get_attribute("aria-describedby") == "canvas-state", "the canvas is not described by its state")
        before = page.locator(".canvas__remote svg").count()
        field = page.locator(".code__input")
        lines = field.input_value().split("\n")
        lines[2] = "box ??? broken((("
        field.fill("\n".join(lines))
        page.wait_for_function("(t) => document.querySelector('.canvas__state').textContent.includes(t)", arg=errors, timeout=10000)
        yes(bar.inner_text().strip() == errors, "the status bar does not say the errors state")
        yes(page.locator("#canvas-figure").get_attribute("data-state") == "errors", "data-state is not errors")
        yes(page.locator(".canvas__remote svg").count() == before and page.locator(".canvas__remote").is_visible(), "the last good drawing is gone")
        ctx.close()

    check("CS-01", "Готово, затем «Есть ошибки, показана последняя успешная схема»: схема остаётся, состояние в строке состояния с aria-live (ru)", lambda: run(*LANGS[0]))
    check("CS-02", "The same in English", lambda: run(*LANGS[1]))
    b.close()

(OUT / "canvas-state-e2e.json").write_text(json.dumps({"results": results}, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
for r in results:
    print(r["id"], r["status"], r["note"])
sys.exit(1 if any(r["status"] != "Passed" for r in results) else 0)
