---
name: planner-architect
description: Builds, installs or modifies a personal planner app (tasks and habits; goals, calendar or study planning on request) that people who don't code can open from their phone's Home Screen, and keeps their data safe across updates. Use when someone wants to build, install or change an app or tool on their phone for to-dos, habits, goals, exams or study sessions, or to change a planner app that already holds their data. Not for organizing, planning or scheduling something without building an app (for example "help me organize my exam in three weeks"), for fixing a developer's own project, or for apps with accounts, teams or app-store release.
license: MIT
compatibility: Needs code execution with Node.js 18 or later for the data check.
---

# Planner Architect

The person does not code. Write the reply **and the app** in their language. Avoid jargon: say "the app's memory on your phone", "backup file", "the app works offline".

**The app already exists and holds data?** First read "Updating an existing app" in [references/data-safety.md](references/data-safety.md).

## 1. Before writing code, tell the person

Keep it short:

1. **The limits**, all of them, in plain words:
   - It can't reliably send its own reminders (iPhone and Android alike, without a server). The way around is a calendar file, so the phone's calendar sends the alerts.
   - The data stays only on this phone, tied to the app's web address. A lost phone or a deleted app erases it, so backup files matter. Never say or imply the data can't be lost.
   - Install it on the Home Screen **before** typing anything in.
2. **Your assumptions.**
3. **Questions**: at most 3, only if the answer changes the app. Often none.
4. **The look**: for a simple app, or when they don't care, choose it yourself, say so in one line and build. If they show interest in the look, or the app is large, offer 2–3 directions, one line each, that differ in layout, density and lettering, not just color. It is an offer, never a condition for building.

If you asked something, wait for the answer. If they leave it to you, choose, say what you chose, and build.

**What to build:** tasks and habits with a Today screen, small and working, before anything else. A narrow request gets a narrow app ("just a to-do list" = tasks only). Goals and calendar view: only if asked; otherwise mention them in one line. An app for exams or study sessions = study planning was asked for.

**Asked for accounts, sync, payments, teams or an app store?** Explain the trade-off in two sentences and offer the simplest alternative, usually moving a backup file between devices.

## 2. Files

Plain HTML, CSS and JavaScript modules, no build step. One flat folder, relative paths only, so it works under `name.github.io/folder/`:

`index.html` `style.css` `app.js` `data-core.js` `data-config.js` `sw.js` `manifest.webmanifest` `icon-180.png` `icon-192.png` `icon-512.png`

Draw original icons with code. Link the 180 one as `apple-touch-icon`. The manifest needs `"display": "standalone"`: on iPhone, an app using another mode was reported to lose its data after a week.

Use this `sw.js`:

```js
const APP = "planner-x7k2", RELEASE = 1; // raise RELEASE on EVERY change to any file, or phones keep the old app
const CACHE = `${APP}-r${RELEASE}`;
const FILES = ["./", "index.html", "style.css", "app.js", "data-core.js", "data-config.js", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png"];
self.addEventListener("install", e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))));
});
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith(`${APP}-`) && k !== CACHE) await caches.delete(k); // never touch other apps' caches
  await self.clients.claim();
})()));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r ?? fetch(e.request)));
});
```

## 3. Data

Copy [assets/data-core.js](assets/data-core.js) into the app **unchanged**, and read it: it holds the storage, migrations, safety copies, export and import. Don't write your own. Then write `data-config.js`:

```js
const text = v => typeof v === "string", yesNo = v => typeof v === "boolean", day = v => v === null || /^\d{4}-\d\d-\d\d$/.test(v);
export const config = {
  appId: "planner-x7k2",   // random suffix; never changes afterwards
  schemaVersion: 1,
  collections: ["tasks"],
  migrations: {},
  validators: { tasks: r => text(r.title) && yesNo(r.done) && day(r.due) },   // check EVERY field
  fixtures: { 1: { tasks: [   // the same realistic items in every version's format, deleted one included
    { id: "a", updatedAt: "2026-01-01T10:00:00.000Z", title: "Pay the rent", done: true, due: "2026-01-05" },
    { id: "b", updatedAt: "2026-01-01T10:00:00.000Z", title: "Call Sam", done: false, due: null },
    { id: "c", updatedAt: "2026-01-02T10:00:00.000Z", deleted: true },
  ] } },
};
```

A later change to the stored fields needs a migration that **declares** what it touches (`changes`, `renames`, `creates`): the header of data-core.js shows how. Anything undeclared makes it fail safely, with the old data intact.

and start `app.js` with:

```js
import { openStore, idbAdapter, saveFile, requestPersistence, localDay } from "./data-core.js";
import { config } from "./data-config.js";
const store = await openStore(config, await idbAdapter(config.appId));
render();
const protection = await requestPersistence(); // "granted", "denied" or "unavailable": show it in Settings
document.addEventListener("visibilitychange", async () => { // installed apps stay open for days: "today" must move on
  if (!document.hidden) { await store.refresh(); render(); }
});
```

- Habit check-ins are their own list: one record per habit per day, id `<habitId>_<day>`, so a merge keeps ticks from both sides.
- Days always come from `localDay()`.
- `protection`: "granted" lowers the chance that the phone clears the data when space runs out. It is **not** a guarantee. In Settings say either "the phone agreed to protect this app's data; keep backups anyway" or "the phone did not agree: backups matter even more".
- Edit forms pass the item as it was when the form opened: `store.change(list, id, fields, item)`. An error with `code === "conflict"` means another window changed the same thing. Nothing was written: show the current version and let the person decide.
- When `store.status` is `migration-failed`, `damaged` or `newer`, block editing and show the message and the way out from "When something is wrong" in [references/data-safety.md](references/data-safety.md). In `newer`, Export works but Import and Restore don't: an older app must not write over newer data. The person has to update the app first.

**The Settings screen needs all of these:**

- **Export**: check `store.exportInfo()` first. `available: false`: show the reason and no file, never "saved". `complete: false`: call it a rescue file, not a backup. Otherwise `saveFile(store.exportText(), "planner-backup-" + localDay() + ".json")`. On `shared` or `downloaded` call `await store.markBackedUp()`. On `failed` show the text with a Copy button.
- **Import**: choose file → `await store.previewImport(text)` → show what Merge and Replace would each add, change and remove → Merge / Replace / Cancel → `await store.applyImport(preview, mode)`. If rejected, show the reason. On a `conflict`, make a new preview and ask again. When `preview.merge` is `null`, offer only Replace.
- **Last backup** date, or "never".
- **Safety copies**: list `await store.copies()`, offer Restore for the `usable` ones.

On Today, show a small reminder while `backupStatus().remind` is true.

**Calendar file:** build it if they want alerts or the app has exams or appointments; otherwise offer it. Use `saveFile(ics, "planner.ics", "text/calendar")`, never a link to the file. How an iPhone takes the file varies, and no way is guaranteed. Next to the button, suggest trying **one** event first: share sheet → Mail → send it to yourself → open the attachment in Apple's Mail app and look for an Add button. If there is none, the safe alternative is adding the few important dates by hand in Calendar.

## 4. Screen rules

- Today is the first screen.
- Adding a task takes at most two taps plus typing. Simplest: a text field on Today, sent with Enter.
- Main actions sit in the lower half of the screen. Every touch target is at least 44×44 px. Text fields use at least 16 px text, or iPhone zooms in.
- No sideways scrolling at 320 px. Sizes in `rem`, so the layout survives text at 200%.
- Light and dark follow the phone. Text contrast at least 4.5:1 in both.
- Motion is smooth or absent, and off under `prefers-reduced-motion`.
- `viewport-fit=cover` with safe-area padding, so nothing sits under the notch or home bar.
- Starts empty. Each empty screen says what to do first. No sample data, no invented numbers.

## 5. Check, then report

1. From this skill's folder, run `node scripts/check-data.mjs <app-folder>` (updates: add `--previous <old-folder>`). Fix every FAIL and run it again.
2. If you can open a browser: at 390 and 320 px, add an item, reload, export, import, look at light and dark, read the console.
3. Give the publishing, installing and updating steps from [references/publishing.md](references/publishing.md), adapted to their phone.
4. Deliver the folder as a zip. End with what you built, what you checked and **what you did not test**. A real phone is always on that list until the person has tried it. Don't call it finished before that.

Facts behind the limits, with sources and dates: [references/phone-limits.md](references/phone-limits.md). Read it if the person questions a limit or asks for reminders.
