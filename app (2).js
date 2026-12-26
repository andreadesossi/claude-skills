let db;
const open = indexedDB.open("myPlanner", 1);
open.onupgradeneeded = () => {
  open.result.createObjectStore("tasks", { keyPath: "id", autoIncrement: true });
  open.result.createObjectStore("habits", { keyPath: "id", autoIncrement: true });
};
open.onsuccess = () => { db = open.result; render(); };
const store = (n, m = "readonly") => db.transaction(n, m).objectStore(n);
const all = n => new Promise(r => { store(n).getAll().onsuccess = e => r(e.target.result); });
const today = () => new Date().toLocaleDateString("en-CA");
async function render() {
  const list = document.querySelector("#tasks"); list.textContent = "";
  for (const t of await all("tasks")) {
    const li = document.createElement("li"), c = document.createElement("input");
    c.type = "checkbox"; c.checked = t.done;
    c.onchange = () => { store("tasks", "readwrite").put({ ...t, done: c.checked }); render(); };
    li.append(c, ` ${t.title}${t.category ? " · " + t.category : ""}${t.due ? " · " + t.due : ""}`);
    list.append(li);
  }
  const hl = document.querySelector("#habits"); hl.textContent = "";
  for (const h of await all("habits")) {
    const li = document.createElement("li"), c = document.createElement("input");
    c.type = "checkbox"; c.checked = h.days.includes(today());
    c.onchange = () => { const days = c.checked ? [...h.days, today()] : h.days.filter(d => d !== today()); store("habits", "readwrite").put({ ...h, days }); render(); };
    li.append(c, ` ${h.name} (${h.days.length})`); hl.append(li);
  }
}
document.querySelector("#add").onsubmit = e => {
  e.preventDefault();
  const v = id => document.querySelector(id).value.trim();
  store("tasks", "readwrite").add({ title: v("#title"), category: v("#category"), due: v("#due") || null, done: false, created: Date.now() });
  e.target.reset(); render();
};
document.querySelector("#addHabit").onsubmit = e => {
  e.preventDefault();
  store("habits", "readwrite").add({ name: document.querySelector("#habit").value.trim(), days: [] });
  e.target.reset(); render();
};
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
