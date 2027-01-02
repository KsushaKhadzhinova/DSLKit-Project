"""T110 test plan, group "account and AI": PR-06, QU-01, QU-02, AI-01, AI-02. Writes account-gaps-e2e.json. Needs the site on :5173 (or the address in argv[1]).
PR-06  a project in the trash is not brought back by a synchronisation (a fake server in the page), a restored one stays restored, a save under a trashed id is refused;
QU-01  the 21st new diagram of a day is refused with the beta message, the quota shows 20 of 20, saving the open ones still works;
QU-02  the quota renews at 00:00 UTC: 23:59 UTC still 20 of 20, 00:00 UTC the next day 0 of 20 and a new diagram is saved;
AI-01  the clarifying questions: the questions of the rules are on the screen at once, the questions of the AI (a mocked provider) come on top, five at most per round;
AI-02  the build without questions: a described diagram is built from one mocked answer, no clarify request is sent, and the mode without AI sends nothing at all.
The AI provider is a mock of /api/ai/*: no real key, no password and no external service."""
import json
import sys
from playwright.sync_api import sync_playwright
from e2e_env import OUT, answer, launch

base = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5173"
results = []

SIGN_IN = """() => { try { localStorage.setItem('dslkit.tour-done', 'true'); `dashboard templates docs expert decision`.split(` `).forEach((n) => localStorage.setItem(`dslkit.tour-done-` + n, `true`));
    if (localStorage.getItem('dslkit.accounts') === null) {
    localStorage.setItem('dslkit.accounts', JSON.stringify([{ id: 'e2e0000000000001', name: 'Test User', email: 'e2e@example.com', salt: '00', hash: '00', iterations: 1, role: 'user' }]));
    localStorage.setItem('dslkit.session', JSON.stringify({ userId: 'e2e0000000000001' }));
    localStorage.setItem('dslkit.seeded.e2e0000000000001', 'true'); } } catch (e) { /* storage unavailable */ } }"""
OWNER = "e2e0000000000001"
# The clock of the page: when sessionStorage e2e.t is set, Date.now() runs on from that moment (a test moves it across midnight UTC); it survives the navigation.
CLOCK = "(() => { const real = Date.now.bind(Date); const start = real(); Date.now = () => { const t = sessionStorage.getItem('e2e.t'); return t ? Number(t) + (real() - start) : real(); }; })()"


def check(id_, title, fn):
    try:
        fn()
        results.append({"id": id_, "kind": "account-gaps", "title": title, "status": "Passed", "note": ""})
    except Exception as e:  # noqa: BLE001
        results.append({"id": id_, "kind": "account-gaps", "title": title, "status": "Failed", "note": " ".join(str(e).splitlines()[:5])[:500]})


def yes(v, msg):
    if not v:
        raise AssertionError(msg)


def get(page, key):
    return page.evaluate("(k) => JSON.parse(localStorage.getItem(k) || 'null')", "dslkit." + key)


def projects(page):
    return get(page, "projects." + OWNER) or []


def code(page):
    return page.evaluate("[...document.querySelectorAll('.code__line code')].map(e=>e.textContent).join('\\n')")


def set_code(page, text):
    page.evaluate("""(t) => { const ol = document.querySelector('.code__lines'); ol.replaceChildren(...t.split(String.fromCharCode(10)).map(line => { const li = document.createElement('li'); li.className = 'code__line'; const c = document.createElement('code'); c.textContent = line; li.append(c); return li; })); }""", text)


# A server in the page: the same calls as the real API, kept in memory. The pull sees what the server holds, the queue sends what the user did.
SYNC = """async () => {
  const { getStorage } = await import('/js/utils/storage.js');
  const { createProjectStore } = await import('/js/storage/projects.js');
  const { createSync } = await import('/js/storage/server-sync.js');
  const storage = getStorage(window);
  const owner = 'sync-test';
  [`projects.${owner}`, `server.map.${owner}`, `server.queue.${owner}`].forEach((k) => storage.remove(k));
  const server = new Map();
  let serial = 0;
  const shape = (item) => ({ ...item, createdAt: new Date(item.created).toISOString(), updatedAt: new Date(item.updated).toISOString() });
  const api = {
    list: async ({ trashed = false } = {}) => ({ ok: true, items: [...server.values()].filter((item) => Boolean(item.trashedAt) === trashed).map(shape) }),
    create: async (body) => { const id = `srv${++serial}`; const item = { ...body, id, rev: 1, created: Date.now(), updated: Date.now() }; server.set(id, item); return { ok: true, existing: false, project: shape(item) }; },
    update: async (id, body) => { const item = server.get(id); Object.assign(item, body, { rev: item.rev + 1, updated: Date.now() }); return { ok: true, project: shape(item) }; },
    trash: async (id) => { server.get(id).trashedAt = new Date().toISOString(); return { ok: true }; },
    restore: async (id) => { const item = server.get(id); delete item.trashedAt; item.rev += 1; return { ok: true, project: shape(item) }; },
    remove: async (id) => { server.delete(id); return { ok: true }; },
  };
  const store = createProjectStore({ storage, owner });
  const sync = createSync({ api, store, storage, owner });
  const log = [];
  const state = (label) => log.push(`${label}: live=${store.list().length} trash=${store.listTrash().length}`);
  const saved = store.save({ title: 'Sync project', notation: 'idef0', source: 'diagram idef0 "Sync project"' });
  sync.changed(saved.id);
  await sync.flush();
  await sync.pull();
  state('uploaded');
  // The user deletes the project; the server still holds it alive until the queue is sent.
  store.trash(saved.id);
  sync.trashed(saved.id);
  await sync.pull();
  state('trashed, not yet sent');
  const refused = store.save({ id: saved.id, title: 'Sync project', notation: 'idef0', source: 'diagram idef0 "Another window"' });
  await sync.flush();
  await sync.pull();
  state('trashed, sent');
  await sync.pull();
  state('pulled again');
  // The user restores it; the server still holds it in the trash until the queue is sent.
  store.restore(saved.id);
  sync.restored(saved.id);
  await sync.pull();
  state('restored, not yet sent');
  await sync.flush();
  await sync.pull();
  state('restored, sent');
  [`projects.${owner}`, `server.map.${owner}`, `server.queue.${owner}`].forEach((k) => storage.remove(k));
  return { log, refused: refused ?? 'undefined' };
}"""


with sync_playwright() as p:
    b = launch(p)

    def profile():
        ctx = b.new_context(viewport={"width": 1366, "height": 800}, locale="ru-RU")
        ctx.add_init_script("(" + SIGN_IN + ")()")
        # The draft of the earlier opening is offered back on the next one; these scenarios begin each opening without it.
        ctx.add_init_script("Object.keys(localStorage).filter((k) => k.startsWith('dslkit.drafts')).forEach((k) => localStorage.removeItem(k))")
        ctx.add_init_script(CLOCK)
        return ctx

    def window(ctx, url):
        pg = ctx.new_page()
        pg.set_default_timeout(30000)
        pg.goto(base + url, wait_until="domcontentloaded")
        pg.wait_for_timeout(600)
        return pg

    # ---- PR-06
    ctx = profile()

    def trash_sync():
        pg = window(ctx, "/app/dashboard.html")
        r = pg.evaluate(SYNC)
        log = dict(line.split(": ", 1) for line in r["log"])
        yes(log["uploaded"] == "live=1 trash=0", "после загрузки: " + str(log))
        yes(log["trashed, not yet sent"] == "live=0 trash=1", "синхронизация вернула удалённый проект до отправки: " + str(log))
        yes(r["refused"] == "undefined", "сохранение под id из корзины не отклонено: " + str(r["refused"]))
        yes(log["trashed, sent"] == "live=0 trash=1" and log["pulled again"] == "live=0 trash=1", "удалённый проект воскрес после отправки: " + str(log))
        yes(log["restored, not yet sent"] == "live=1 trash=0", "синхронизация вернула в корзину восстановленный проект до отправки: " + str(log))
        yes(log["restored, sent"] == "live=1 trash=0", "восстановленный проект пропал после отправки: " + str(log))
        pg.close()

    check("PR-06", "Корзина: синхронизация не воскрешает удалённый проект и не прячет восстановленный, сохранение под id из корзины отклонено", trash_sync)

    def trash_reload():
        pg = window(ctx, "/app/editor.html?template=idef0")
        set_code(pg, 'diagram idef0 "Корзина"\nbox A1 "Один" {\n  input: In\n  output: Out\n}')
        pg.click('[data-action="save"]')
        pg.wait_for_timeout(500)
        pid = projects(pg)[0]["id"]
        pg.goto(base + "/app/dashboard.html")
        pg.wait_for_timeout(600)
        answer(pg, True)
        pg.locator(".project-list__item[data-project] .project-card__menu").first.click()
        pg.locator('.project-list__item[data-project] [data-act="remove"]').first.click()
        pg.wait_for_timeout(500)
        pg.reload()
        pg.wait_for_timeout(600)
        yes(pg.locator(".project-list__item[data-project]:visible").count() == 0, "после перезагрузки удалённый проект снова в списке")
        yes([x for x in projects(pg) if x["id"] == pid][0].get("trashedAt"), "в хранилище у удалённого проекта нет отметки корзины")
        pg.locator("[data-section=trash]").click()
        yes(pg.locator(".project-list__item[data-project]:visible").count() == 1, "в корзине нет удалённого проекта")
        pg.close()

    check("PR-06b", "Корзина: удалённый проект остаётся в корзине после перезагрузки страницы", trash_reload)
    ctx.close()

    # ---- QU-01, QU-02
    ctx = profile()
    DAY0 = "Date.UTC(2026, 11, 21, 23, 0, 0)"
    # The clock is set before the first page: a session that began in another time would end by its own rules.
    ctx.add_init_script(f"if (!sessionStorage.getItem('e2e.t')) sessionStorage.setItem('e2e.t', String({DAY0}))")
    pg = window(ctx, "/app/editor.html?template=idef0")
    names = []

    def new_one(n):
        pg.goto(base + "/app/editor.html?template=idef0", wait_until="domcontentloaded")
        pg.wait_for_timeout(400)
        set_code(pg, f'diagram idef0 "Квота {n}"\nbox A1 "Один" {{\n  input: In\n  output: Out\n}}')
        pg.click('[data-action="save"]')
        pg.wait_for_timeout(450)

    def quota_text():
        return pg.inner_text("#quota-text")

    def limit():
        for n in range(1, 21):
            new_one(n)
        yes(len(projects(pg)) == 20, f"двадцать диаграмм не сохранились: {len(projects(pg))}")
        yes("20 из 20" in quota_text(), "счётчик не показывает 20 из 20: " + quota_text())
        new_one(21)
        yes(len(projects(pg)) == 20, "21-я новая диаграмма сохранена сверх лимита")
        notice = pg.inner_text("body")
        yes("Лимит беты: 20 новых диаграмм в день" in notice, "нет сообщения о лимите беты")
        yes("20 из 20" in quota_text(), "после отказа счётчик изменился: " + quota_text())
        # What is already saved is not blocked: the open project is saved again.
        pg.goto(base + "/app/editor.html?p=" + projects(pg)[0]["id"], wait_until="domcontentloaded")
        pg.wait_for_timeout(500)
        before = projects(pg)[0]["rev"]
        set_code(pg, code(pg) + "\n// правка")
        pg.click('[data-action="save"]')
        pg.wait_for_timeout(450)
        yes([x for x in projects(pg) if x["rev"] > before], "сохранение уже созданного проекта заблокировано лимитом")

    check("QU-01", "Квота: двадцать новых диаграмм в день сохраняются, 21-я отклоняется с сообщением, созданные сохраняются как раньше", limit)

    def midnight():
        pg.evaluate("sessionStorage.setItem('e2e.t', String(Date.UTC(2026, 11, 21, 23, 59, 0)))"); pg.evaluate("localStorage.setItem('dslkit.session', JSON.stringify({ userId: 'e2e0000000000001' }))")
        pg.goto(base + "/app/dashboard.html")
        pg.wait_for_timeout(500)
        yes("20 из 20" in pg.inner_text(".app-nav__quota-text"), "до полуночи UTC счётчик не 20 из 20: " + pg.inner_text(".app-nav__quota-text"))
        pg.evaluate("sessionStorage.setItem('e2e.t', String(Date.UTC(2026, 11, 22, 0, 0, 10)))"); pg.evaluate("localStorage.setItem('dslkit.session', JSON.stringify({ userId: 'e2e0000000000001' }))")
        pg.goto(base + "/app/dashboard.html")
        pg.wait_for_timeout(500)
        yes("0 из 20" in pg.inner_text(".app-nav__quota-text"), "после полуночи UTC счётчик не сброшен: " + pg.inner_text(".app-nav__quota-text"))
        before = len(projects(pg))
        new_one(22)
        yes(len(projects(pg)) == before + 1, "после полуночи UTC новая диаграмма не сохранилась")
        yes("1 из 20" in quota_text(), "после сохранения счётчик не 1 из 20: " + quota_text())

    check("QU-02", "Квота: граница суток по UTC, до 00:00 счётчик 20 из 20, после 00:00 счётчик 0 из 20 и новая диаграмма сохраняется", midnight)
    ctx.close()

    # ---- AI-01, AI-02
    ctx = profile()
    calls = {"status": 0, "clarify": [], "generate": []}
    template = {}

    def provider(route):
        request = route.request
        url = request.url
        body = json.loads(request.post_data or "{}") if request.method == "POST" else {}
        if url.endswith("/api/ai/status"):
            calls["status"] += 1
            return route.fulfill(json={"available": True, "model": "mock-model", "maxImageMb": 5})
        if url.endswith("/api/ai/clarify"):
            calls["clarify"].append(body)
            if body.get("step") == "questions":
                extra = [{"id": f"ai-{i}", "kind": "text", "text": {"ru": f"Вопрос ИИ {i}?", "en": f"AI question {i}?"}, "options": [], "priority": 2, "target": {"line": 0, "id": ""}} for i in range(1, 6)]
                return route.fulfill(json={"questions": extra})
            return route.fulfill(json={"ok": False})
        if url.endswith("/api/ai/generate"):
            calls["generate"].append(body)
            return route.fulfill(json={"code": template["bpmn"], "attempts": 1, "warnings": []})
        return route.continue_()

    ctx.route("**/api/ai/**", provider)
    # The answer of the AI about questions comes late (0.8 s), the page must not wait for it with its own questions.
    ctx.add_init_script("(() => { const real = window.fetch.bind(window); window.fetch = async (...a) => { const r = await real(...a); if (String(a[0]).endsWith('/api/ai/clarify') && String(a[1] && a[1].body).includes('questions')) await new Promise((done) => setTimeout(done, 800)); return r; }; })()")
    pg = window(ctx, "/app/editor.html?template=idef0")
    template["bpmn"] = pg.evaluate("import('/js/notations/index.js').then((m) => m.TEMPLATES.bpmn)")

    def with_questions():
        set_code(pg, template["bpmn"] + '\ntask lonely "Alone"\n')
        pg.wait_for_timeout(600)
        pg.evaluate("document.querySelector('[data-clarify-open]').click()")
        pg.wait_for_selector(".clarify:not([hidden]) .clarify__count")
        first = pg.inner_text(".clarify__count")
        yes("из 1" in first, "вопросы по правилам не показаны сразу: " + first)
        pg.wait_for_function("() => document.querySelector('.clarify__count').innerText.includes('из 6')", timeout=8000)
        yes([c for c in calls["clarify"] if c.get("step") == "questions"], "запрос вопросов ИИ не отправлен")
        yes(pg.evaluate("document.querySelector('.clarify__bar').max") == 6, "в одном раунде не 1 + 5 вопросов")
        pg.evaluate("document.querySelector('.clarify').hidden = true")

    check("AI-01", "ИИ-вопросы: вопросы по правилам показаны сразу, вопросы ИИ (мок) добавлены параллельно, не больше пяти за раунд", with_questions)

    def without_questions():
        clarify_before = len(calls["clarify"])
        pg.goto(base + "/app/editor.html?template=idef0", wait_until="domcontentloaded")
        pg.wait_for_timeout(600)
        pg.evaluate("document.querySelector('[data-auto-open]').click()")
        pg.wait_for_selector(".auto:not(.clarify):not([hidden]) .auto__text")
        pg.fill(".auto:not(.clarify) .auto__text", "Сделай диаграмму заказа: получить заказ, проверить наличие, отправить товар")
        pg.locator(".auto:not(.clarify) .button--primary").first.click()
        pg.wait_for_function("() => document.querySelector('.auto__preview').textContent.includes('diagram bpmn')", timeout=8000)
        yes(len(calls["generate"]) == 1 and calls["generate"][0]["mode"] == "idea", "запрос к ИИ не отправлен или режим не «Описание»: " + str(calls["generate"]))
        yes(len(calls["clarify"]) == clarify_before, "в режиме без вопросов отправлен запрос уточнений")
        pg.locator(".auto:not(.clarify) .auto__actions >> text=Вставить в редактор").click()
        pg.wait_for_timeout(500)
        yes(code(pg).startswith("diagram bpmn"), "построенная диаграмма не вставлена в код")

    check("AI-02", "Построение без вопросов: одно описание, один ответ мока, уточняющих запросов нет, диаграмма вставляется", without_questions)

    def without_ai():
        generate_before = len(calls["generate"])
        pg.goto(base + "/app/editor.html?template=idef0", wait_until="domcontentloaded")
        pg.wait_for_timeout(600)
        pg.evaluate("document.querySelector('[data-auto-open]').click()")
        pg.wait_for_selector(".auto:not(.clarify):not([hidden]) .auto__text")
        pg.wait_for_selector(".auto:not(.clarify) .auto__check:not([hidden])")
        pg.check(".auto:not(.clarify) .auto__check input")
        pg.fill(".auto:not(.clarify) .auto__text", "Процесс заказа BPMN: начало, проверить заказ, отправить товар, конец")
        pg.locator(".auto:not(.clarify) .button--primary").first.click()
        pg.wait_for_timeout(1500)
        yes(len(calls["generate"]) == generate_before, "в режиме «Без ИИ: по правилам» отправлен запрос к ИИ")
        yes(pg.evaluate("document.querySelector('.auto__preview').textContent").strip() != "" or pg.inner_text(".auto:not(.clarify) .auto__status").strip() != "", "режим по правилам не дал ни результата, ни сообщения")

    check("AI-02b", "Режим «Без ИИ: по правилам»: запрос к ИИ не отправляется, результат или сообщение есть", without_ai)
    ctx.close()
    b.close()

json.dump({"results": results}, open(OUT / "account-gaps-e2e.json", "w", encoding="utf8"), ensure_ascii=False, indent=2)
for r in results:
    print(r["id"], r["status"], r["title"], r["note"])
sys.exit(0 if all(r["status"] == "Passed" for r in results) else 1)
