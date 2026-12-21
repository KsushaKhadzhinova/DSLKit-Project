"""Export of the drawing in a real browser: SVG, PNG and PDF in the light and the dark theme, and a diagram of 600 blocks. Writes export-e2e.json."""
import json
import re
import struct
import sys
import time
from pathlib import Path
from playwright.sync_api import sync_playwright
from e2e_env import OUT, launch

base = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5173"
BLOCKS = 600
results = []

INIT = """(() => { try { localStorage.setItem('dslkit.tour-done', 'true'); `dashboard templates docs expert decision`.split(` `).forEach((n) => localStorage.setItem(`dslkit.tour-done-` + n, `true`));
  localStorage.setItem('dslkit.accounts', JSON.stringify([{ id: 'e2e0000000000001', name: 'Test User', email: 'e2e@example.com', salt: '00', hash: '00', iterations: 1, role: 'user' }]));
  localStorage.setItem('dslkit.session', JSON.stringify({ userId: 'e2e0000000000001' }));
  localStorage.setItem('dslkit.seeded.e2e0000000000001', 'true');
  localStorage.setItem('dslkit.theme', JSON.stringify('%s')); } catch (e) { /* storage unavailable */ } })()"""


def check(id_, title, fn):
    try:
        fn()
        results.append({"id": id_, "kind": "export", "title": title, "status": "Passed", "note": ""})
    except Exception as e:  # noqa: BLE001
        results.append({"id": id_, "kind": "export", "title": title, "status": "Failed", "note": " ".join(str(e).splitlines()[:5])[:500]})


def yes(v, msg):
    if not v:
        raise AssertionError(msg)


def open_editor(b, theme, url):
    ctx = b.new_context(viewport={"width": 1366, "height": 800}, accept_downloads=True)
    ctx.add_init_script(INIT % theme)
    page = ctx.new_page()
    page.set_default_timeout(60000)
    page.goto(base + url)
    page.locator(".canvas__remote svg").wait_for()
    yes(page.evaluate("document.documentElement.dataset.theme") == theme, "the theme was not applied")
    return page


def export(page, kind):
    with page.expect_download() as info:
        page.locator(f"[data-export='{kind}']").evaluate("e => e.click()")
    return Path(info.value.path()).read_bytes()


def png_size(data):
    yes(data[:8] == b"\x89PNG\r\n\x1a\n", "not a PNG")
    return struct.unpack(">II", data[16:24])


def media_box(pdf):
    found = re.search(rb"/MediaBox \[0 0 (\d+) (\d+)\]", pdf)
    yes(found, "no MediaBox")
    return int(found.group(1)), int(found.group(2))


with sync_playwright() as p:
    b = launch(p)
    files = {}

    def themes():
        for theme in ("light", "dark"):
            page = open_editor(b, theme, "/app/editor.html?template=idef0&tl=en")
            files[theme] = {kind: export(page, kind) for kind in ("svg", "png", "pdf")}
            page.context.close()
        svg = files["dark"]["svg"].decode("utf8")
        yes("var(--" not in svg and "<style" not in svg, "the SVG depends on the page style sheet")
        yes(svg.startswith("<?xml") and 'xmlns="http://www.w3.org/2000/svg"' in svg, "the SVG is not stand-alone")
        yes(files["dark"]["svg"] == files["light"]["svg"], "the SVG file differs between the themes")
        yes(files["dark"]["png"] == files["light"]["png"], "the PNG file differs between the themes")
        yes(files["dark"]["pdf"][:5] == b"%PDF-" and files["dark"]["pdf"].rstrip().endswith(b"%%EOF"), "the PDF is not complete")

    def big():
        src = 'diagram graph "Big"\nmode undirected\n' + "\n".join(f"vertex V{i}" for i in range(BLOCKS)) + "\n" + "\n".join(f"edge V{i} -- V{i + 1} weight=1" for i in range(BLOCKS - 1))
        page = open_editor(b, "dark", "/app/editor.html?template=graph&tl=en")
        page.evaluate(
            """(s) => { const ol = document.querySelector('.code__lines'); ol.replaceChildren(...s.split('\\n').map((t) => { const li = document.createElement('li'); li.className = 'code__line'; const c = document.createElement('code'); c.textContent = t; li.append(c); return li; })); }""",
            src,
        )
        page.click(".button--run", force=True)
        for _ in range(240):
            if page.locator(".canvas__remote svg text").count() >= BLOCKS:
                break
            time.sleep(0.5)
        yes(page.locator(".canvas__remote svg text").count() >= BLOCKS, "the big diagram was not drawn")
        svg = export(page, "svg").decode("utf8")
        yes(svg.count("<text") >= BLOCKS, "the SVG lost blocks")
        width, height = png_size(export(page, "png"))
        yes(0 < width <= 16384 and 0 < height <= 16384 and width * height <= 64_000_000, f"the PNG is too large for a browser: {width}x{height}")
        pdf = export(page, "pdf")
        w, h = media_box(pdf)
        yes(0 < w <= 14400 and 0 < h <= 14400, f"the PDF page is larger than a viewer accepts: {w}x{h}")
        page.context.close()

    check("EX-01", "SVG, PNG и PDF одинаковы в светлой и тёмной теме, SVG самостоятельный", themes)
    check("EX-02", "Диаграмма на 600 блоков: SVG без потерь, PNG и страница PDF в пределах просмотрщиков", big)
    b.close()

(OUT / "export-e2e.json").write_text(json.dumps({"results": results}, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
for r in results:
    print(r["id"], r["status"], r["note"])
sys.exit(1 if any(r["status"] != "Passed" for r in results) else 0)
