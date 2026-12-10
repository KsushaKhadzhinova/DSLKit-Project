"""Version comparison (diff view in the code area) and palette popups on small screens in Edge. Writes diff-e2e.json. Needs the site on :5173."""
import json
import sys
from e2e_env import OUT, SHOTS, click_ui, launch, open_more
from playwright.sync_api import sync_playwright

base = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5173"
results = []
errors = []
PAGE = [None]


def check(id_, title, fn):
    try:
        fn()
        results.append({"id": id_, "kind": "diff", "title": title, "status": "Passed", "note": ""})
    except Exception as e:  # noqa: BLE001
        try:
            SHOTS.mkdir(exist_ok=True)
            PAGE[0].screenshot(path=str(SHOTS / f"fail-{id_}.png"))
        except Exception:  # noqa: BLE001
            pass
        results.append({"id": id_, "kind": "diff", "title": title, "status": "Failed", "note": " ".join(str(e).splitlines()[:6])[:500]})


def yes(v, msg):
    if not v:
        raise AssertionError(msg)


def eq(a, b, msg=""):
    if a != b:
        raise AssertionError(f"{msg} expected {b!r}, got {a!r}")


INIT = (
    "(() => { try { localStorage.setItem('dslkit.tour-done', 'true'); `dashboard templates docs expert decision`.split(` `).forEach((n) => localStorage.setItem(`dslkit.tour-done-` + n, `true`)); if (localStorage.getItem('dslkit.accounts') === null) {"
    "localStorage.setItem('dslkit.accounts', JSON.stringify([{ id: 'e2e0000000000001', name: 'Test User', email: 'e2e@example.com', salt: '00', hash: '00', iterations: 1, role: 'user' }]));"
    "localStorage.setItem('dslkit.session', JSON.stringify({ userId: 'e2e0000000000001' }));"
    "localStorage.setItem('dslkit.seeded.e2e0000000000001', 'true'); } } catch (e) { /* storage unavailable */ } })()"
)

with sync_playwright() as p:
    b = launch(p)

    def new_page(width, height):
        ctx = b.new_context(viewport={"width": width, "height": height})
        ctx.add_init_script(INIT)
        page = ctx.new_page()
        page.set_default_timeout(8000)
        page.on("pageerror", lambda e: errors.append(str(e)))
        PAGE[0] = page
        return page

    page = new_page(1366, 900)
    code = lambda: page.evaluate("[...document.querySelectorAll('.code__line code')].map(e=>e.textContent).join('\\n')")  # noqa: E731
    page.goto(f"{base}/app/editor.html?template=dfd&tl=en")
    page.wait_for_timeout(600)

    def drawer():
        if page.locator(".editor-tools").is_hidden():
            click_ui(page, '[data-panel="git"]', close=True)
            page.wait_for_timeout(200)

    def commit(message):
        drawer()
        page.fill(".editor-tools__view:not([hidden]) input", message)
        page.click(".editor-tools__view:not([hidden]) .button--primary")

    def edit_code():
        page.click(".code__input")
        page.keyboard.press("Control+End")
        page.keyboard.type("\nentity Extra")
        page.wait_for_timeout(300)

    first = code()
    commit("first")
    page.click(".editor-tools__close")
    edit_code()
    drawer()
    yes(code() != first, "the code did not change")

    def open_diff():
        page.click(".editor-tools__commit [data-act='diff']")
        page.wait_for_timeout(300)
        yes(page.locator(".editor-tools").is_hidden(), "the drawer covers the diff")
        yes(page.locator(".diff").is_visible(), "the diff view is not shown")
        yes(page.locator(".code").is_hidden(), "the code stays beside the diff")
        eq(page.locator(".diff").get_attribute("role"), "region")
        yes(page.locator(".diff__cell--add").count() >= 1, "no added line is marked")
        yes(page.locator(".diff__no").count() >= 2, "no line numbers")
        yes(page.evaluate("document.activeElement.closest('.diff') !== null"), "the focus is not inside the diff")
        page.screenshot(path=str(SHOTS / "diff-view.png"))

    check("DIFF-1", "Compare opens a side-by-side diff in the code area with added lines marked", open_diff)

    def toolbar():
        before = page.locator(".diff__position").inner_text()
        page.click(".diff__step[aria-label='Next change']") if page.locator(".diff__step[aria-label='Next change']").count() else page.click(".diff__step >> nth=1")
        yes(page.locator(".diff__position").inner_text() != "", "no position text")
        page.click(".diff__mode")
        yes(page.locator(".diff__body--inline").count() == 1, "the inline mode is off")
        page.click(".diff__mode")
        yes(page.locator(".diff__body--inline").count() == 0, "the side mode is off")
        yes(before != "", "no first position")

    check("DIFF-2", "Prev/Next and the Inline / Side by side toggle work", toolbar)

    def escape():
        page.keyboard.press("Escape")
        page.wait_for_timeout(200)
        yes(page.locator(".diff").is_hidden(), "Escape did not close the diff")
        yes(page.locator(".code").is_visible(), "the code is not back")
        yes(page.evaluate("document.activeElement.classList.contains('code__input') || document.activeElement.dataset.panel === 'git'"), "the focus did not leave the diff for the editor")

    check("DIFF-3", "Escape closes the diff and gives the focus back", escape)

    def summary():
        drawer()
        page.click(".editor-tools__summary")
        page.wait_for_timeout(200)
        yes(page.locator(".diff").is_visible(), "the summary did not open the diff")
        page.click(".diff__close")

    check("DIFF-4", "The +N -M summary opens the diff against the last commit", summary)

    def revert():
        drawer()
        page.click(".editor-tools__commit [data-act='diff']")
        page.click(".diff__revert")
        yes(page.locator(".diff__confirm").is_visible(), "no confirmation")
        page.click(".diff__confirm .button--ghost")
        yes(page.locator(".diff").is_visible(), "cancel closed the diff")
        page.click(".diff__revert")
        page.click(".diff__confirm .button--primary")
        page.wait_for_timeout(300)
        yes(page.locator(".diff").is_hidden(), "the diff stays after the revert")
        eq(code(), first, "the code was not reverted")

    check("DIFF-5", "Revert to this version asks first, then restores the code", revert)

    for width, height in [(390, 844), (568, 320)]:
        small = new_page(width, height)
        small.goto(f"{base}/app/editor.html?template=uml-profile&tl=en")
        small.wait_for_timeout(800)

        def popup(small=small, width=width, height=height):
            small.evaluate("window.scrollTo(0, 0)")
            if small.locator(".board-tools__add").first.is_hidden():
                open_more(small)
            small.locator(".board-tools__add").first.click()
            small.wait_for_timeout(300)
            box = small.locator(".board-tools__pop").bounding_box()
            yes(box is not None, "the palette popup is not shown")
            yes(box["x"] >= -1 and box["x"] + box["width"] <= width + 1, f"the popup exceeds the viewport width: {box}")
            yes(box["height"] <= height, f"the popup is taller than the viewport: {box}")
            yes(small.locator(".palette__item").count() >= 3, "too few cards")

        check(f"PAL-{width}", f"The palette popup fits {width}x{height}", popup)

    b.close()

(OUT / "diff-e2e.json").write_text(json.dumps({"results": results, "errors": errors}, ensure_ascii=False, indent=2), encoding="utf8")
failed = [r for r in results if r["status"] != "Passed"]
for r in results:
    print(r["status"], r["id"], r["title"], r["note"])
sys.exit(1 if failed else 0)
