"""Real IndexedDB, real service worker, two real windows. Usage: python3 tests/browser_test.py
Needs: pip install playwright && playwright install chromium"""
import http.server, os, pathlib, shutil, socketserver, tempfile, threading, time
from playwright.sync_api import sync_playwright

here = pathlib.Path(__file__).parent
www = pathlib.Path(tempfile.mkdtemp()); site = www / "p"
fails = 0
def check(name, ok, info=""):
    global fails; fails += not ok; print(("PASS  " if ok else "FAIL  ") + name + ("" if ok else f"\n        {info}"))
def publish(src, edit=None):
    shutil.rmtree(site, ignore_errors=True); shutil.copytree(src, site)
    if src.name == "demo-app": shutil.copy(here.parent / "lifeplanner-architect/assets/data-core.js", site)
    for file, a, b in edit or []:
        t = (site / file).read_text(); assert a in t, (file, a); (site / file).write_text(t.replace(a, b, 1))
    stamp[0] += 60  # each release gets a later file date: after a git clone or unzip they are all equal, and the test server would answer "not modified"
    for f in site.iterdir(): os.utime(f, (stamp[0], stamp[0]))
stamp = [time.time() - 86400]
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=str(www), **k)
    def log_message(s, *a): pass
    def end_headers(s): s.send_header("Cache-Control", "max-age=600"); super().end_headers()  # like GitHub Pages
class S(socketserver.ThreadingTCPServer): allow_reuse_address = True; daemon_threads = True
srv = S(("127.0.0.1", 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f"http://localhost:{srv.server_address[1]}/p/index.html"
OLD = """async () => { const d = await new Promise(r => { const q = indexedDB.open("myPlanner"); q.onsuccess = () => r(q.result); });
  const all = n => new Promise(r => { d.transaction(n).objectStore(n).getAll().onsuccess = e => r(e.target.result); }); const out = { tasks: await all("tasks"), habits: await all("habits") }; d.close(); return out; }"""
ready = lambda p: p.wait_for_function("window.demo", timeout=15000)
def reload_until_new(p):
    for n in (1, 2):
        p.reload(); p.wait_for_timeout(3500)  # the browser looks for updates a little after loading
        if p.evaluate("!!window.demo"): return n
    return None

with sync_playwright() as pw:
    b = pw.chromium.launch(); c = b.new_context(accept_downloads=True); p = c.new_page(); errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    # 1. an app in use, updated in place
    publish(here / "old-app"); p.goto(URL); p.wait_for_timeout(500)
    for t, cat, due in (("Pay rent", "Home", "2027-01-01"), ("Caffè ☕ <b>x</b>", "a, b", ""), ("Plain", "", "")):
        p.fill("#title", t); p.fill("#category", cat); p.fill("#due", due); p.click("#add button"); p.wait_for_timeout(150)
    p.fill("#habit", "Read"); p.click("#addHabit button"); p.wait_for_timeout(200)
    p.locator("#tasks input").first.check(); p.wait_for_timeout(200); p.locator("#habits input").first.check(); p.wait_for_timeout(200)
    old = p.evaluate(OLD); publish(here / "demo-app"); n = reload_until_new(p)
    new = p.evaluate("(async () => (await demo.adapter.get('current')).data)()") if n else {}
    want = [{"title": t["title"], "tags": [t["category"]] if t["category"] else [], "due": t["due"], "done": t["done"], "created": t["created"], "dueTime": None} for t in old["tasks"]]
    got = [{k: v for k, v in t.items() if k not in ("id", "updatedAt")} for t in new.get("todos", [])]
    check(f"old app updated in place ({n} reloads): every task field is right", got == want, [got, want])
    check("habit ticks became check-ins", [x["day"] for x in new.get("checkins", [])] == old["habits"][0]["days"], new.get("checkins"))
    check("the old app's own storage is untouched", p.evaluate(OLD) == old)
    # 2. reload, offline, later update
    p.evaluate("demo.store.add('todos', {title:'New one', tags:['x'], due:null, dueTime:'09:30', done:false, created:1}, 'n1')")
    p.evaluate("demo.store.remove('todos', '3')"); before = p.evaluate("demo.adapter.get('current')")
    p.reload(); ready(p); check("identical after a reload", p.evaluate("demo.adapter.get('current')") == before)
    keep = URL; srv_ok = site.rename(www / "away"); c.set_offline(True); p.reload(); ready(p)
    check("identical offline, with the server's files gone", p.evaluate("demo.adapter.get('current')") == before and "New one" in p.inner_text("#list"))
    c.set_offline(False); (www / "away").rename(site)
    publish(here / "demo-app", [("sw.js", "RELEASE = 1", "RELEASE = 2"), ("data-config.js", "schemaVersion: 3", "schemaVersion: 4"),
        ("data-config.js", "  migrations: {\n", "  migrations: {\n    4: { changes: { todos: ['star'] }, run: d => ({ ...d, todos: d.todos.map(t => ({ ...t, star: false })) }) },\n"),
        ("data-config.js", "todos: r => ", "todos: r => yesNo(r.star) && ")])
    for n in (1, 2):
        p.reload(); ready(p); p.wait_for_timeout(3500)
        if p.evaluate("demo.config.schemaVersion") == 4: break
    after = p.evaluate("demo.adapter.get('current')")
    strip = lambda l: [{k: v for k, v in t.items() if k != "star"} for t in l]
    by_id = lambda l: sorted(l, key=lambda t: t["id"]); live = lambda s: [t["id"] for t in s["data"]["todos"] if not t.get("deleted")]  # deletion markers have no position
    check(f"a later update ({n} reloads) keeps contents and deleted items", after["schemaVersion"] == 4 and by_id(strip(after["data"]["todos"])) == by_id(before["data"]["todos"]) and live(after) == live(before) and after["data"]["checkins"] == before["data"]["checkins"], after)
    # 3. two windows
    q = c.new_page(); q.goto(URL); ready(q); p.evaluate("demo.store.refresh()")
    add = "demo.store.add('todos', {title:%s, tags:[], due:null, dueTime:null, done:false, created:1, star:false}, %s)"
    p.evaluate(f"window.w = Promise.all(Array.from({{length:20}}, (_, i) => {add % ('`p${i}`', '`p${i}`')})); 0"); q.evaluate(f"window.w = Promise.all(Array.from({{length:20}}, (_, i) => {add % ('`q${i}`', '`q${i}`')})); 0")
    p.evaluate("window.w.then(()=>0)"); q.evaluate("window.w.then(()=>0)")
    ids = p.evaluate("(async()=>{await demo.store.refresh(); return demo.store.list('todos').map(t=>t.id)})()")
    check("40 items added from two windows at once are all there", all(f"{w}{i}" in ids for w in "pq" for i in range(20)), ids)
    q.evaluate("demo.store.refresh()"); p.evaluate("demo.store.change('todos','p1',{title:'by p'})")
    code = q.evaluate("demo.store.change('todos','p1',{title:'by q'}).then(()=>'written', e=>e.code)")
    check("the same title changed in two windows is a conflict", code == "conflict", code)
    p.evaluate("(async()=>{window.file=demo.store.exportText(); window.pv=await demo.store.previewImport(file)})()"); q.evaluate(add % ("'late'", "'late'"))
    code = p.evaluate("demo.store.applyImport(pv,'replace').then(()=>'written', e=>e.code)")
    check("replace is stopped when another window wrote after the preview", code == "conflict", code)
    r = p.evaluate("(async()=>{await demo.store.applyImport(await demo.store.previewImport(file),'replace'); const k=(await demo.store.copies())[0]; const s=await demo.adapter.get(k.key); return [k.reason, s.state.data.todos.some(t=>t.id==='late'), demo.store.list('todos').some(t=>t.id==='late')]})()")
    check("the copy before replacing holds the other window's item", r == ["before-import", True, False], r); q.close()
    # 4. failure in the middle, damage, repair
    r = p.evaluate("""(async()=>{ const a=demo.adapter, k0=(await a.keys()).length, s0=JSON.stringify(await a.get('current'));
      const e=await a.update('current', c=>({...c, f:()=>1}), c=>({key:'copy:9:x', value:c})).then(()=>null,e=>e.name);
      return [e, (await a.keys()).length===k0, JSON.stringify(await a.get('current'))===s0] })()""")
    check("a write that fails halfway leaves neither data nor copy behind", r == ["DataCloneError", True, True], r)
    p.evaluate("demo.adapter.update('current', c => { c.data.todos[0].title = 7; return c })"); p.reload(); ready(p)
    r = p.evaluate("""(async()=>{ const s=demo.store, st=s.status, k=(await s.copies()).find(c=>c.usable); await s.restoreCopy(k.key); const now=s.status;
      const damagedKept=(await demo.adapter.get((await s.copies())[0].key)).state.data.todos[0].title===7; return [st, now, damagedKept] })()""")
    p.reload(); ready(p); check("damaged storage is repaired and stays usable after a reload", r == ["damaged", "ok", True] and p.evaluate("demo.store.status") == "ok", r)
    # 5. backup file through a real download, into an empty phone
    with p.expect_download() as d: p.evaluate("demo.core.saveFile(demo.store.exportText(), 'planner-backup.json')")
    text = pathlib.Path(d.value.path()).read_text(); data = p.evaluate("(async()=>(await demo.adapter.get('current')).data)()")
    c2 = b.new_context(); z = c2.new_page(); z.goto(URL); ready(z)
    z.evaluate("async t => { const v = await demo.store.previewImport(t); await demo.store.applyImport(v, 'replace') }", text)
    check("backup file imported into an empty app: identical data", z.evaluate("(async()=>(await demo.adapter.get('current')).data)()") == data)
    r = z.evaluate("demo.core.requestPersistence()"); check(f"requestPersistence gives a clear answer ({r})", r in ("granted", "denied", "unavailable"), r)
    # 6. earlier app unreadable
    r = z.evaluate("""(async()=>{ const a=await demo.core.idbAdapter('planner-unread1'); const s=await demo.core.openStore({...demo.config, legacy:{read:async()=>{throw new Error('blocked')},convert:x=>x}}, a);
      let t; try { s.exportText(); t='exported' } catch(e) { t='refused' } return [s.status, s.exportInfo().available, t, (await a.keys()).length] })()""")
    check("no empty export when the earlier app can't be read", r == ["migration-failed", False, "refused", 0], r)
    check("no page errors", not errors, errors); b.close()
srv.shutdown(); print(f"\n{fails} FAILED" if fails else "\nAll browser tests passed (Chromium only)."); raise SystemExit(bool(fails))
