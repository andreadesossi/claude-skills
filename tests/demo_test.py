"""Uses every function of demo/ in a real browser. Usage: python3 tests/demo_test.py
Needs: pip install playwright && playwright install chromium"""
import http.server, json, pathlib, re, shutil, socketserver, tempfile, threading
from playwright.sync_api import sync_playwright

www = pathlib.Path(tempfile.mkdtemp()); site = www / "demo"
shutil.copytree(pathlib.Path(__file__).parent.parent / "demo", site)
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=str(www), **k)
    def log_message(s, *a): pass
class S(socketserver.ThreadingTCPServer): allow_reuse_address = True; daemon_threads = True
srv = S(("127.0.0.1", 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f"http://localhost:{srv.server_address[1]}/demo/"
fails = 0
def check(name, ok, info=""):
    global fails; fails += not ok; print(("PASS  " if ok else "FAIL  ") + name + ("" if ok else f"\n        {info}"))

LAYOUT = """() => { const bad = []; if (document.documentElement.scrollWidth > innerWidth) bad.push('scrolls sideways ' + document.documentElement.scrollWidth);
  for (const b of document.querySelectorAll('button, input, textarea')) { const r = b.getBoundingClientRect(); if (r.width && (r.height < 44 || r.width < 44 && !b.matches('.dot'))) bad.push(`${b.textContent || b.id} ${r.width}x${r.height}`); }
  return bad }"""
CONTRAST = """() => { const rgb = s => s.match(/[\\d.]+/g).map(Number), lum = c => { const f = c.slice(0, 3).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2] };
  const bad = []; for (const el of document.querySelectorAll('body *')) { if (![...el.childNodes].some(n => n.nodeType === 3 && n.data.trim()) || !el.getClientRects().length || el.closest(':disabled')) continue;
    let p = el, bg; while (p && ((bg = rgb(getComputedStyle(p).backgroundColor))[3] === 0)) p = p.parentElement;
    const [a, b] = [lum(rgb(getComputedStyle(el).color)), lum(bg)].sort((x, y) => y - x), c = (a + .05) / (b + .05); if (c < 4.5) bad.push(`${el.textContent.trim().slice(0, 30)} ${c.toFixed(2)}`) }
  return bad }"""

with sync_playwright() as pw:
    b = pw.chromium.launch(); c = b.new_context(viewport={"width": 390, "height": 844}, accept_downloads=True); p = c.new_page(); errors = []
    p.set_default_timeout(5000)
    p.on("pageerror", lambda e: errors.append(str(e))); p.on("console", lambda m: m.type == "error" and errors.append(m.text))
    tab = lambda name: p.click(f"nav >> text={name}")
    def upload(text): tab("Settings"); p.click("text=Import a backup file"); p.set_input_files("dialog input", {"name": "b.json", "mimeType": "application/json", "buffer": text.encode()})
    p.goto(URL); p.wait_for_selector("nav button")
    check("starts empty and says what to do", p.is_visible("text=Write your first task") and not p.query_selector("main .task"))
    # tasks
    p.fill("#new-task", "Caffè <b>x</b>"); p.keyboard.press("Enter"); p.wait_for_selector(".task")
    check("a task is added with Enter, as plain text", p.inner_text(".task .grow .grow") == "Caffè <b>x</b>" and p.input_value("#new-task") == "")
    p.click("[aria-label^='Edit Caff']"); p.fill("dialog input[type=date]", "2099-01-05"); p.fill("dialog input[type=time]", "09:30"); p.click("dialog >> text=Save"); p.wait_for_selector("h2:text('Later')")
    check("day and time are saved, the task moves to Later", "09:30" in p.inner_text(".task"), p.inner_text(".task"))
    with p.expect_download() as d: tab("Settings"); p.click("text=Calendar file"); p.click("button:text-is('Try one')")
    ics = pathlib.Path(d.value.path()).read_bytes().decode()
    check("calendar file has the task, its local time and an alert", all(x in ics for x in ("DTSTART:20990105T093000\r\n", "SUMMARY:Caffè <b>x</b>", "BEGIN:VALARM")), ics)
    p.click("dialog >> text=Close"); tab("Home"); p.click(".box"); p.wait_for_selector(".box[aria-checked=true]"); check("a task can be ticked", True)
    # habits
    tab("Habits"); p.click("text=Add a habit"); p.fill("dialog input", "Read"); p.click("dialog >> text=Save"); p.click(".dot.today"); p.wait_for_selector(".dot.today[aria-pressed=true]")
    tab("Home"); check("a habit ticked in Habits shows on Today", p.get_attribute(".chip", "aria-pressed") == "true" and p.is_visible("text=1 of 1 done"))
    p.click(".chip"); p.wait_for_selector(".chip[aria-pressed=false]"); p.click(".chip"); p.wait_for_selector(".chip[aria-pressed=true]")
    tab("Tools"); p.click("text=Streaks"); check("streak is counted", re.search(r"Read\s+1\s+1", p.inner_text("dialog table")), p.inner_text("dialog")); p.click("dialog >> text=Close")
    # tools
    p.click("[aria-label=Start]"); p.wait_for_function("document.querySelector('#focus-time').textContent < '25:00'"); p.reload(); tab("Tools")
    check("the timer keeps running after the app is reopened", p.inner_text("#focus-time") < "25:00" and p.is_visible("[aria-label=Pause]")); p.click("[aria-label=Pause]"); p.click("text=Reset")
    check("the timer resets", p.inner_text("#focus-time") == "25:00")
    p.click("text=Quick note"); p.fill("dialog textarea", "An idea"); p.click("dialog >> text=Save"); p.click("text=Daily reflection"); p.fill("dialog textarea", "A walk"); p.click("dialog >> text=Save")
    p.wait_for_selector("text=A walk"); check("note and reflection are saved", p.is_visible("text=An idea"))
    # backup
    with p.expect_download() as d: p.click("text=Export")
    backup = pathlib.Path(d.value.path()).read_text(); p.click("dialog >> text=OK"); check("backup date is shown", not p.is_visible("text=never"))
    tab("Home"); p.click("[aria-label^='Edit Caff']"); p.click("dialog >> text=Delete"); p.wait_for_selector(".task", state="detached")
    upload("hello"); check("a wrong file is refused", p.wait_for_selector("text=This file can't be used") is not None); p.click("dialog >> text=Close")
    upload(backup); p.wait_for_selector("text=What would change"); p.click("dialog >> text=Cancel"); tab("Home"); check("nothing is imported before the choice", not p.query_selector("main .task"))
    upload(backup); p.click("dialog button:text-is('Replace')"); p.wait_for_selector("dialog", state="hidden"); tab("Home"); check("replace brings the deleted task back", p.query_selector("main .task") is not None)
    tab("Settings"); p.click("text=Safety copies"); p.click("dialog >> text=Restore"); p.wait_for_selector("dialog", state="hidden"); tab("Home"); check("the safety copy undoes the import", not p.query_selector("main .task"))
    # sample data
    tab("Settings"); p.click("text=Add sample data"); p.wait_for_selector("text=Remove sample data"); tab("Home"); check("sample data is marked", p.is_visible(".sample") and p.is_visible("text=Study group"))
    # layout, looks
    bad = []
    for width, size in ((390, "16px"), (320, "16px"), (320, "32px")):
        p.set_viewport_size({"width": width, "height": 844}); p.evaluate(f"document.documentElement.style.fontSize = '{size}'")
        for t in ("Home", "Habits", "Tools", "Settings"): tab(t); bad += [f"{width} {size} {t}: {x}" for x in p.evaluate(LAYOUT)]
    check("no sideways scrolling, touch targets of 44 px, also at 320 px and 200% text", not bad, bad)
    p.evaluate("document.documentElement.style.fontSize = ''"); p.set_viewport_size({"width": 390, "height": 844}); bad = []
    for theme in ("Light", "Dark"):
        for accent in ("sage", "blue", "terracotta"):
            tab("Settings"); p.click(f"button:text-is('{theme}')"); p.click(f"[aria-label={accent}]"); p.wait_for_selector(f"html[data-theme={theme.lower()}][data-accent={accent}]")
            for t in ("Home", "Habits", "Tools", "Settings"): tab(t); bad += [f"{theme} {accent} {t}: {x}" for x in p.evaluate(CONTRAST)]
    check("text contrast is at least 4.5:1 in every look", not bad, bad)
    # offline, then clean up
    p.wait_for_function("navigator.serviceWorker.controller", timeout=10000); site.rename(www / "away"); c.set_offline(True); p.reload(); p.wait_for_selector("text=Study group")
    check("opens offline with everything in it", p.is_visible(".chip:text('Read')")); c.set_offline(False)
    tab("Settings"); p.click("text=Remove sample data"); p.wait_for_selector("text=Add sample data"); tab("Home")
    check("removing sample data keeps the person's own", p.locator(".chip").count() == 1 and not p.is_visible(".sample"))
    check("no errors in the console", not errors, errors); b.close()
srv.shutdown(); print(f"\n{fails} FAILED" if fails else "\nAll demo tests passed (Chromium only)."); raise SystemExit(bool(fails))
