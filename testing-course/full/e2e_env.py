"""Shared settings of the end-to-end scripts, read from the environment.

E2E_BROWSER  chromium channel or engine: "msedge" (default, the owner's machine) or "chromium" (CI, the Playwright build) or "firefox" (the Playwright build).
E2E_OUT      folder for the *-e2e.json results; default is this folder, where the committed results live.
E2E_SHOTS    folder for the screenshots; default is testing-course/screens.
"""
import os
from pathlib import Path

HERE = Path(__file__).parent
OUT = Path(os.environ.get("E2E_OUT") or HERE)
SHOTS = Path(os.environ.get("E2E_SHOTS") or HERE.parent / "screens")
OUT.mkdir(parents=True, exist_ok=True)
SHOTS.mkdir(parents=True, exist_ok=True)


def launch(p):
    """Open the browser chosen by E2E_BROWSER."""
    browser = os.environ.get("E2E_BROWSER", "msedge")
    if browser == "firefox":
        return p.firefox.launch()
    if browser == "chromium":
        return p.chromium.launch()
    return p.chromium.launch(channel=browser)


def answer(page, value=True):
    """Answer the next own dialog of the site (rename, trash, delete): a string types it and accepts, True accepts, False or None cancels."""
    page.evaluate(
        """(value) => {
          window.__answer = value;
          if (window.__answerWatch) return;
          window.__answerWatch = new MutationObserver(() => {
            const box = document.querySelector('.dialog');
            if (!box || window.__answer === undefined) return;
            const given = window.__answer;
            window.__answer = undefined;
            setTimeout(() => {
              if (given === false || given === null) box.querySelector('.dialog__actions .button--ghost').click();
              else {
                const field = box.querySelector('.dialog__input');
                if (field && typeof given === 'string') field.value = given;
                box.querySelector('form').requestSubmit();
              }
            }, 0);
          });
          window.__answerWatch.observe(document.body, { childList: true });
        }""",
        value,
    )


# Firefox of Playwright has no clipboard permissions: the page gets an in-memory clipboard with the same two calls, so the scripts still check what the site writes and reads.
FIREFOX_CLIPBOARD = """(() => {
  let held = '';
  const board = { writeText: (t) => { held = String(t); return Promise.resolve(); }, readText: () => Promise.resolve(held) };
  Object.defineProperty(navigator, 'clipboard', { value: board, configurable: true });
})()"""


def allow_clipboard(ctx, base):
    """Let the page use the clipboard: the permission in Chromium, an in-memory clipboard in Firefox."""
    if os.environ.get("E2E_BROWSER") == "firefox":
        ctx.add_init_script(FIREFOX_CLIPBOARD)
    else:
        ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=base)


def open_more(page):
    """Open the More menu of the editor toolbar when it is closed."""
    if not page.locator("details.editor-menu:not(.editor-menu--export)").first.evaluate("e => e.open"):
        page.locator("details.editor-menu:not(.editor-menu--export) > summary").click()
        page.wait_for_timeout(200)


def click_ui(page, selector, close=False):
    """Click a control the way a user reaches it: panels of the activity bar through the More menu, folded tabs after unfolding the bottom panel, board tools inside More."""
    if page.locator(selector).first.is_visible():
        page.click(selector)
    elif selector.startswith('[data-panel="'):
        open_more(page)
        page.click(f'[data-proxy="{selector[13:-2]}"]')
    elif selector.startswith("[data-problems-tab"):
        page.click('[data-action="panel"]')
        page.click(selector)
    else:
        open_more(page)
        page.click(selector)
    if close:
        page.evaluate("document.querySelectorAll('details[open]').forEach((d) => d.removeAttribute('open'))")


def unfold_problems(page):
    """Unfold the bottom panel when it is folded to its row of tabs."""
    if page.locator('.app-page--editor[data-panel="collapsed"]').count():
        page.click('[data-action="panel"]')
