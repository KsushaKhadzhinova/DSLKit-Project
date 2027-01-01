"""Own fonts in a real browser: built-in choice, upload, the drawing, the SVG and PNG export under the site's CSP, delete. Writes fonts-e2e.json."""
import json
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright
from e2e_env import OUT, SHOTS, launch

base = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5173"
FONT = Path(__file__).parents[2] / "site" / "fonts" / "inter-latin-700.woff2"
results = []


def check(id_, title, fn):
    try:
        fn()
        results.append({"id": id_, "kind": "fonts", "title": title, "status": "Passed", "note": ""})
    except Exception as e:  # noqa: BLE001
        results.append({"id": id_, "kind": "fonts", "title": title, "status": "Failed", "note": " ".join(str(e).splitlines()[:5])[:500]})


def yes(v, msg):
    if not v:
        raise AssertionError(msg)


def export(page, kind):
    page.goto(base + "/app/editor.html?template=idef0&tl=en")
    page.locator(".canvas__remote svg").wait_for()
    with page.expect_download() as info:
        page.locator(f"[data-export='{kind}']").evaluate("e => e.click()")
    return Path(info.value.path()).read_bytes()


with sync_playwright() as p:
    b = launch(p)
    ctx = b.new_context(viewport={"width": 1366, "height": 800}, accept_downloads=True)
    ctx.add_init_script("""(() => { try { localStorage.setItem('dslkit.tour-done', 'true'); `dashboard templates docs expert decision`.split(` `).forEach((n) => localStorage.setItem(`dslkit.tour-done-` + n, `true`)); if (localStorage.getItem('dslkit.accounts') === null) {
        localStorage.setItem('dslkit.accounts', JSON.stringify([{ id: 'e2e0000000000001', name: 'Test User', email: 'e2e@example.com', salt: '00', hash: '00', iterations: 1, role: 'user' }]));
        localStorage.setItem('dslkit.session', JSON.stringify({ userId: 'e2e0000000000001' }));
        localStorage.setItem('dslkit.seeded.e2e0000000000001', 'true'); } } catch (e) { /* storage unavailable */ } })()""")
    page = ctx.new_page()
    page.set_default_timeout(8000)
    errors = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" and "kroki" not in m.text.lower() else None)
    pictures = {}

    def plain():
        pictures["default"] = export(page, "png")
        yes(page.evaluate("document.fonts.load(\"16px Inter\").then(f => f.length)") > 0, "Inter did not load")

    def upload():
        page.goto(base + "/app/settings.html")
        page.check("#font-license-ok")
        page.set_input_files("#font-file", str(FONT))
        page.locator("[data-font-list] li").wait_for()
        page.set_input_files("#font-file", files=[{"name": "bad.woff2", "mimeType": "font/woff2", "buffer": b"not a font"}])
        page.get_by_text("не похож на шрифт").wait_for()
        yes(page.locator("[data-font-list] li").count() == 1, "a damaged file was kept")
        value = page.locator("#diagram-font option[data-user-font]").get_attribute("value")
        page.select_option("#diagram-font", value)
        page.select_option("#ui-font", value)
        page.reload()
        page.wait_for_function("document.documentElement.style.getPropertyValue('--font-sans').includes('DSLKit User')")
        yes(page.locator("#diagram-font").input_value() == value, "the choice was not restored")
        page.screenshot(path=str(SHOTS / "fonts-settings.png"), full_page=True)

    def drawing():
        svg = export(page, "svg").decode("utf8")
        yes("@font-face" in svg and "data:font/woff2;base64," in svg, "the SVG does not carry the font")
        family = page.locator(".canvas__remote svg text").first.evaluate("e => getComputedStyle(e).fontFamily")
        yes("DSLKit User" in family, family)
        pictures["own"] = export(page, "png")
        yes(pictures["own"] != pictures["default"], "the PNG looks the same as with the default font")
        (SHOTS / "fonts-export.png").write_bytes(pictures["own"])

    def builtin_and_delete():
        page.goto(base + "/en/app/settings.html")
        page.select_option("#diagram-font", "jetbrains-mono")
        svg = export(page, "svg").decode("utf8")
        yes("font-family:'JetBrains Mono'" in svg and "data:font/woff2" in svg, "the built-in font is not embedded")
        page.goto(base + "/en/app/settings.html")
        page.locator("[data-font-remove]").click()
        page.get_by_text("The font is deleted.").wait_for()
        yes(page.locator("#ui-font").input_value() == "default", "the default did not come back")
        yes(not errors, "; ".join(errors[:4]))

    check("FN-01", "Шрифты Inter и JetBrains Mono загружаются с сайта", plain)
    check("FN-02", "Свой шрифт загружается, битый отклоняется, выбор сохраняется", upload)
    check("FN-03", "Чертёж и экспорт SVG и PNG используют свой шрифт", drawing)
    check("FN-04", "Встроенный шрифт вкладывается, удаление возвращает шрифт по умолчанию, консоль чистая", builtin_and_delete)
    b.close()

(OUT / "fonts-e2e.json").write_text(json.dumps({"results": results}, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
for r in results:
    print(r["id"], r["status"], r["note"])
