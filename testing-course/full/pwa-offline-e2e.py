"""PWA offline: a guest who starts the app without a network lands in the editor, the editor reloads offline,
and a new service worker version with an open draft only offers the update (no forced reload, the draft stays).
It serves a copy of the site folder itself (the worker file of the copy is changed to simulate a new version). Writes pwa-offline-e2e.json."""
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from e2e_env import OUT, launch

results = []


ROOT = Path(__file__).resolve().parents[2]
COPY = Path(tempfile.mkdtemp(prefix="pwa-site-")) / "site"
shutil.copytree(ROOT / "site", COPY)
server = subprocess.Popen(["node", str(ROOT / "tools" / "serve.js"), str(COPY), "0"], stdout=subprocess.PIPE, text=True)
base = server.stdout.readline().strip()


def check(id_, title, fn):
    try:
        fn()
        results.append({"id": id_, "kind": "pwa", "title": title, "status": "Passed", "note": ""})
        print("ok", id_, flush=True)
    except Exception as e:  # noqa: BLE001
        results.append({"id": id_, "kind": "pwa", "title": title, "status": "Failed", "note": " ".join(str(e).splitlines()[:5])[:500]})
        print("FAIL", id_, e, flush=True)


def yes(v, msg):
    if not v:
        raise AssertionError(msg)


with sync_playwright() as p:
    b = launch(p)
    ctx = b.new_context(viewport={"width": 1280, "height": 800}, service_workers="allow")
    ctx.add_init_script("try { localStorage.setItem('dslkit.tour-done', 'true'); localStorage.setItem('dslkit.tour-done-dashboard', 'true'); } catch (e) {}")
    page = ctx.new_page()
    page.set_default_timeout(30000)
    page.goto(base + "/app/editor.html")
    page.wait_for_function("navigator.serviceWorker.controller !== null || navigator.serviceWorker.ready.then(() => true)")
    page.evaluate("navigator.serviceWorker.ready.then(() => true)")
    page.reload()
    page.wait_for_function("navigator.serviceWorker.controller !== null")
    page.wait_for_timeout(1500)

    def guest_start():
        ctx.set_offline(True)
        page.goto(base + "/app/dashboard.html")
        page.wait_for_url("**/app/editor.html")
        yes(page.locator("textarea.code__input").count() == 1, "the editor did not open offline")

    def reload_offline():
        page.reload()
        yes(page.locator("textarea.code__input").count() == 1, "the editor did not reload offline")
        ctx.set_offline(False)

    def update_keeps_draft():
        page.goto(base + "/app/editor.html")
        page.evaluate("window.__marker = 'alive'")
        area = page.locator("textarea.code__input")
        area.fill("diagram draft kept")
        worker = COPY / "sw.js"
        worker.write_text(worker.read_text(encoding="utf8").replace("const VERSION = '", "const VERSION = 'next-", 1), encoding="utf8", newline="\n")
        page.evaluate("navigator.serviceWorker.getRegistration().then((r) => r.update())")
        page.wait_for_selector(".update-notice")
        page.wait_for_timeout(800)
        yes(page.evaluate("window.__marker") == "alive", "the page was reloaded without asking")
        yes(area.input_value() == "diagram draft kept", "the draft was lost")

    check("PWA-1", "guest starts the app offline and lands in the editor", guest_start)
    check("PWA-2", "the editor reloads offline from the cache", reload_offline)
    check("PWA-3", "a new worker version only offers the update, the open draft stays", update_keeps_draft)
    b.close()
server.terminate()

(OUT / "pwa-offline-e2e.json").write_text(json.dumps(results, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
sys.exit(1 if any(r["status"] == "Failed" for r in results) else 0)
