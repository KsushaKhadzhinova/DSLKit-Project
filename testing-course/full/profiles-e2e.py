"""T001.4: two browser profiles and two windows of one profile. Writes profiles-e2e.json. Needs the site on :5173 (or the address in argv[1]).
a) two isolated contexts (two profiles): drafts, projects, consent, language, theme and the daily quota do not mix;
b) two windows of one profile: a save in one conflicts with a save in the other, the user sees a clear question and nothing is lost; the other window follows through the storage event;
c) a window closed in the middle of editing: the text is saved or kept as a draft and comes back after the reopening."""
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
OWNER = "e2e0000000000001"


def check(id_, title, fn):
    try:
        fn()
        results.append({"id": id_, "kind": "profiles", "title": title, "status": "Passed", "note": ""})
    except Exception as e:  # noqa: BLE001
        results.append({"id": id_, "kind": "profiles", "title": title, "status": "Failed", "note": " ".join(str(e).splitlines()[:5])[:500]})


def yes(v, msg):
    if not v:
        raise AssertionError(msg)


def leave(page):
    # Leaving the page sends pagehide in every engine; Playwright Firefox sends nothing when a tab is closed with run_before_unload.
    page.goto("about:blank")
    page.close()


def get(page, key):
    return page.evaluate("(k) => JSON.parse(localStorage.getItem(k) || 'null')", "dslkit." + key)


def projects(page):
    return get(page, "projects." + OWNER) or []


def code(page):
    return page.evaluate("[...document.querySelectorAll('.code__line code')].map(e=>e.textContent).join('\\n')")


def set_code(page, text):
    page.evaluate("""(t) => { const ol = document.querySelector('.code__lines'); ol.replaceChildren(...t.split(String.fromCharCode(10)).map(line => { const li = document.createElement('li'); li.className = 'code__line'; const c = document.createElement('code'); c.textContent = line; li.append(c); return li; })); }""", text)


with sync_playwright() as p:
    b = launch(p)

    def profile():
        ctx = b.new_context(viewport={"width": 1366, "height": 800}, locale="ru-RU")
        ctx.add_init_script("(" + SIGN_IN + ")()")
        return ctx

    def window(ctx, url):
        pg = ctx.new_page()
        pg.set_default_timeout(15000)
        pg.goto(base + url, wait_until="domcontentloaded")
        pg.wait_for_timeout(500)
        return pg

    def save_new(pg, text):
        set_code(pg, text)
        pg.click('[data-action="save"]')
        pg.wait_for_timeout(400)
        yes("p=" in pg.url, "проект не получил адрес: " + pg.url)

    # ---- a) two profiles
    def isolated():
        ca, cb = profile(), profile()
        a = window(ca, "/app/editor.html?template=idef0")
        save_new(a, 'diagram idef0 "Профиль А"\nbox A1 "Один" {\n  input: In\n  output: Out\n}')
        a.evaluate("""() => { localStorage.setItem('dslkit.analytics-consent', JSON.stringify('granted')); localStorage.setItem('dslkit.lang', JSON.stringify('en'));
            localStorage.setItem('dslkit.theme.e2e0000000000001', JSON.stringify('dark')); localStorage.setItem('dslkit.drafts.e2e0000000000001', JSON.stringify({ new: { source: 'draft of A', at: Date.now(), rev: 0 } })); }""")
        bb = window(cb, "/app/dashboard.html")
        mixed = bb.evaluate("() => Object.keys(localStorage).filter(k => /analytics-consent|lang$|theme|drafts|projects/.test(k)).map(k => k + '=' + localStorage.getItem(k))")
        yes(not [m for m in mixed if "Профиль" in m or "draft of A" in m or "granted" in m or "dark" in m or "=\"en\"" in m], f"данные профиля А видны в Б: {mixed}")
        yes(projects(bb) == [], "проекты А видны в Б")
        yes(get(bb, "drafts." + OWNER) is None, "черновик А виден в Б")
        yes(get(bb, "analytics-consent") is None, "согласие А видно в Б")
        yes(bb.evaluate("document.documentElement.dataset.theme || ''") != "dark", "тема А применена в Б")
        a.goto(base + "/app/dashboard.html")
        a.wait_for_timeout(500)
        qa, qb = a.inner_text(".app-nav__quota-text"), bb.inner_text(".app-nav__quota-text")
        yes("1 из" in qa and "0 из" in qb, f"квота смешалась: А «{qa}», Б «{qb}»")
        save_new(window(cb, "/app/editor.html?template=idef0"), 'diagram idef0 "Профиль Б"\nbox B1 "Два" {\n  input: In\n  output: Out\n}')
        yes([x["title"] for x in projects(a)] == ["Профиль А"], "в А появился проект Б: " + str([x["title"] for x in projects(a)]))
        ca.close()
        cb.close()

    check("PR-01", "Два профиля: проекты, черновик, согласие на аналитику, язык, тема и квота не смешиваются", isolated)

    # ---- b) two windows of one profile
    ctx = profile()
    w1 = window(ctx, "/app/editor.html?template=idef0")
    save_new(w1, 'diagram idef0 "Общий"\nbox A1 "Один" {\n  input: In\n  output: Out\n}')
    url = w1.url.replace(base, "")
    w2 = window(ctx, url)
    dash = window(ctx, "/app/dashboard.html")

    def conflict():
        yes(code(w2).startswith("diagram idef0"), "второе окно не открыло проект")
        set_code(w1, 'diagram idef0 "Общий"\nbox A1 "Из первого окна" {\n  input: In\n  output: Out\n}')
        w1.click('[data-action="save"]')
        w1.wait_for_timeout(400)
        yes(projects(w1)[0]["rev"] == 2, "первое окно не сохранило")
        set_code(w2, 'diagram idef0 "Общий"\nbox A1 "Из второго окна" {\n  input: In\n  output: Out\n}')
        w2.click('[data-action="save"]')
        w2.wait_for_selector(".dialog")
        text = w2.inner_text(".dialog")
        yes("изменён в другой вкладке или окне" in text, "нет понятного сообщения: " + text)
        yes("Отличается текст диаграммы" in text, "не сказано, что отличается: " + text)
        yes(all(w in text for w in ("Оставить мой", "Оставить чужой", "копи")) or w2.locator(".dialog button").count() >= 3, "нет трёх вариантов ответа: " + text)
        yes("Из первого окна" in projects(w2)[0]["source"], "до ответа текст первого окна затёрт")
        yes("Из второго окна" in (get(w2, "drafts." + OWNER) or {}).get(url.split("p=")[1].split("&")[0], {}).get("source", ""), "текст второго окна не сохранён в черновик до ответа")
        w2.click(".dialog >> text=Оставить мой")
        w2.wait_for_timeout(500)
        saved = projects(w2)
        yes(len(saved) == 1 and "Из второго окна" in saved[0]["source"] and saved[0]["rev"] == 3, "выбор «Оставить мой» не записан: " + json.dumps(saved, ensure_ascii=False)[:200])

    check("PR-02", "Два окна: сохранение поверх чужого даёт понятный вопрос, до ответа ничего не потеряно, ответ записывается", conflict)

    def follows():
        # The dashboard of the third window follows through the storage event, no reload.
        dash.wait_for_timeout(600)
        yes("Общий" in dash.inner_text(".project-list"), "список во втором окне не видит проект")
        w3 = window(ctx, "/app/editor.html?template=idef0")
        save_new(w3, 'diagram idef0 "Из третьего окна"\nbox A1 "X" {\n  input: In\n  output: Out\n}')
        dash.wait_for_function("document.querySelector('.project-list').innerText.includes('Из третьего окна')", timeout=6000)
        yes(len(projects(dash)) == 2, "потеряно число проектов: " + str(len(projects(dash))))
        w3.close()

    check("PR-03", "Два окна: проект, сохранённый в одном окне, появляется в списке другого без перезагрузки, ничего не теряется", follows)

    # ---- c) a tab closed while editing
    def closed():
        pg = window(ctx, url)
        set_code(pg, 'diagram idef0 "Общий"\nbox A1 "Закрыто на лету" {\n  input: In\n  output: Out\n}')
        leave(pg)
        pg2 = window(ctx, url)
        stored = [x for x in projects(pg2) if x["title"] == "Общий"][0]
        draft = (get(pg2, "drafts." + OWNER) or {})
        kept = "Закрыто на лету" in stored["source"] or any("Закрыто на лету" in d.get("source", "") for d in draft.values())
        yes(kept, "правка при закрытии вкладки потеряна")
        shown = "Закрыто на лету" in code(pg2) or pg2.locator(".dialog").count() > 0
        yes(shown, "после повторного открытия нет ни правки, ни вопроса про черновик")
        pg2.close()

    check("PR-04", "Закрытие вкладки сразу после правки: текст сохранён или лежит в черновике, после повторного открытия он возвращается", closed)

    def closed_during_save():
        pg = window(ctx, "/app/editor.html?template=idef0")
        set_code(pg, 'diagram idef0 "Закрыто при сохранении"\nbox A1 "X" {\n  input: In\n  output: Out\n}')
        pg.evaluate("document.querySelector('[data-action=save]').click()")
        leave(pg)
        pg2 = window(ctx, "/app/dashboard.html")
        titles = [x["title"] for x in projects(pg2)]
        yes(titles.count("Закрыто при сохранении") == 1, "проект сохранён не один раз или потерян: " + str(titles))
        yes(all(isinstance(x.get("source"), str) and x["source"] for x in projects(pg2)), "в хранилище повреждённая запись")
        pg2.reload()
        pg2.wait_for_timeout(400)
        yes("Закрыто при сохранении" in pg2.inner_text(".project-list"), "после повторного открытия проекта нет в списке")

    check("PR-05", "Закрытие вкладки в момент сохранения: проект записан целиком один раз, список после повторного открытия цел", closed_during_save)
    ctx.close()
    b.close()

json.dump({"results": results}, open(OUT / "profiles-e2e.json", "w", encoding="utf8"), ensure_ascii=False, indent=2)
for r in results:
    print(r["id"], r["status"], r["title"], r["note"])
sys.exit(0 if all(r["status"] == "Passed" for r in results) else 1)
