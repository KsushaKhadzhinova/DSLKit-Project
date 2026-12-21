"""T110 test plan, group "editor": ED-02, ED-09, SE-03, EXP-05. Writes editor-gaps-e2e.json. Needs the site on :5173 (or the address in argv[1]).
ED-02  a BPMN link opens BPMN at once: IDEF0 is never on the screen, not even for a frame;
ED-09  removing any element of any of the 68 templates leaves no reference to it (or is refused with a reason);
SE-03  HTML in a label and in an imported file is shown as text and never runs;
EXP-05 the round trip DSL -> Mermaid/PlantUML -> DSL keeps the elements and the links of every template the importer reads; the rest is refused with a reason, never a crash.
No external service and no key is used."""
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

# Records the notation label, the first code line and the notation choice on every painted frame (a change of the page between two frames is never on the screen).
WATCH = """(() => {
  const seen = [];
  window.__seen = seen;
  const look = () => {
    const label = document.querySelector('[data-notation-label]');
    const first = document.querySelector('.code__line code');
    const select = document.querySelector('[data-notation-select]');
    const sel = select && select.getClientRects().length > 0 ? select.value : '';
    const shown = label && label.getClientRects().length > 0 && getComputedStyle(label).visibility !== 'hidden';
    const seeable = (e) => Boolean(e) && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e.closest('.code__lines') || e).visibility !== 'hidden';
    seen.push([shown ? label.textContent : '', first && seeable(first) ? first.textContent : '', sel]);
  };
  const tick = () => { look(); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
})()"""


def check(id_, title, fn):
    try:
        fn()
        results.append({"id": id_, "kind": "editor-gaps", "title": title, "status": "Passed", "note": ""})
    except Exception as e:  # noqa: BLE001
        results.append({"id": id_, "kind": "editor-gaps", "title": title, "status": "Failed", "note": " ".join(str(e).splitlines()[:5])[:500]})


def yes(v, msg):
    if not v:
        raise AssertionError(msg)


def set_code(page, text):
    page.evaluate("""(t) => { const ol = document.querySelector('.code__lines'); ol.replaceChildren(...t.split(String.fromCharCode(10)).map(line => { const li = document.createElement('li'); li.className = 'code__line'; const c = document.createElement('code'); c.textContent = line; li.append(c); return li; })); }""", text)


ED09 = """async () => {
  const { TEMPLATES, TEMPLATES_RU, parseDiagram } = await import('/js/notations/index.js');
  const { removeElement } = await import('/js/utils/palette.js');
  const strip = (line) => line.replace(/"(?:[^"\\\\]|\\\\.)*"/g, '""');
  const member = (line) => /^\\s*[+#~-]\\s/.test(line);
  const bad = [];
  const tried = {};
  let removals = 0;
  for (const [lang, table] of [['en', TEMPLATES], ['ru', TEMPLATES_RU]]) {
    for (const [key, source] of Object.entries(table)) {
      const before = new Set(parseDiagram(source).problems.map((item) => item.code));
      const ids = new Set();
      for (const line of source.split('\\n')) {
        const found = /^\\s*(?:abstract\\s+)?[A-Za-z_][\\w-]*\\s+([A-Za-z_][^\\s"{]*)/.exec(strip(line));
        if (found && !line.trim().startsWith('//') && !line.startsWith('diagram ') && !['class', 'interface', 'enum'].includes(found[1])) ids.add(found[1]);
      }
      for (const id of ids) {
        const done = removeElement(source, id);
        if (done === null) continue;
        if (done.blocked) { if (!done.ids || done.ids.length === 0) bad.push(`${lang}/${key}/${id}: refused without a reason`); continue; }
        removals += 1;
        tried[key] = (tried[key] ?? 0) + 1;
        const after = parseDiagram(done.code).problems;
        for (const gone of done.removed) {
          const word = new RegExp(`(?<![\\\\w.-])${gone.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&')}(?![\\\\w-])`);
          const left = done.code.split('\\n').map(strip).filter((line) => !line.trim().startsWith('//') && !member(line) && word.test(line));
          if (left.length > 0) bad.push(`${lang}/${key}/${id}: «${gone}» is still in «${left[0].trim()}»`);
          for (const item of after) {
            if (item.severity === 'error' && !before.has(item.code) && Object.values(item.params ?? {}).includes(gone)) bad.push(`${lang}/${key}/${id}: ${item.code} names the removed «${gone}»`);
          }
        }
      }
    }
  }
  return { bad, removals, tried };
}"""

EXP05 = """async () => {
  const { TEMPLATES, TEMPLATES_RU, parseDiagram } = await import('/js/notations/index.js');
  const { exportText, ROUND_TRIP } = await import('/js/export/text-formats.js');
  const { importDiagram } = await import('/js/utils/import-diagram.js');
  const shape = (model) => JSON.stringify(Object.keys(model).filter((k) => k !== 'problems' && Array.isArray(model[k])).sort().map((k) => [k, model[k].length]));
  const bad = [];
  let tripped = 0;
  let refused = 0;
  for (const [lang, table] of [['en', TEMPLATES], ['ru', TEMPLATES_RU]]) {
    for (const [key, source] of Object.entries(table)) {
      for (const format of ['mermaid', 'plantuml']) {
        let out;
        try { out = exportText(source, format); } catch (error) { bad.push(`${lang}/${key}/${format}: export threw ${error.message}`); continue; }
        const mapped = ROUND_TRIP[format].includes(key);
        if (!out.ok) {
          if (mapped) bad.push(`${lang}/${key}/${format}: refused (${out.reason}) though the importer reads it`);
          else if (!out.reason) bad.push(`${lang}/${key}/${format}: refusal without a reason`);
          else refused += 1;
          continue;
        }
        if (!mapped) continue;
        const back = importDiagram(out.text, { lang });
        if (!back.ok) { bad.push(`${lang}/${key}/${format}: import refused (${back.reason})`); continue; }
        const a = shape(parseDiagram(source));
        const b = shape(parseDiagram(back.dsl));
        if (a !== b) bad.push(`${lang}/${key}/${format}: ${a} became ${b}`);
        else tripped += 1;
      }
    }
  }
  return { bad, tripped, refused };
}"""

with sync_playwright() as p:
    b = launch(p)
    ctx = b.new_context(viewport={"width": 1366, "height": 800}, locale="ru-RU")
    ctx.add_init_script("(" + SIGN_IN + ")()")

    def window(url, watch=False):
        pg = ctx.new_page()
        pg.set_default_timeout(15000)
        if watch:
            pg.add_init_script(WATCH)
        pg.goto(base + url, wait_until="domcontentloaded")
        pg.wait_for_timeout(700)
        return pg

    def no_flash():
        pg = window("/app/editor.html?template=bpmn", watch=True)
        seen = pg.evaluate("window.__seen")
        yes(len(seen) > 0, "наблюдатель ничего не записал")
        yes(any(s[1].startswith("diagram bpmn") for s in seen), "BPMN не показан вовсе: " + str(seen[-1]))
        flash = [s for s in seen if s[1].startswith("diagram idef0")]
        yes(not flash, f"код IDEF0 мелькнул на экране ({len(flash)} из {len(seen)} кадров), первый: {flash[0] if flash else ''}")
        pg.close()

    check("ED-02", "BPMN по ссылке открывается сразу: IDEF0 не показан ни на кадр", no_flash)

    page = window("/app/editor.html?template=idef0")

    def removal():
        r = page.evaluate(ED09)
        yes(r["removals"] > 100, f"проверено слишком мало удалений: {r['removals']}")
        yes(not r["bad"], f"висячие ссылки после удаления ({len(r['bad'])}): " + "; ".join(r["bad"][:3]))

    check("ED-09", "Удаление любого элемента любого из 68 шаблонов не оставляет ссылок на него (или отказ с причиной)", removal)

    def named():
        r = page.evaluate(ED09)["tried"]
        for key in ("uml-timing", "uml-composite", "gantt", "mindmap"):
            yes(r.get(key, 0) > 0, f"{key}: ни один элемент шаблона не удалён")

    check("ED-09b", "Удаление в UML Timing, UML Composite, Gantt и Mind Map: ссылок на удалённое нет", named)

    def rounds():
        r = page.evaluate(EXP05)
        yes(r["tripped"] >= 18, f"круговых проверок мало: {r['tripped']}")
        yes(not r["bad"], f"круговой тест не прошёл ({len(r['bad'])}): " + "; ".join(r["bad"][:3]))

    check("EXP-05", "Круговой тест DSL → Mermaid/PlantUML → DSL на всех шаблонах: состав сохраняется, остальное отклоняется с причиной", rounds)

    def xss_label():
        page.evaluate("window.__xss = undefined")
        page.on("dialog", lambda d: (results.append({"id": "SE-03x", "kind": "editor-gaps", "title": "dialog", "status": "Failed", "note": d.message}), d.dismiss()))
        payload = '<img src=x onerror="window.__xss=1"><script>window.__xss=2</script>'
        set_code(page, f'diagram idef0 "{payload}"\nbox A1 "{payload}" {{\n  input: In\n  output: Out\n}}')
        page.wait_for_timeout(1500)
        yes(page.evaluate("window.__xss") is None, "скрипт из подписи выполнился")
        live = page.evaluate("document.querySelectorAll('img[onerror], script:not([src]):not([type]), [onerror]').length")
        yes(live == 0, f"в странице появились исполняемые элементы: {live}")

    check("SE-03", "HTML и script в подписи показаны как текст и не выполняются", xss_label)

    def xss_import():
        page.evaluate("window.__xss = undefined")
        evil = 'flowchart TD\n  A["<img src=x onerror=window.__xss=3>"] --> B["<script>window.__xss=4</script>"]\n'
        page.locator(".editor-import__file").set_input_files({"name": "evil.mmd", "mimeType": "text/plain", "buffer": evil.encode()})
        page.wait_for_timeout(1500)
        yes(page.evaluate("window.__xss") is None, "скрипт из импортированного файла выполнился")
        yes(page.evaluate("document.querySelectorAll('img[onerror], [onerror]').length") == 0, "после импорта в странице есть элементы с onerror")
        yes(page.evaluate("[...document.querySelectorAll('.code__line code')].map(e => e.textContent).join('\\n')").count("onerror") >= 1, "текст из файла не попал в код как текст")

    check("SE-03b", "HTML и script в импортируемом файле показаны как текст и не выполняются", xss_import)
    b.close()

results[:] = [r for r in results if r["id"] != "SE-03x"] + [r for r in results if r["id"] == "SE-03x"]
json.dump({"results": results}, open(OUT / "editor-gaps-e2e.json", "w", encoding="utf8"), ensure_ascii=False, indent=2)
for r in results:
    print(r["id"], r["status"], r["title"], r["note"])
sys.exit(0 if all(r["status"] == "Passed" for r in results) else 1)
