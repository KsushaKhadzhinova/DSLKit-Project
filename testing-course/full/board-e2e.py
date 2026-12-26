"""The board in a real browser: a sticky note and a shape survive a reload, an item is dragged, the card of the project leads back. Writes board-e2e.json."""
import json
import sys
from playwright.sync_api import sync_playwright
from e2e_env import OUT, launch

base = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5173"
results = []


def check(id_, title, fn):
    try:
        fn()
        results.append({"id": id_, "kind": "board", "title": title, "status": "Passed", "note": ""})
    except Exception as e:  # noqa: BLE001
        results.append({"id": id_, "kind": "board", "title": title, "status": "Failed", "note": " ".join(str(e).splitlines()[:5])[:500]})


def yes(v, msg):
    if not v:
        raise AssertionError(msg)


with sync_playwright() as p:
    browser = launch(p)
    context = browser.new_context(viewport={"width": 1280, "height": 800})
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    stored = "JSON.parse(localStorage.getItem('dslkit.projects') || '[]')"
    item = ".board-item[data-id='i1']"

    def sticky():
        page.goto(base + "/app/board.html")
        page.click("[data-tool='sticky']")
        page.mouse.click(400, 300)
        page.fill(".board__editor", "Idea")
        page.keyboard.press("Escape")
        page.click("[data-tool='rect']")
        page.mouse.click(800, 400)
        yes(page.evaluate(stored + ".length") == 1, "the board was not saved")

    def reload():
        page.reload()
        page.locator(item).wait_for()
        yes(page.locator(".board-item").count() == 2, "an item was lost by the reload")
        yes("Idea" in page.locator(item).text_content(), "the text was lost by the reload")

    def drag():
        before = page.locator(item).bounding_box()
        page.mouse.move(before["x"] + 20, before["y"] + 20)
        page.mouse.down()
        page.mouse.move(before["x"] + 120, before["y"] + 70, steps=5)
        page.mouse.up()
        page.reload()
        page.locator(item).wait_for()
        after = page.locator(item).bounding_box()
        yes(abs(after["x"] - before["x"] - 100) < 3 and abs(after["y"] - before["y"] - 50) < 3, f"not moved: {before} {after}")

    def edit():
        box = page.locator(item).bounding_box()
        page.mouse.click(box["x"] + 20, box["y"] + 20)
        corner = page.locator("[data-handle='resize']").bounding_box()
        page.mouse.move(corner["x"] + corner["width"] / 2, corner["y"] + corner["height"] / 2)
        page.mouse.down()
        page.mouse.move(corner["x"] + 60, corner["y"] + 40, steps=5)
        page.mouse.up()
        page.reload()
        page.locator(item).wait_for()
        grown = page.locator(item).bounding_box()
        yes(grown["width"] > box["width"] + 30, f"not resized: {box} {grown}")
        page.mouse.click(grown["x"] + 20, grown["y"] + 20)
        page.keyboard.press("Delete")
        yes(page.locator(".board-item").count() == 1, "the item was not deleted")
        page.keyboard.press("Control+z")
        yes(page.locator(".board-item").count() == 2, "undo did not bring the item back")
        page.keyboard.press("Control+a")
        yes(page.locator(".board-item[aria-pressed='true']").count() == 2, "Ctrl+A did not select all")
        page.mouse.click(5, 790)
        page.keyboard.down("Shift")
        page.mouse.move(2, 790)
        page.mouse.down()
        page.mouse.move(1270, 100, steps=5)
        page.mouse.up()
        page.keyboard.up("Shift")
        yes(page.locator(".board-item[aria-pressed='true']").count() == 2, "the frame did not select both items")

    def english_and_card():
        page.click("a[hreflang='en']")
        page.locator(item).wait_for()
        yes(page.evaluate("document.documentElement.lang") == "en", "not the English page")
        ident = page.evaluate(stored + "[0].id")
        yes(page.evaluate(stored + "[0].kind") == "board", "the kind of the project is not board")
        page.goto(base + "/app/editor.html?p=" + ident)
        page.wait_for_url("**/board.html?p=*")

    def phone():
        page.set_viewport_size({"width": 375, "height": 700})
        page.reload()
        page.locator(item).wait_for()
        yes(page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), "the page scrolls sideways on a phone")
        yes(not errors, "; ".join(errors))

    check("BRD-01", "A sticky note and a shape are put on a new board", sticky)
    check("BRD-02", "The board survives a reload", reload)
    check("BRD-03", "A dragged item keeps its place", drag)
    check("BRD-06", "An item is resized, deleted and brought back, a frame selects both", edit)
    check("BRD-04", "The English page opens the same board; the editor leads a board to its page", english_and_card)
    check("BRD-05", "No sideways scrolling on a phone and no script errors", phone)
    browser.close()

(OUT / "board-e2e.json").write_text(json.dumps({"results": results}, ensure_ascii=False, indent=1), encoding="utf8")
for r in results:
    print(r["id"], r["status"], r["note"])
sys.exit(0 if all(r["status"] == "Passed" for r in results) else 1)
