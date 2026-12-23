"""Report-a-problem dialog in Edge: opens from the site footer and the editor status bar, keyboard, 360 px, sends nothing private. Writes feedback-e2e.json."""
import json
import sys
from playwright.sync_api import sync_playwright
from e2e_env import OUT, launch

base = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5173"
results = []


def check(id_, title, fn):
    try:
        fn()
        results.append({"id": id_, "kind": "feedback", "title": title, "status": "Passed", "note": ""})
    except Exception as e:  # noqa: BLE001
        results.append({"id": id_, "kind": "feedback", "title": title, "status": "Failed", "note": " ".join(str(e).splitlines()[:5])[:500]})


def yes(v, msg):
    if not v:
        raise AssertionError(msg)


with sync_playwright() as p:
    b = launch(p)
    ctx = b.new_context(viewport={"width": 360, "height": 740})
    ctx.add_init_script("(() => { try { localStorage.setItem('dslkit.tour-done', 'true'); } catch (e) {} })()")
    page = ctx.new_page()
    page.set_default_timeout(8000)
    posted = []
    page.route("**/api/feedback", lambda route: (posted.append(route.request.post_data), route.fulfill(status=202, content_type="application/json", body='{"status":"received"}'))[1])

    def open_dialog(path):
        page.goto(base + path)
        page.wait_for_timeout(400)
        page.locator("[data-report-issue]").first.scroll_into_view_if_needed()
        page.locator("[data-report-issue]").first.click()
        yes(page.locator("dialog.report-issue[open]").count() == 1, "dialog is not open")

    def site_ru():
        open_dialog("/")
        yes(page.evaluate("document.activeElement.id") == "ri-message", "focus is not in the text field")
        yes(page.evaluate("document.documentElement.scrollWidth <= 360"), "horizontal scroll at 360 px")
        yes(page.locator("#ri-diagram").count() == 0, "diagram checkbox on the site")
        yes(page.locator("#ri-tech").is_checked(), "technical info is not on by default")

    check("FB-01", "Сайт: кнопка в подвале открывает форму, фокус в поле текста, нет горизонтальной прокрутки на 360 px", site_ru)

    def validation_and_send():
        page.locator("#ri-message").fill("Не работает экспорт")
        page.locator("button[type=submit]").click()
        yes(page.locator("#ri-consent-error").is_visible(), "no consent error")
        page.locator("#ri-consent").check()
        page.locator("button[type=submit]").click()
        page.wait_for_timeout(400)
        yes(len(posted) == 1, "report was not sent")
        body = json.loads(posted[0])
        yes("diagram" not in body, "diagram was sent without the checkbox")
        yes(body["tech"]["screen"].startswith("360x"), "technical info is missing")

    check("FB-02", "Без согласия не уходит, с согласием уходит с технической информацией и без диаграммы", validation_and_send)

    def escape_returns_focus():
        open_dialog("/en/")
        page.keyboard.press("Escape")
        yes(page.locator("dialog.report-issue[open]").count() == 0, "Escape did not close")
        yes(page.evaluate("document.activeElement.hasAttribute('data-report-issue')"), "focus did not return to the button")

    check("FB-03", "English site: Escape closes the dialog and returns focus to the button", escape_returns_focus)

    def editor():
        posted.clear()
        open_dialog("/app/editor.html?template=idef0")
        yes(page.locator("#ri-diagram").count() == 1 and not page.locator("#ri-diagram").is_checked(), "diagram checkbox missing or checked")
        page.locator("#ri-message").fill("Вопрос")
        page.locator("#ri-diagram").check()
        page.locator("#ri-consent").check()
        page.locator("button[type=submit]").click()
        page.wait_for_timeout(400)
        yes("diagram" in json.loads(posted[0]), "diagram was not attached on request")

    check("FB-04", "Редактор: диаграмма уходит только по отдельной отметке", editor)
    b.close()

(OUT / "feedback-e2e.json").write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding="utf8")
failed = [r for r in results if r["status"] != "Passed"]
print(f"{len(results) - len(failed)}/{len(results)} passed")
sys.exit(1 if failed else 0)
