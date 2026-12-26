// Sample app for the tests: takes over tests/old-app, then changes its format twice.
const T = "2026-03-01T09:00:00.000Z";
const text = v => typeof v === "string", yesNo = v => typeof v === "boolean", num = v => Number.isFinite(v);
const day = v => v === null || (text(v) && /^\d{4}-\d\d-\d\d$/.test(v));
const gone = id => ({ id, updatedAt: T, deleted: true });

export const config = {
  appId: "planner-demo42",
  schemaVersion: 3,
  collections: ["todos", "habits", "checkins"],
  legacy: {
    async read() {
      if (!((await indexedDB.databases()) ?? []).some(d => d.name === "myPlanner")) return null;
      const db = await new Promise((ok, no) => { const q = indexedDB.open("myPlanner"); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
      const all = n => new Promise((ok, no) => { const q = db.transaction(n).objectStore(n).getAll(); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
      try { return { tasks: await all("tasks"), habits: await all("habits") }; } finally { db.close(); }
    },
    convert: raw => ({
      tasks: raw.tasks.map(t => ({ ...t, id: String(t.id), updatedAt: new Date(t.created).toISOString() })),
      habits: raw.habits.map(h => ({ ...h, id: String(h.id), updatedAt: "1970-01-01T00:00:00.000Z" })),
    }),
    sample: {
      tasks: [
        { id: 1, title: "Pay rent", category: "Home", due: "2026-03-05", done: true, created: 1772355600000 },
        { id: 2, title: "Caffè ☕ <b>", category: "", due: null, done: false, created: 1772355600000 },
      ],
      habits: [{ id: 1, name: "Read", days: ["2026-03-01", "2026-03-02"] }, { id: 2, name: "Run", days: [] }],
    },
  },
  migrations: {
    2: {
      changes: { tasks: ["category", "tags", "dueTime"] },
      run: d => ({ ...d, tasks: d.tasks.map(({ category, ...t }) => ({ ...t, tags: category ? [category] : [], dueTime: null })) }),
    },
    3: {
      renames: { tasks: "todos" }, changes: { habits: ["days"] }, creates: ["checkins"],
      run: d => ({
        todos: d.tasks,
        habits: d.habits.map(({ days, ...h }) => h),
        checkins: d.habits.flatMap(h => h.days.map(x => ({ id: `${h.id}_${x}`, updatedAt: h.updatedAt, habit: h.id, day: x }))),
      }),
    },
  },
  validators: {
    todos: r => text(r.title) && yesNo(r.done) && day(r.due) && num(r.created) && Array.isArray(r.tags) && r.tags.every(text) && (r.dueTime === null || /^\d\d:\d\d$/.test(r.dueTime)),
    habits: r => text(r.name),
    checkins: r => text(r.habit) && r.day !== null && day(r.day),
  },
  fixtures: {
    1: {
      tasks: [
        { id: "1", updatedAt: T, title: "Pay rent", category: "Home", due: "2026-03-05", done: true, created: 1772355600000 },
        { id: "2", updatedAt: T, title: "Caffè ☕ <b>", category: "", due: null, done: false, created: 1772355600000 }, gone("9"),
      ],
      habits: [
        { id: "1", updatedAt: "1970-01-01T00:00:00.000Z", name: "Read", days: ["2026-03-01", "2026-03-02"] },
        { id: "2", updatedAt: "1970-01-01T00:00:00.000Z", name: "Run", days: [] }, gone("8"),
      ],
    },
    2: {
      tasks: [
        { id: "1", updatedAt: T, title: "Pay rent", tags: ["Home"], due: "2026-03-05", dueTime: null, done: true, created: 1772355600000 },
        { id: "2", updatedAt: T, title: "Caffè ☕ <b>", tags: [], due: null, dueTime: null, done: false, created: 1772355600000 }, gone("9"),
      ],
      habits: [
        { id: "1", updatedAt: "1970-01-01T00:00:00.000Z", name: "Read", days: ["2026-03-01", "2026-03-02"] },
        { id: "2", updatedAt: "1970-01-01T00:00:00.000Z", name: "Run", days: [] }, gone("8"),
      ],
    },
    3: {
      todos: [
        { id: "1", updatedAt: T, title: "Pay rent", tags: ["Home"], due: "2026-03-05", dueTime: null, done: true, created: 1772355600000 },
        { id: "2", updatedAt: T, title: "Caffè ☕ <b>", tags: [], due: null, dueTime: null, done: false, created: 1772355600000 }, gone("9"),
      ],
      habits: [
        { id: "1", updatedAt: "1970-01-01T00:00:00.000Z", name: "Read" },
        { id: "2", updatedAt: "1970-01-01T00:00:00.000Z", name: "Run" }, gone("8"),
      ],
      checkins: [
        { id: "1_2026-03-01", updatedAt: "1970-01-01T00:00:00.000Z", habit: "1", day: "2026-03-01" },
        { id: "1_2026-03-02", updatedAt: "1970-01-01T00:00:00.000Z", habit: "1", day: "2026-03-02" },
      ],
    },
  },
};
