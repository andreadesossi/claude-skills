import { openStore, idbAdapter, saveFile, requestPersistence, localDay } from "./data-core.js";
import { config } from "./data-config.js";

const $ = s => document.querySelector(s);
const root = document.documentElement, sheet = $("#sheet");

// Builds an element. Text always goes in as text, never as HTML.
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "value") el.value = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...children.flat().filter(c => c !== null && c !== undefined && c !== false));
  return el;
}

const shapes = {
  home: "M4 11 12 4l8 7M6 9.5V20h12V9.5M10 20v-6h4v6",
  habits: "M5 5.5h14v14H5zM5 9.5h14M9 3.5v3M15 3.5v3M8.5 14.5l2.3 2.2 4.4-4.4",
  tools: "M4.5 4.5h6v6h-6zM4.5 14h6v6h-6zM14 14h6v6h-6zM17 4v7M13.500 7.500h7",
  settings: "M4 7h9M17 7h3M4 17h3M11 17h9M13 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M7 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  timer: "M12 21a7.500 7.500 0 1 0 0-15 7.500 7.500 0 0 0 0 15zM12 9.500v4l2.500 1.500M9.500 3h5",
  pencil: "M4.500 19.500l1-4L16 5l3 3L8.500 18.500zM14 7l3 3",
  flame: "M12 3c.5 3.500 5.500 5.500 5.500 11a5.500 5.500 0 0 1-11 0c0-2 1-3.500 2-4.500.3 1.500 1 2.200 1.800 2.500C10 9 10.500 5.500 12 3z",
  sun: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600 7 7M17 17l1.400 1.400M5.600 18.400 7 17M17 7l1.400-1.400",
  up: "M12 15V4M8 7.500 12 4l4 3.500M5 13v6.500h14V13",
  down: "M12 4v11M8 11.500l4 3.500 4-3.500M5 13v6.500h14V13",
  copies: "M8.500 8.500h11v11h-11zM15.500 8.500v-4h-11v11h4",
  calendar: "M5 5.500h14v14H5zM5 9.500h14M9 3.500v3M15 3.500v3",
  lock: "M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3",
  palette: "M12 4a8 8 0 1 0 0 16c1.500 0 1.500-1.500 1-2.500s.3-2 1.500-2H17a3 3 0 0 0 3-3C20 7.500 16.500 4 12 4zM8 11h.01M11 8h.01M15 8.500h.01",
  box: "M4.500 8 12 4l7.500 4v8L12 20l-7.500-4zM4.500 8l7.500 4 7.500-4M12 12v8",
  check: "M5 12.500l4.500 4.500L19 7.500",
  play: "M8.500 6v12l9.500-6z",
  pause: "M9 6.500v11M15 6.500v11",
};
function svg(paths, attrs = {}) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", "aria-hidden": "true", ...attrs })) el.setAttribute(k, v);
  for (const p of paths) {
    const node = document.createElementNS(el.namespaceURI, p.tag ?? "path");
    for (const [k, v] of Object.entries(p)) if (k !== "tag") node.setAttribute(k, v);
    el.append(node);
  }
  return el;
}
const icon = name => svg([{ d: shapes[name] }]);
function ring(share) {
  const r = 19, length = 2 * Math.PI * r, circle = { tag: "circle", cx: 24, cy: 24, r };
  return svg([{ ...circle, class: "track" }, ...(share ? [{ ...circle, class: "value", "stroke-dasharray": `${length * share} ${length}` }] : [])], { viewBox: "0 0 48 48", class: "ring" });
}

// ---------- Days ----------

const toDate = day => { const [y, m, d] = day.split("-").map(Number); return new Date(y, m - 1, d); };
const shift = (day, n) => { const d = toDate(day); d.setDate(d.getDate() + n); return localDay(d); };
const say = (day, options) => toDate(day).toLocaleDateString("en-GB", options);
const longDay = day => say(day, { weekday: "long", day: "numeric", month: "long" });
const shortDay = day => say(day, { weekday: "short", day: "numeric", month: "short" });
const weekOf = day => { const monday = shift(day, -((toDate(day).getDay() + 6) % 7)); return Array.from({ length: 7 }, (_, i) => shift(monday, i)); };
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ---------- Data ----------

const store = await openStore(config, await idbAdapter(config.appId));
let protection = "unavailable", tab = "today";
const locked = () => !["ok", "migrated"].includes(store.status);

let toastTimer;
function toast(text) {
  const box = $("#toast");
  box.textContent = text;
  if (box.showPopover) { box.hidePopover(); box.showPopover(); } // above an open sheet
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.textContent = ""; box.hidePopover?.(); }, 4000);
}
// Every change goes through here: says what went wrong, then shows what is really stored.
async function act(change, message) {
  let ok = true;
  try { await change(); if (message) toast(message); } catch (e) {
    ok = false;
    toast(e.code === "conflict" ? "This was changed in another window. You now see the current version; try again if you still want to." : `Not saved: ${e.message}`);
  }
  render();
  return ok;
}

const find = (list, id) => store.list(list).find(r => r.id === id);
const look = () => find("settings", "look") ?? { theme: "dark", accent: "terracotta" };
const put = (list, id, fields, base) => (find(list, id) ? store.change(list, id, fields, base) : store.add(list, fields, id));
const daysOf = (habitId, checkins = store.list("checkins")) => new Set(checkins.filter(c => c.habitId === habitId).map(c => c.day));
const toggleHabit = (habit, day) => {
  const id = `${habit.id}_${day}`;
  return find("checkins", id) ? store.remove("checkins", id) : store.add("checkins", { habitId: habit.id, day }, id);
};
// Days in a row up to today. Today still open doesn't break it.
function streak(days) {
  let day = localDay(), n = 0;
  if (!days.has(day)) day = shift(day, -1);
  while (days.has(day)) { n++; day = shift(day, -1); }
  return n;
}
function longest(days) {
  let best = 0;
  for (const day of days) {
    if (days.has(shift(day, -1))) continue;
    let n = 1;
    while (days.has(shift(day, n))) n++;
    best = Math.max(best, n);
  }
  return best;
}

// ---------- Sample data, only when asked for, and always marked ----------

const lists = ["tasks", "habits", "checkins", "notes", "reflections"];
const isSample = r => r.id.startsWith("sample-") || r.habitId?.startsWith("sample-");
const hasSample = () => ["tasks", "habits"].some(l => store.list(l).some(isSample));
async function addSample() {
  const today = localDay(), week = weekOf(today).filter(d => d <= today);
  const task = (n, title, fields) => store.add("tasks", { title, done: false, due: today, time: null, doneOn: null, ...fields }, `sample-task-${n}`);
  await task(1, "Buy groceries", { done: true, doneOn: today });
  await task(2, "Review chapter 3", { time: "15:00" });
  await task(3, "Call the dentist", {});
  await task(4, "Pack for the gym", { time: "18:30" });
  await task(5, "Study group", { due: shift(today, 1), time: "10:00" });
  const habits = { Read: [14, []], Workout: [week.length, [1, 3]], Stretch: [week.length, [0]], Water: [week.length, []] };
  let n = 0;
  for (const [name, [length, skip]] of Object.entries(habits)) {
    const id = `sample-habit-${++n}`;
    await store.add("habits", { name }, id);
    for (let i = 0; i < length; i++) if (!skip.includes(i)) await store.add("checkins", { habitId: id, day: shift(today, -i) }, `${id}_${shift(today, -i)}`);
  }
}
async function removeSample() {
  for (const list of lists) for (const r of store.list(list).filter(isSample)) await store.remove(list, r.id);
}

// ---------- Screens ----------

const header = (title, sub) => [
  h("div", { class: "row" }, h("h1", { class: "grow" }, title), hasSample() && h("span", { class: "sample" }, "Sample data")),
  h("p", { class: "sub" }, sub),
];

function problem() {
  if (!locked()) return null;
  const says = {
    newer: "This is an old copy of the app. Close it completely and open it again. If you still see this, publish the latest version.",
    damaged: "Part of the saved data is damaged. In Settings, first save a rescue file, then restore the latest safety copy or a backup.",
    "migration-failed": "The update could not convert your data. Your data is untouched. Export a backup in Settings, then ask for help with this message.",
  };
  return h("div", { class: "card warn", role: "alert" }, h("b", {}, says[store.status]), h("p", { class: "small soft" }, store.error));
}

function taskRow(task) {
  const today = localDay();
  const when = [task.due && task.due !== today && !task.done ? shortDay(task.due) : null, task.time].filter(Boolean).join(", ");
  return h("div", { class: "task" },
    h("button", { class: "box", role: "checkbox", "aria-checked": String(task.done), "aria-label": task.title, "data-key": `box-${task.id}`,
      onclick: () => act(() => store.change("tasks", task.id, { done: !task.done, doneOn: task.done ? null : today })) }, h("span", {}, task.done && icon("check"))),
    h("button", { class: "grow row", "data-key": `task-${task.id}`, "aria-label": `Edit ${task.title}`, onclick: () => editTask(task) },
      h("span", { class: `grow ${task.done ? "done" : ""}` }, task.title), when && h("span", { class: "small soft" }, when)));
}

function today() {
  const day = localDay(), habits = store.list("habits"), tasks = store.list("tasks"), checkins = store.list("checkins");
  const ticked = habits.filter(x => checkins.some(c => c.id === `${x.id}_${day}`)), share = habits.length ? ticked.length / habits.length : 0;
  const byTime = (a, b) => a.done - b.done || (a.due ?? day).localeCompare(b.due ?? day) || (a.time ?? "99").localeCompare(b.time ?? "99");
  const now = tasks.filter(t => (t.done ? t.doneOn === day : !t.due || t.due <= day)).sort(byTime);
  const later = tasks.filter(t => !t.done && t.due > day).sort(byTime);
  const start = !tasks.length && !habits.length;
  return [
    header("Today", longDay(day)), problem(),
    store.backupStatus().remind && h("div", { class: "card warn row" }, h("span", { class: "grow" }, "Some changes are not in any backup file."), h("button", { class: "btn", onclick: () => go("settings") }, "Back up")),
    start && !locked() && h("div", { class: "card" },
      h("b", {}, "This is a demo"),
      h("p", { class: "soft" }, "Write your first task below, or fill the app with invented examples to look around. You can remove them in Settings."),
      h("button", { class: "btn", "data-key": "sample", onclick: () => act(addSample, "Sample data added") }, "Add sample data")),
    !start && h("div", { class: "card" },
      h("div", { class: "row" },
        h("div", { class: "grow" }, h("h2", {}, "Today's habits"), h("span", { class: "soft" }, habits.length ? `${ticked.length} of ${habits.length} done` : "None yet. Add one in Habits.")),
        habits.length > 0 && h("b", {}, `${Math.round(share * 100)}%`), habits.length > 0 && ring(share)),
      habits.length > 0 && h("div", { class: "chips" }, habits.map(x => h("button", { class: "chip", "aria-pressed": String(ticked.includes(x)), "data-key": `chip-${x.id}`, onclick: () => act(() => toggleHabit(x, day)) }, x.name)))),
    !start && [h("h2", {}, "Tasks"), now.length ? h("div", { class: "card tasks" }, now.map(taskRow)) : h("p", { class: "empty" }, "Nothing for today. Write a task below.")],
    later.length > 0 && [h("h2", {}, "Later"), h("div", { class: "card tasks" }, later.map(taskRow))],
  ];
}

function habits() {
  const day = localDay(), week = weekOf(day), past = week.filter(d => d <= day), all = store.list("habits"), checkins = store.list("checkins");
  const rows = all.map(x => ({ habit: x, days: daysOf(x.id, checkins) }));
  const ticks = rows.reduce((n, r) => n + past.filter(d => r.days.has(d)).length, 0), share = all.length ? Math.round(ticks / (all.length * past.length) * 100) : 0;
  const best = Math.max(0, ...rows.map(r => streak(r.days)));
  return [
    header("Habits", "Weekly consistency"), problem(),
    all.length > 0 && h("div", { class: "card" },
      h("h2", {}, "This week so far"),
      h("div", { class: "row" }, h("span", { class: "grow" }, h("span", { class: "big" }, `${share}%`), " ", h("span", { class: "soft" }, "completed")), h("span", { class: "row accent small" }, icon("flame"), `${count(best, "day")} in a row`)),
      h("div", { class: "bar" }, h("i", { style: `width:${share}%` }))),
    rows.map(({ habit, days }) => h("div", { class: "card" },
      h("button", { class: "row grow", style: "width:100%", "data-key": `habit-${habit.id}`, "aria-label": `Edit ${habit.name}`, onclick: () => editHabit(habit) },
        h("b", { class: "grow" }, habit.name), h("span", { class: "small soft" }, `${week.filter(d => days.has(d)).length} of 7`)),
      h("div", { class: "week" }, week.map(d => h("button", {
        class: `dot ${d === day ? "today" : ""}`, disabled: d > day, "aria-pressed": String(days.has(d)), "aria-label": `${habit.name}, ${longDay(d)}`, "data-key": `dot-${habit.id}-${d}`,
        onclick: () => act(() => toggleHabit(habit, d)),
      }, say(d, { weekday: "narrow" }), h("i")))))),
    !all.length && h("p", { class: "empty" }, "No habits yet. Start with one small thing you want to do every day."),
    !locked() && h("button", { class: "btn", style: "width:100%", "data-key": "new-habit", onclick: () => editHabit(null) }, "Add a habit"),
  ];
}

// The timer is not planner data: it stays out of backups. It keeps the end time, so it is right after the app was in the background.
const FOCUS = 25 * 60, focusKey = `${config.appId}-focus`;
let focus = { left: FOCUS, end: null };
try { focus = { ...focus, ...JSON.parse(localStorage.getItem(focusKey)) }; } catch { /* start from 25:00 */ }
const setFocus = next => { focus = next; try { localStorage.setItem(focusKey, JSON.stringify(focus)); } catch { /* works until the app is closed */ } render(); };
const focusLeft = () => (focus.end ? Math.max(0, Math.ceil((focus.end - Date.now()) / 1000)) : focus.left);
const clock = s => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
setInterval(() => {
  if (!focus.end) return;
  if (!focusLeft()) { setFocus({ left: FOCUS, end: null }); toast("Focus time is over. Take a break."); return; }
  const shown = $("#focus-time");
  if (shown) shown.textContent = clock(focusLeft());
}, 500);

function tools() {
  const checkins = store.list("checkins"), rows = store.list("habits").map(x => ({ name: x.name, n: streak(daysOf(x.id, checkins)) })).sort((a, b) => b.n - a.n);
  const note = find("notes", "quick")?.text, reflection = find("reflections", localDay())?.text, left = focusLeft();
  return [
    header("Tools", "Focus and planning"), problem(),
    h("div", { class: "tiles" },
      h("div", { class: "card tile" }, icon("timer"), h("b", {}, "Focus timer"), h("span", { class: "big", id: "focus-time", role: "timer" }, clock(left)),
        h("div", { class: "row end" },
          h("button", { class: "play", "data-key": "focus", "aria-label": focus.end ? "Pause" : "Start", onclick: () => setFocus(focus.end ? { left: focusLeft(), end: null } : { left, end: Date.now() + left * 1000 }) }, icon(focus.end ? "pause" : "play")),
          left < FOCUS && h("button", { class: "small", "data-key": "reset", onclick: () => setFocus({ left: FOCUS, end: null }) }, "Reset"))),
      h("button", { class: "card tile", "data-key": "note", onclick: editNote }, icon("pencil"), h("b", {}, "Quick note"), h("span", { class: "soft clip" }, note || "Nothing written yet"), h("span", { class: "small accent end" }, "Write")),
      h("button", { class: "card tile", "data-key": "streaks", onclick: showStreaks }, icon("flame"), h("b", {}, "Streaks"), h("span", {}, h("span", { class: "big" }, rows[0]?.n ?? 0), " ", h("span", { class: "soft" }, rows[0]?.n === 1 ? "day" : "days")), h("span", { class: "small soft end" }, rows[0]?.n ? rows[0].name : "Tick a habit to start")),
      h("button", { class: "card tile", "data-key": "reflection", onclick: editReflection }, icon("sun"), h("b", {}, "Daily reflection"), h("span", { class: "soft clip" }, reflection || "What went well today?"), h("span", { class: "small accent end" }, "Write"))),
    h("div", { class: "card row" }, h("span", { class: "accent" }, icon("up")), h("span", { class: "grow" }, h("b", {}, "Backup file"), h("br"), h("span", { class: "small soft" }, lastBackup())), h("button", { class: "btn", "data-key": "export", onclick: exportData }, "Export")),
  ];
}

const lastBackup = () => { const at = store.backupStatus().lastBackupAt; return `Last backup: ${at ? new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "never"}`; };

function settings() {
  const now = look(), line = (name, label, note, onclick) => h("button", { class: "row", "data-key": name + label, onclick }, icon(name), h("span", { class: "grow" }, label, note && [h("br"), h("span", { class: "small soft" }, note)]), h("span", { class: "soft", "aria-hidden": "true" }, "›"));
  const choose = fields => act(() => put("settings", "look", { theme: now.theme, accent: now.accent, ...fields }));
  return [
    header("Settings", "Your data stays on this phone"), problem(),
    h("p", { class: "label" }, "Data and backup"),
    h("div", { class: "card group" },
      line("up", "Export a backup file", lastBackup(), exportData),
      store.status !== "newer" && line("down", "Import a backup file", "You see what changes before anything is written", importData),
      store.status !== "newer" && line("copies", "Safety copies", "Made automatically before an update, import or restore", showCopies),
      h("div", { class: "row" }, icon("lock"), h("span", { class: "grow small soft" }, protection === "granted" ? "The phone agreed to protect this app's data. Keep backups anyway." : "The phone did not agree to protect this app's data: backups matter even more."))),
    h("p", { class: "label" }, "Look"),
    h("div", { class: "card group" },
      h("div", { class: "row", style: "flex-wrap:wrap" }, icon("sun"), h("span", { class: "grow" }, "Theme"), h("div", { class: "choices" }, ["auto", "dark", "light"].map(t => h("button", { "aria-pressed": String(now.theme === t), "data-key": `theme-${t}`, disabled: locked(), onclick: () => choose({ theme: t }) }, t[0].toUpperCase() + t.slice(1))))),
      h("div", { class: "row", style: "flex-wrap:wrap" }, icon("palette"), h("span", { class: "grow" }, "Accent"), h("div", { class: "choices" }, [["terracotta", "#c8603a"], ["sage", "#6f9a6c"], ["blue", "#5b8bbf"]].map(([a, color]) => h("button", { class: "swatch", "aria-label": a, "aria-pressed": String(now.accent === a), "data-key": `accent-${a}`, disabled: locked(), onclick: () => choose({ accent: a }) }, h("i", { style: `background:${color}` })))))),
    h("p", { class: "label" }, "Alerts"),
    h("div", { class: "card group" }, line("calendar", "Calendar file", "This app can't send reminders. Your phone's calendar can.", showCalendar)),
    h("p", { class: "label" }, "Demo"),
    h("div", { class: "card group" },
      hasSample() ? line("box", "Remove sample data", "What you added yourself stays", () => act(removeSample, "Sample data removed"))
        : line("box", "Add sample data", "Invented tasks and habits, to look around", () => act(addSample, "Sample data added"))),
  ];
}

// ---------- Sheets ----------

function open(title, ...content) {
  sheet.replaceChildren(h("h2", {}, title), ...content.flat().filter(Boolean));
  if (!sheet.open) sheet.showModal();
}
const close = () => sheet.close();
const button = (label, onclick, kind = "") => h("button", { class: `btn ${kind}`, type: "button", onclick }, label);
sheet.addEventListener("click", e => { if (e.target === sheet) close(); });

// Shows a form. It closes only when the change was really saved.
function form(title, fields, save, extra) {
  open(title, h("form", { onsubmit: async e => { e.preventDefault(); if (await act(save)) close(); } }, fields,
    h("div", { class: "actions" }, extra, button("Cancel", close, "plain"), h("button", { class: "btn" }, "Save"))));
}

function editTask(task) {
  const title = h("input", { value: task.title, required: true, maxlength: 200 }), due = h("input", { type: "date", value: task.due ?? "" }), time = h("input", { type: "time", value: task.time ?? "" });
  form("Task", [h("label", {}, "Task", title), h("label", {}, "Day", due), h("label", {}, "Time", time)],
    () => { if (!title.value.trim()) throw new Error("write what the task is"); return store.change("tasks", task.id, { title: title.value.trim(), due: due.value || (time.value ? localDay() : null), time: time.value.slice(0, 5) || null }, task); },
    button("Delete", async () => { if (await act(() => store.remove("tasks", task.id, task), "Task deleted")) close(); }, "danger"));
}

function editHabit(habit) {
  const name = h("input", { value: habit?.name ?? "", required: true, maxlength: 60, placeholder: "For example: Read" });
  form(habit ? "Habit" : "New habit", h("label", {}, "Name", name),
    () => { const text = name.value.trim(); if (!text) throw new Error("write the habit's name"); return habit ? store.change("habits", habit.id, { name: text }, habit) : store.add("habits", { name: text }); },
    habit && button("Delete", () => open(`Delete “${habit.name}”?`, h("p", { class: "soft" }, "Its check-ins disappear from the app too."),
      h("div", { class: "actions" }, button("Cancel", close, "plain"), button("Delete", async () => {
        if (await act(async () => { await store.remove("habits", habit.id, habit); for (const c of store.list("checkins").filter(c => c.habitId === habit.id)) await store.remove("checkins", c.id); }, "Habit deleted")) close();
      }, "danger"))), "danger"));
}

function editNote() {
  const note = find("notes", "quick"), text = h("textarea", { value: note?.text ?? "", "aria-label": "Quick note", maxlength: 5000 });
  form("Quick note", text, () => put("notes", "quick", { text: text.value }, note));
}

function editReflection() {
  const day = localDay(), now = find("reflections", day), text = h("textarea", { value: now?.text ?? "", "aria-label": "What went well today?", maxlength: 5000 });
  const earlier = store.list("reflections").filter(r => r.day !== day && r.text).sort((a, b) => b.day.localeCompare(a.day)).slice(0, 7);
  form("What went well today?", [text, earlier.map(r => h("p", { class: "small" }, h("b", {}, shortDay(r.day)), h("br"), h("span", { class: "soft" }, r.text)))], () => put("reflections", day, { text: text.value, day }, now));
}

function showStreaks() {
  const checkins = store.list("checkins"), rows = store.list("habits").map(x => ({ name: x.name, days: daysOf(x.id, checkins) }));
  open("Streaks", rows.length ? h("table", {}, h("tr", {}, h("th", {}, "Habit"), h("th", {}, "Now"), h("th", {}, "Longest")), rows.map(r => h("tr", {}, h("td", {}, r.name), h("td", {}, streak(r.days)), h("td", {}, longest(r.days))))) : h("p", { class: "soft" }, "Add a habit and tick it every day to build a streak."),
    h("p", { class: "small soft" }, "Days in a row. Today doesn't break a streak until it is over."), h("div", { class: "actions" }, button("Close", close, "plain")));
}

async function exportData() {
  const info = store.exportInfo();
  if (!info.available) { open("No backup possible", h("p", {}, info.reason), h("div", { class: "actions" }, button("Close", close, "plain"))); return; }
  const text = store.exportText(), name = `planner-${info.complete ? "backup" : "rescue"}-${localDay()}.json`, result = await saveFile(text, name);
  if (result === "failed") {
    open("Copy your backup", h("p", { class: "soft" }, "The phone did not take the file. Copy this text and keep it somewhere safe, such as a note or an email to yourself."), h("textarea", { readonly: true, value: text, "aria-label": "Backup text" }),
      h("div", { class: "actions" }, button("Close", close, "plain"), button("Copy", async () => { try { await navigator.clipboard.writeText(text); toast("Copied"); } catch { toast("Copy didn't work: select the text and copy it by hand"); } })));
  } else if (result !== "cancelled") {
    const first = !store.backupStatus().lastBackupAt;
    if (info.complete) await store.markBackedUp();
    render();
    open(info.complete ? "Backup file ready" : "Rescue file ready", h("p", {}, `${name} went to your phone. ${first ? "This is your first one: check now that you can find it in Files or Downloads." : "Keep it somewhere other than this phone too."}`),
      !info.complete && h("p", { class: "soft" }, "It holds everything that could be read, but it is not a full backup."), h("div", { class: "actions" }, button("OK", close)));
  }
}

function importData() {
  const pick = h("input", { type: "file", accept: ".json,application/json,text/plain" });
  pick.addEventListener("change", async () => { if (pick.files[0]) await previewImport(await pick.files[0].text()); });
  open("Import a backup file", h("p", { class: "soft" }, "Choose the file. Nothing changes until you say so."), h("label", {}, "Backup file", pick), h("div", { class: "actions" }, button("Cancel", close, "plain")));
}
async function previewImport(text, note) {
  const preview = await store.previewImport(text);
  if (!preview.ok) { open("This file can't be used", h("p", {}, `${preview.reason[0].toUpperCase()}${preview.reason.slice(1)}.`), h("p", { class: "soft" }, "Your data has not changed."), h("div", { class: "actions" }, button("Close", close, "plain"), button("Choose another", importData))); return; }
  const modes = [["merge", "Merge"], ["replace", "Replace"]].filter(([m]) => preview[m]);
  const apply = mode => async () => {
    try { await store.applyImport(preview, mode); close(); toast("Backup imported. The data from before is in Safety copies."); }
    catch (e) { if (e.code === "conflict") { await previewImport(text, "Something changed in the meantime. Look again before you choose."); } else toast(`Not imported: ${e.message}`); }
    render();
  };
  open("What would change", note && h("p", { class: "accent" }, note),
    h("table", {}, h("tr", {}, h("th", {}, ""), h("th", {}, "Added"), h("th", {}, "Changed"), h("th", {}, "Removed")), modes.map(([m, label]) => h("tr", {}, h("td", {}, label), ["added", "changed", "removed"].map(k => h("td", {}, preview[m][k]))))),
    h("p", { class: "small soft" }, preview.merge ? "Merge keeps both: for the same item, the newer change wins. Replace makes the app look exactly like the file." : "Only Replace is possible now. It makes the app look exactly like the file."),
    h("div", { class: "actions" }, button("Cancel", close, "plain"), modes.map(([m, label]) => button(label, apply(m), m === "replace" ? "danger" : ""))));
}

async function showCopies() {
  const copies = await store.copies(), why = { "before-import": "Before an import", "before-restore": "Before a restore" };
  open("Safety copies", h("p", { class: "small soft" }, "They are on this phone only. They don't help if you lose it: for that you need a backup file."),
    copies.length ? copies.map(c => h("div", { class: "row task" }, h("span", { class: "grow" }, why[c.reason] ?? "Before an update", h("br"), h("span", { class: "small soft" }, new Date(c.savedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }))),
      c.usable ? button("Restore", async () => { if (await act(() => store.restoreCopy(c.key), "Safety copy restored")) close(); }, "plain") : h("span", { class: "small soft" }, "Damaged"))) : h("p", {}, "None yet."),
    h("div", { class: "actions" }, button("Close", close, "plain")));
}

function calendarText(tasks) {
  const clean = s => s.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n"), stamp = `${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`;
  const fold = line => { const parts = []; let part = ""; for (const ch of line) { if (new TextEncoder().encode(part + ch).length > 73) { parts.push(part); part = ""; } part += ch; } return [...parts, part].join("\r\n "); };
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Planner Architect//Demo//EN",
    ...tasks.flatMap(t => ["BEGIN:VEVENT", `UID:${t.id}@${config.appId}`, `DTSTAMP:${stamp}`, `DTSTART:${t.due.replaceAll("-", "")}T${t.time.replace(":", "")}00`, "DURATION:PT30M", `SUMMARY:${clean(t.title)}`, "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${clean(t.title)}`, "TRIGGER:-PT10M", "END:VALARM", "END:VEVENT"]),
    "END:VCALENDAR", ""].map(fold).join("\r\n");
}
function showCalendar() {
  const now = new Date(), key = `${localDay(now)} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const events = store.list("tasks").filter(t => !t.done && t.due && t.time && `${t.due} ${t.time}` > key).sort((a, b) => `${a.due} ${a.time}`.localeCompare(`${b.due} ${b.time}`));
  const send = tasks => async () => { const r = await saveFile(calendarText(tasks), "planner.ics", "text/calendar"); if (r === "failed") toast("The phone did not take the file. Add the dates by hand in Calendar."); else if (r !== "cancelled") toast("Calendar file ready"); };
  open("Calendar file", events.length ? [
    h("p", {}, `${count(events.length, "task")} with a day and a time still to come. The calendar alerts you 10 minutes before.`),
    h("p", { class: "small soft" }, "Try one first. On iPhone, share it to Mail, send it to yourself and open the attachment. If there is no Add button, add the dates by hand: no way is guaranteed."),
    h("p", { class: "small soft" }, "It is a one-time copy: later changes here don't reach the calendar, and importing twice can create doubles."),
  ] : h("p", { class: "soft" }, "No task has both a day and a time still to come. Tap a task to add them."),
  h("div", { class: "actions" }, button("Close", close, "plain"), events.length > 1 && button(`All ${events.length}`, send(events), "plain"), events.length > 0 && button("Try one", send(events.slice(0, 1)))));
}

// ---------- Drawing ----------

const screens = { today: ["Home", "home", today], habits: ["Habits", "habits", habits], tools: ["Tools", "tools", tools], settings: ["Settings", "settings", settings] };
const system = matchMedia("(prefers-color-scheme: light)");

function render() {
  const { theme, accent } = look(), key = document.activeElement?.dataset?.key;
  root.dataset.theme = theme === "auto" ? (system.matches ? "light" : "dark") : theme;
  root.dataset.accent = accent;
  $("meta[name=theme-color]").content = root.dataset.theme === "light" ? "#f7f1e8" : "#151411";
  $("#screen").replaceChildren(...screens[tab][2]().flat(3).filter(Boolean));
  $("#tabs").replaceChildren(...Object.entries(screens).map(([id, [label, name]]) => h("button", { "aria-current": id === tab && "page", "data-key": `tab-${id}`, onclick: () => go(id) }, icon(name), label)));
  $("#add").hidden = tab !== "today" || locked();
  if (key && !sheet.open) document.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}
function go(id) { tab = id; render(); scrollTo(0, 0); }

$("#add").addEventListener("submit", async e => {
  e.preventDefault();
  const input = $("#new-task"), title = input.value.trim();
  if (!title) { input.focus(); return; }
  if (await act(() => store.add("tasks", { title, done: false, due: localDay(), time: null, doneOn: null }))) input.value = "";
});

render();
system.addEventListener("change", render);
document.addEventListener("visibilitychange", async () => { // installed apps stay open for days: "today" must move on
  if (!document.hidden) { await store.refresh(); render(); }
});
navigator.serviceWorker?.register("sw.js").catch(() => {}); // without it the app still works, but only online
protection = await requestPersistence();
if (tab === "settings") render();
