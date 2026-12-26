const text = v => typeof v === "string", yesNo = v => typeof v === "boolean";
const day = v => text(v) && /^\d{4}-\d\d-\d\d$/.test(v), time = v => text(v) && /^\d\d:\d\d$/.test(v);
const none = v => v === null;
const T = "2026-12-26T10:00:00.000Z";

export const config = {
  appId: "planner-demo-t4c8", // never changes afterwards
  schemaVersion: 1,
  collections: ["tasks", "habits", "checkins", "notes", "reflections", "settings"],
  migrations: {},
  validators: {
    tasks: r => text(r.title) && yesNo(r.done) && (none(r.due) || day(r.due)) && (none(r.time) || time(r.time)) && (none(r.doneOn) || day(r.doneOn)),
    habits: r => text(r.name),
    checkins: r => text(r.habitId) && day(r.day), // id: <habitId>_<day>
    notes: r => text(r.text),                     // one note, id "quick"
    reflections: r => text(r.text) && day(r.day), // id: the day
    settings: r => ["auto", "dark", "light"].includes(r.theme) && ["terracotta", "sage", "blue"].includes(r.accent), // id "look"
  },
  fixtures: { 1: {
    tasks: [
      { id: "a", updatedAt: T, title: "Buy groceries", done: true, due: "2026-12-26", time: null, doneOn: "2026-12-26" },
      { id: "b", updatedAt: T, title: "Call the dentist ☎", done: false, due: null, time: null, doneOn: null },
      { id: "c", updatedAt: T, title: "Review chapter 3", done: false, due: "2026-12-27", time: "15:00", doneOn: null },
      { id: "d", updatedAt: T, deleted: true },
    ],
    habits: [{ id: "h1", updatedAt: T, name: "Read" }, { id: "h2", updatedAt: T, deleted: true }],
    checkins: [{ id: "h1_2026-12-26", updatedAt: T, habitId: "h1", day: "2026-12-26" }, { id: "h1_2026-12-25", updatedAt: T, deleted: true }],
    notes: [{ id: "quick", updatedAt: T, text: "Idea:\nweekly review" }],
    reflections: [{ id: "2026-12-26", updatedAt: T, text: "A calm day", day: "2026-12-26" }],
    settings: [{ id: "look", updatedAt: T, theme: "dark", accent: "terracotta" }],
  } },
};
