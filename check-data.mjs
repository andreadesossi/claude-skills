#!/usr/bin/env node
// Checks the data safety of an app built with data-core.js: first the data module itself,
// with its own sample data, then this app's config, migrations, service worker and update.
//
//   node check-data.mjs <app-folder>
//   node check-data.mjs <app-folder> --previous <folder-with-the-published-version>
//
// Needs Node 18+, no packages. Exit code 0 = all passed.
// It does NOT cover real IndexedDB, the screens or a phone: see tests/browser_test.py in the repository.

import { mkdtempSync, copyFileSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, relative, dirname } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import vm from "node:vm";

const args = process.argv.slice(2);
const flag = args.indexOf("--previous");
const previous = flag >= 0 ? resolve(args.splice(flag, 2)[1] ?? "") : null;
const app = resolve(args[0] ?? ".");
const stop = msg => { console.error(`FAIL  ${msg}`); process.exit(1); };
for (const f of ["index.html", "data-core.js", "data-config.js", "sw.js"]) if (!existsSync(join(app, f))) stop(`${f} not found in ${app}`);
if (previous && !existsSync(previous)) stop(`--previous folder not found: ${previous}`);

const tmp = mkdtempSync(join(tmpdir(), "check-data-"));
process.on("exit", () => rmSync(tmp, { recursive: true, force: true }));
writeFileSync(join(tmp, "package.json"), '{"type":"module"}');
const load = async (file, as) => { copyFileSync(file, join(tmp, as)); return import(pathToFileURL(join(tmp, as))); };

let failures = 0, passed = 0;
const check = async (name, fn) => {
  try { await fn(); passed++; console.log(`PASS  ${name}`); } catch (e) { failures++; console.log(`FAIL  ${name}\n        ${e.message}`); }
};
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const canon = v => JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
const same = (a, b, msg) => assert(canon(a) === canon(b), `${msg}\n        expected ${canon(b)?.slice(0, 300)}\n        got      ${canon(a)?.slice(0, 300)}`);
const sorted = data => Object.fromEntries(Object.entries(data).map(([k, l]) => [k, [...l].sort((a, b) => (a.id < b.id ? -1 : 1))]));
const refused = async (p, code) => { const e = await Promise.resolve().then(p).then(() => null, e => e); assert(e, "it was accepted"); if (code) assert(e.code === code, `wrong error: ${e.message}`); return e; };
const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
const siteFiles = dir => walk(dir).map(f => relative(dir, f).replaceAll("\\", "/")).filter(f => /\.(html|css|m?js|json|webmanifest|png|svg|woff2)$/.test(f));

const { openStore, memoryAdapter } = await load(join(app, "data-core.js"), "data-core.js");
let config;
try { ({ config } = await load(join(app, "data-config.js"), "data-config.js")); } catch (e) { stop(`data-config.js cannot be loaded: ${e.message}`); }
if (!config) stop("data-config.js must export `config`");

const T = "2026-01-01T00:00:00.000Z";
const stateOf = (schemaVersion, data) => ({ schemaVersion, revision: 0, data: structuredClone(data), firstChangeAt: T, changedAt: T, lastBackupAt: null });
const seeded = (version, data, extra = {}) => memoryAdapter({ current: stateOf(version, data), ...extra });
const dataIn = async a => (await a.get("current")).data;

// ---------- 1. The data module ----------

const rec = (id, f) => ({ id, updatedAt: T, ...f });
const text = v => typeof v === "string";
const v1 = {
  appId: "self-test-1", schemaVersion: 1, collections: ["tasks", "habits"], migrations: {},
  validators: { tasks: r => text(r.title) && text(r.note) && typeof r.done === "boolean", habits: r => text(r.name) },
};
const items = {
  tasks: [rec("1", { title: "Pay rent", note: "IBAN in the drawer", done: true }), rec("2", { title: "Caffè ☕ <b>", note: "", done: false }), rec("3", { deleted: true })],
  habits: [rec("1", { name: "Read" }), rec("2", { name: "Run" }), rec("4", { deleted: true })],
};
const v2 = {
  ...v1, schemaVersion: 2, collections: ["todos", "habits"], validators: { todos: v1.validators.tasks, habits: v1.validators.habits },
  migrations: { 2: { renames: { tasks: "todos" }, run: d => ({ todos: d.tasks, habits: d.habits }) } },
};
const broken = { ...v1, schemaVersion: 2, migrations: { 2: { run: () => { throw new Error("test"); } } } };
const migrating = (step, extra = {}) => ({ ...v1, schemaVersion: 2, migrations: { 2: step }, ...extra });

await check("module: renaming a list keeps every item, field and deletion marker", async () => {
  const a = seeded(1, items), s = await openStore(v2, a);
  assert(s.status === "migrated", s.error);
  same(await dataIn(a), { todos: items.tasks, habits: items.habits }, "the data differs");
  const copies = await s.copies();
  same((await a.get(copies[0].key)).state.data, items, "no faithful copy of the old data");
});
await check("module: splitting a list keeps deletion markers in both parts", async () => {
  const c = { ...v1, schemaVersion: 2, collections: ["tasks", "archive", "habits"], validators: { ...v1.validators, archive: v1.validators.tasks },
    migrations: { 2: { renames: { tasks: ["tasks", "archive"] }, run: d => ({ ...d, tasks: d.tasks.filter(t => !t.done), archive: d.tasks.filter(t => t.done) }) } } };
  const a = seeded(1, items), s = await openStore(c, a); assert(s.status === "migrated", s.error);
  const d = await dataIn(a);
  same([d.tasks.map(r => r.id), d.archive.map(r => r.id)], [["2", "3"], ["1", "3"]], "wrong items");
});
await check("module: a rename that is not declared fails safely", async () => {
  const a = seeded(1, items), s = await openStore({ ...v2, migrations: { 2: { run: v2.migrations[2].run } } }, a);
  assert(s.status === "migration-failed", s.status); same(await a.get("current"), stateOf(1, items), "the data changed");
  const onlyDeleted = { ...items, tasks: [items.tasks[2]] }; // nothing visible is lost here, only the marker
  assert((await openStore({ ...v2, migrations: { 2: { run: v2.migrations[2].run } } }, seeded(1, onlyDeleted))).status === "migration-failed", "a list with only deleted items lost its markers");
});
await check("module: deleted items stay deleted after migration and import of an old backup", async () => {
  const a = seeded(1, items), s1 = await openStore(v1, a), old = s1.exportText();
  await s1.remove("tasks", "2");
  const s2 = await openStore(v2, a);
  await s2.applyImport(await s2.previewImport(old), "merge");
  same(s2.list("todos").map(r => r.id), ["1"], "a deleted item came back");
  const marker = (await dataIn(a)).todos.find(r => r.id === "2");
  assert(marker.deleted === true && Date.parse(marker.updatedAt) > Date.parse(T), "the deletion marker lost its date");
});

const bad = structuredClone(items); bad.tasks[0].title = 5;
const damagedStates = { "a wrong value": stateOf(1, bad), "a list missing": stateOf(1, { tasks: items.tasks }), "no data": { ...stateOf(1, items), data: null }, "no version": { data: items }, "not even an object": "garbage", "null": null };
for (const [name, state] of Object.entries(damagedStates)) {
  await check(`module: damaged storage (${name}) is noticed and repaired from a safety copy`, async () => {
    const a = memoryAdapter({ current: state, "copy:1:good": { savedAt: T, reason: "test", state: stateOf(1, items) }, "copy:0:bad": { savedAt: T, reason: "test", state: stateOf(1, bad) } });
    const s = await openStore(v1, a);
    assert(s.status === "damaged" && s.error, s.status);
    await refused(() => s.add("tasks", { title: "x", note: "", done: false }));
    await refused(() => s.restoreCopy("copy:0:bad"));
    same(await a.get("current"), state, "a refused restore changed the data");
    assert((await s.copies()).find(c => c.key === "copy:0:bad").usable === false, "a damaged copy is offered as usable");
    await s.restoreCopy("copy:1:good");
    assert(s.status === "ok" && s.error === null, `still ${s.status}`);
    same(await dataIn(a), items, "the restored data differs");
    const kept = (await s.copies()).find(c => c.reason === "before-restore");
    same((await a.get(kept.key)).state, state, "the damaged data was not kept");
    await s.add("tasks", { title: "works again", note: "", done: false });
    assert((await openStore(v1, a)).list("tasks").length === 3, "not usable after a reload");
  });
}
await check("module: after a failed migration, data is untouched and can be restored or imported", async () => {
  for (const how of ["restore", "import"]) {
    const good = { savedAt: T, reason: "test", state: stateOf(2, items) };
    const a = seeded(1, items, { "copy:1:good": good }), s = await openStore(broken, a);
    assert(s.status === "migration-failed", s.status); same(await a.get("current"), stateOf(1, items), "the data changed");
    same(JSON.parse(s.exportText()).data, items, "the export is not the original data");
    if (how === "restore") await s.restoreCopy("copy:1:good");
    else {
      const p = await s.previewImport(JSON.stringify({ format: "planner-backup", app: v1.appId, schemaVersion: 2, data: items }));
      assert(p.ok && p.merge === null, "only replace should be possible");
      await s.applyImport(p, "replace");
    }
    assert(s.status === "ok", s.status); same(await dataIn(a), items, "the data differs");
    await s.change("tasks", "2", { done: true });
    assert((await openStore(broken, a)).list("tasks").find(r => r.id === "2").done === true, "not usable after a reload");
  }
});
await check("module: a restore that fails halfway changes nothing", async () => {
  const a = seeded(1, bad, { "copy:1:good": { savedAt: T, reason: "test", state: stateOf(1, items) } });
  const s = await openStore(v1, a), before = (await a.keys()).sort();
  const update = a.update; a.update = (k, fn, copy) => update(k, cur => { fn(cur); throw new Error("power cut"); }, copy);
  await refused(() => s.restoreCopy("copy:1:good"));
  same(await a.get("current"), stateOf(1, bad), "the data changed"); same((await a.keys()).sort(), before, "leftovers were written");
});

await check("module: no export when the earlier app's data could not be read", async () => {
  for (const legacy of [async () => { throw new Error("blocked"); }, { read: async () => { throw new Error("blocked"); }, convert: x => x }, { read: async () => ({}), convert: () => { throw new Error("odd data"); } }]) {
    const a = memoryAdapter(), s = await openStore({ ...v1, legacy }, a);
    assert(s.status === "migration-failed", s.status);
    assert(s.exportInfo().available === false && s.exportInfo().reason, "export is offered");
    await refused(() => s.exportText());
    assert((await a.get("current")) === undefined, "an empty planner was saved: the next start would not try again");
    assert((await s.markBackedUp()) === false && s.backupStatus().lastBackupAt === null, "a backup was recorded");
  }
  const s = await openStore(v1, memoryAdapter({ current: { ...stateOf(1, items), data: null } }));
  assert(!s.exportInfo().available, "export of missing data is offered");
});
await check("module: damaged data is exported only as a marked rescue file", async () => {
  const s = await openStore(v1, seeded(1, bad)), info = s.exportInfo();
  assert(info.available && !info.complete && info.reason, "not marked as incomplete");
  assert(JSON.parse(s.exportText()).damaged === true, "the file does not say it is damaged");
  assert((await s.markBackedUp()) === false, "a damaged file counted as a backup");
});

await check("module: changes from two windows are both kept", async () => {
  const a = seeded(1, items), [w1, w2] = [await openStore(v1, a), await openStore(v1, a)];
  await Promise.all([w1.add("tasks", { title: "one", note: "", done: false }), w2.add("tasks", { title: "two", note: "", done: false })]);
  await w1.change("tasks", "1", { note: "new note" }); await w2.change("tasks", "1", { done: false });
  const r = (await dataIn(a)).tasks.find(r => r.id === "1");
  same([r.title, r.note, r.done, (await dataIn(a)).tasks.length], ["Pay rent", "new note", false, 5], "a change was lost");
});
await check("module: the same field changed in two windows is a conflict, not an overwrite", async () => {
  const a = seeded(1, items), [w1, w2] = [await openStore(v1, a), await openStore(v1, a)], form = w1.list("tasks")[0];
  await w2.change("tasks", "1", { title: "from window 2" });
  await refused(() => w1.change("tasks", "1", { title: "from window 1" }), "conflict");
  assert(w1.list("tasks")[0].title === "from window 2", "the window did not reload");
  await refused(() => w1.change("tasks", "1", { title: "old form" }, form), "conflict");
  await w2.change("tasks", "2", { note: "x" }); await refused(() => w1.remove("tasks", "2"), "conflict");
  await w2.remove("tasks", "2"); await refused(() => w1.change("tasks", "2", { note: "y" }), "conflict");
  assert((await dataIn(a)).tasks.find(r => r.id === "1").title === "from window 2", "overwritten");
});
await check("module: quick changes in one window are not conflicts", async () => {
  const s = await openStore(v1, seeded(1, items));
  await Promise.all([1, 2, 3].map(n => s.change("tasks", "1", { title: `t${n}` })));
  assert(s.list("tasks")[0].title === "t3", "wrong order");
});
await check("module: replace copies what is really stored, and notices changes made since the preview", async () => {
  const a = seeded(1, items), [w1, w2] = [await openStore(v1, a), await openStore(v1, a)], file = w1.exportText();
  await w2.add("tasks", { title: "from window 2", note: "", done: false }, "w2");
  const p = await w1.previewImport(file); assert(p.replace.removed === 1, "the preview does not count window 2's item");
  await w2.change("tasks", "w2", { note: "even later" });
  await refused(() => w1.applyImport(p, "replace"), "conflict");
  assert((await dataIn(a)).tasks.some(r => r.id === "w2"), "window 2's item was wiped");
  const now = await dataIn(a);
  await w1.applyImport(await w1.previewImport(file), "replace");
  same((await a.get((await w1.copies()).find(c => c.reason === "before-import").key)).state.data, now, "the copy is not what was stored");
  same(await dataIn(a), items, "replace did not give the file's data");
});
await check("module: changes made after an export still count as not backed up", async () => {
  const a = seeded(1, items), [w1, w2] = [await openStore(v1, a), await openStore(v1, a)];
  w1.exportText(); await w2.add("tasks", { title: "later", note: "", done: false }); await w1.markBackedUp();
  assert(w1.backupStatus(0, Date.now() + 1e6).remind, "the later change is treated as saved");
  w1.exportText(); await w1.markBackedUp(); assert(!w1.backupStatus(0, Date.now() + 1e6).remind, "still reminding after a full backup");
});

const corrupting = {
  "empties a title": d => ({ ...d, tasks: d.tasks.map(r => ({ ...r, title: "" })) }),
  "drops a field": d => ({ ...d, tasks: d.tasks.map(({ note, ...r }) => ({ ...r })) }),
  "changes a date": d => ({ ...d, tasks: d.tasks.map(r => ({ ...r, updatedAt: "2030-01-01T00:00:00.000Z" })) }),
  "adds a field": d => ({ ...d, tasks: d.tasks.map(r => ({ ...r, extra: 1 })) }),
  "swaps two items' contents": d => ({ ...d, tasks: [{ ...d.tasks[1], id: "1" }, { ...d.tasks[0], id: "2" }] }),
  "loses an item whose id exists in another list": d => ({ ...d, tasks: d.tasks.slice(1) }),
  "invents an item": d => ({ ...d, habits: [...d.habits, rec("99", { name: "?" })] }),
  "duplicates an item": d => ({ ...d, tasks: [...d.tasks, d.tasks[0]] }),
  "returns nothing": () => undefined,
  "changes its input": d => { d.tasks[0].title = "x"; return d; },
};
await check("module: a migration that silently damages contents is refused", async () => {
  const lax = { validators: { tasks: () => true, habits: () => true } };
  for (const [name, run] of Object.entries(corrupting)) {
    const a = seeded(1, items), s = await openStore(migrating({ run }, lax), a);
    assert(s.status === "migration-failed", `accepted a migration that ${name}`);
    same(await a.get("current"), stateOf(1, items), `${name}: the data changed`);
  }
  const a = seeded(1, items), s = await openStore(migrating({ changes: { tasks: ["title"] }, run: d => ({ ...d, tasks: d.tasks.map(r => ({ ...r, title: r.title.toUpperCase() })) }) }), a);
  assert(s.status === "migrated" && s.list("tasks")[0].title === "PAY RENT" && s.list("tasks")[0].note === "IBAN in the drawer", "a declared change was refused");
});
await check("module: data survives closing, reopening and two later updates", async () => {
  const a = memoryAdapter(); let s = await openStore(v1, a);
  await s.add("tasks", { title: "kept", note: "n", done: true }, "k"); await s.add("tasks", { title: "gone", note: "", done: false }, "g"); await s.remove("tasks", "g");
  s = await openStore(v1, a); assert(s.list("tasks").length === 1, "lost on reload");
  s = await openStore(v2, a); assert(s.status === "migrated", s.error);
  s = await openStore({ ...v2, schemaVersion: 3, migrations: { ...v2.migrations, 3: { changes: { todos: ["note", "notes"] }, run: d => ({ ...d, todos: d.todos.map(({ note, ...r }) => ({ ...r, notes: [note] })) }) } }, validators: { ...v2.validators, todos: r => text(r.title) && Array.isArray(r.notes) } }, a);
  const { updatedAt, ...r } = s.list("todos")[0];
  same(r, { id: "k", title: "kept", notes: ["n"], done: true }, "contents differ"); assert((await dataIn(a)).todos.some(r => r.id === "g" && r.deleted), "deletion marker lost");
});
await check("module: an older app never writes to newer data; export still works", async () => {
  const a = seeded(2, { todos: items.tasks, habits: items.habits }, { "copy:1:x": { savedAt: T, reason: "x", state: stateOf(1, items) } }), before = await a.get("current"), s = await openStore(v1, a);
  assert(s.status === "newer", s.status);
  await refused(() => s.add("tasks", { title: "x", note: "", done: false })); await refused(() => s.restoreCopy("copy:1:x"));
  assert(!(await s.previewImport(JSON.stringify({ format: "planner-backup", app: v1.appId, schemaVersion: 1, data: items }))).ok, "import was offered");
  same(JSON.parse(s.exportText()).data, before.data, "the export differs"); same(await a.get("current"), before, "the data changed");
});

// ---------- 2. This app ----------

const V = config.schemaVersion, fx = v => config.fixtures[v], plain = { ...config, legacy: undefined };
const open = async (version = V, cfg = plain) => { const a = seeded(version, fx(version)); return { a, store: await openStore(cfg, a) }; };
// Every item must match the hand-written sample of the current version, field by field.
// Items that only exist from this version on (an example for a new list) have an id starting with "new-".
const matchesSample = (data, what, withDeleted = true) => {
  for (const [name, list] of Object.entries(fx(V))) for (const r of list) {
    if (r.id.startsWith("new-") || (r.deleted && !withDeleted)) continue;
    assert(data[name]?.some(x => x.id === r.id), `${what}: item "${r.id}" of "${name}" is missing. If it only exists from this version on, start its id with "new-"`);
  }
  for (const [name, list] of Object.entries(data)) for (const r of list) {
    const want = fx(V)[name]?.find(x => x.id === r.id);
    assert(want, `${what}: item "${r.id}" of "${name}" is not in fixtures[${V}]. Every version's sample must hold the same items`);
    same(r, want, `${what}: item "${r.id}" of "${name}" is not what fixtures[${V}] says`);
  }
};

await check("app: data-config.js is complete, with realistic samples for every version", () => {
  assert(typeof config.appId === "string" && /^[a-z0-9-]{8,}$/.test(config.appId), "appId: use small letters, digits, hyphens and a random suffix");
  assert(Number.isInteger(V) && V >= 1, "schemaVersion must be a whole number");
  assert(config.collections?.length, "collections is empty");
  for (let v = 1; v <= V; v++) {
    const all = Object.values(fx(v) ?? {}).flat();
    assert(all.filter(r => !r.deleted).length >= 2 && all.some(r => r.deleted), `fixtures[${v}] needs at least two items and one deleted item ({ id, updatedAt, deleted: true })`);
  }
});
await check("app: data-core.js is the original, unchanged", () => {
  const original = join(dirname(fileURLToPath(import.meta.url)), "../assets/data-core.js");
  assert(readFileSync(original, "utf8") === readFileSync(join(app, "data-core.js"), "utf8"), "copy assets/data-core.js again and move app-specific code elsewhere");
});
await check("app: every list has a rule that checks every field", () => {
  for (const name of config.collections) {
    const rule = config.validators?.[name];
    assert(rule, `validators.${name} is missing`);
    const sample = fx(V)[name]?.find(r => !r.deleted);
    assert(sample, `fixtures[${V}].${name} needs at least one item`);
    assert(rule(sample), `validators.${name} rejects its own sample`);
    for (const field of Object.keys(sample).filter(k => k !== "id" && k !== "updatedAt")) {
      let accepted = false;
      try { accepted = rule({ ...sample, [field]: { wrong: true } }); } catch { /* rejected */ }
      assert(!accepted, `validators.${name} does not check "${field}"`);
    }
  }
});
for (let v = 1; v < V; v++) {
  await check(`app: version ${v} data becomes version ${V} exactly as the sample says, old data copied first`, async () => {
    const { a, store } = await open(v);
    assert(store.status === "migrated", `${store.status}: ${store.error}`);
    matchesSample(await dataIn(a), "after migrating");
    same((await a.get((await store.copies())[0].key)).state.data, fx(v), "no faithful copy of the old data");
  });
}
if (config.legacy) {
  await check("app: the earlier app's data is taken over, field by field", async () => {
    assert(config.legacy.read && config.legacy.convert && config.legacy.sample, "legacy must be { read, convert, sample }, with real records of the earlier app in sample");
    const raw = structuredClone(config.legacy.sample), a = memoryAdapter();
    const store = await openStore({ ...config, legacy: { ...config.legacy, read: async () => raw } }, a);
    assert(store.status === "migrated", `${store.status}: ${store.error}`);
    same(raw, config.legacy.sample, "convert changed the earlier app's data");
    matchesSample(await dataIn(a), "after taking over", false);
    const count = Object.values(config.legacy.convert(raw)).flat().length, first = Object.values(await dataIn(a)).flat().length;
    assert(count > 0 && first >= count, "items were lost");
  });
}
await check("app: a migration that fails leaves the data untouched", async () => {
  const { a, store } = await open(V, { ...plain, schemaVersion: V + 1, migrations: { ...config.migrations, [V + 1]: { run: () => { throw new Error("test"); } } } });
  assert(store.status === "migration-failed", store.status); same(await a.get("current"), stateOf(V, fx(V)), "the data changed");
});
await check("app: export, then import into an empty app, gives identical data", async () => {
  const { store } = await open();
  assert(store.status === "ok", `the sample is not valid: ${store.error}`);
  const a = memoryAdapter(), empty = await openStore(plain, a), preview = await empty.previewImport(store.exportText());
  assert(preview.ok, preview.reason);
  await empty.applyImport(preview, "replace");
  same(await dataIn(a), fx(V), "the data differs");
});
await check("app: bad files are rejected and change nothing", async () => {
  const { a, store } = await open();
  const good = JSON.parse(store.exportText()), list = config.collections[0], first = fx(V)[list].find(r => !r.deleted);
  const withList = l => JSON.stringify({ ...good, data: { ...good.data, [list]: l } });
  const files = {
    "not JSON": "hello", "empty": "", "only null": "null",
    "cut in half": store.exportText().slice(0, store.exportText().length / 2),
    "from another app": JSON.stringify({ ...good, app: "someone-else" }),
    "from a newer version": JSON.stringify({ ...good, schemaVersion: V + 1 }),
    "without version": JSON.stringify({ ...good, schemaVersion: undefined }),
    "without data": JSON.stringify({ ...good, data: null }),
    "a list missing": JSON.stringify({ ...good, data: { ...good.data, [list]: undefined } }),
    "a list that is not a list": withList("x"), "an item that is null": withList([null]),
    "an item without id": withList([{ updatedAt: T }]), "an item with a wrong date": withList([{ ...first, updatedAt: "yesterday" }]),
    "the same item twice": withList([first, first]),
    "wrong value types": withList([Object.fromEntries(Object.entries(first).map(([k, v]) => [k, k === "id" || k === "updatedAt" ? v : { wrong: true }]))]),
  };
  for (const [name, file] of Object.entries(files)) assert(!(await store.previewImport(file)).ok, `accepted: ${name}`);
  same(await a.get("current"), stateOf(V, fx(V)), "the data changed");
});
await check("app: merging an old backup does not bring back deleted items", async () => {
  const { store } = await open();
  const old = store.exportText(), list = config.collections.find(c => store.list(c).length), { id } = store.list(list)[0];
  await store.remove(list, id);
  await store.applyImport(await store.previewImport(old), "merge");
  assert(!store.list(list).some(r => r.id === id), "a deleted item came back");
});

await check("app: the manifest opens the app full screen (the mode WebKit advises for keeping data on iPhone)", () => {
  const file = ["manifest.webmanifest", "manifest.json"].map(f => join(app, f)).find(existsSync);
  assert(file, "manifest.webmanifest not found");
  const m = JSON.parse(readFileSync(file, "utf8"));
  assert(["standalone", "fullscreen"].includes(m.display), 'set "display": "standalone"');
  assert(readFileSync(join(app, "index.html"), "utf8").includes(file.split(/[\\/]/).pop()), "index.html does not link the manifest");
});

// Runs the real sw.js against a stand-in for the browser, and looks at what it stored.
async function runWorker(folder, stores = new Map()) {
  const base = "https://planner.example/app/", on = {}, url = r => new URL(typeof r === "string" ? r : r.url, base).href;
  class Req { constructor(u, o = {}) { this.url = url(u); this.method = "GET"; this.cache = o.cache ?? "default"; } }
  let online = true; const stale = [];
  const fetch = async r => {
    if (!online) throw new Error("offline");
    const path = new URL(url(r)).pathname.replace("/app/", "") || "index.html", file = join(folder, path);
    if (!["reload", "no-cache", "no-store"].includes(r.cache)) stale.push(path);
    return existsSync(file) ? { ok: true, status: 200, body: readFileSync(file, "utf8"), clone() { return this; } } : { ok: false, status: 404, clone() { return this; } };
  };
  const bare = u => u.split(/[?#]/)[0];
  const cache = m => ({
    put: async (r, res) => { m.set(url(r), res); }, delete: async r => m.delete(url(r)), keys: async () => [...m.keys()].map(u => new Req(u)),
    match: async (r, o) => m.get(url(r)) ?? (o?.ignoreSearch ? m.get(bare(url(r))) : undefined),
    async add(r) { const res = await fetch(typeof r === "string" ? new Req(r) : r); if (!res.ok) throw new Error(`sw.js lists a file that does not exist: ${url(r).replace(base, "")}`); m.set(url(r), res); },
    async addAll(l) { for (const r of l) await this.add(r); },
  });
  const caches = {
    open: async n => { if (!stores.has(n)) stores.set(n, new Map()); return cache(stores.get(n)); }, keys: async () => [...stores.keys()], delete: async n => stores.delete(n), has: async n => stores.has(n),
    match: async (r, o) => { for (const m of stores.values()) { const x = await cache(m).match(r, o); if (x) return x; } },
  };
  let skipped = false, claimed = false;
  const self = { addEventListener: (n, f) => { on[n] = f; }, skipWaiting: async () => { skipped = true; }, clients: { claim: async () => { claimed = true; } }, caches, location: new URL("sw.js", base), registration: { scope: base } };
  vm.runInNewContext(readFileSync(join(folder, "sw.js"), "utf8"), Object.assign(self, { self, Request: Req, Response: class {}, URL, fetch, console, setTimeout, Promise }));
  const fire = async n => { const waits = []; on[n]?.({ waitUntil: p => waits.push(p) }); await Promise.all(waits); };
  await fire("install"); const afterInstall = new Set(stores.keys()); await fire("activate");
  return { stores, stale, skipped: () => skipped, claimed: () => claimed, afterInstall,
    async offline(path) { online = false; let p; on.fetch?.({ request: Object.assign(new Req(path), { mode: path === "./" ? "navigate" : "no-cors", headers: new Map() }), respondWith: x => { p = x; } }); try { return await p; } catch { return undefined; } } };
}
await check("app: the service worker really stores every file and serves the app offline", async () => {
  const w = await runWorker(app, new Map([["another-app-r1", new Map()], [`${config.appId}-old`, new Map()]]));
  assert(!w.stale.length, `fetched through the browser's own cache, so an update may store old files: ${w.stale.join(", ")}. Use new Request(file, { cache: "reload" })`);
  assert(w.skipped() && w.claimed(), "skipWaiting() and clients.claim() are needed, or an update waits for every window to close");
  assert(w.stores.has("another-app-r1"), "it deletes caches of other apps on the same address");
  assert(!w.stores.has(`${config.appId}-old`), "it does not delete this app's old caches");
  const own = [...w.stores.keys()].filter(n => n !== "another-app-r1");
  assert(own.length === 1 && own[0].startsWith(`${config.appId}-`), `the cache name must start with "${config.appId}-"`);
  for (const f of ["./", ...siteFiles(app).filter(f => f !== "sw.js")]) {
    const res = await w.offline(f);
    assert(res?.body === readFileSync(join(app, f === "./" ? "index.html" : f), "utf8"), `offline, "${f}" is missing or different`);
  }
});

if (previous) {
  await check("app: the update replaces the published version correctly", async () => {
    const changed = siteFiles(app).filter(f => !existsSync(join(previous, f)) || !readFileSync(join(previous, f)).equals(readFileSync(join(app, f))));
    assert(changed.length, "nothing changed");
    assert(changed.includes("sw.js"), "sw.js is identical: phones will keep the old version. Raise RELEASE");
    const old = existsSync(join(previous, "sw.js")) ? await runWorker(previous) : { stores: new Map() }, oldNames = [...old.stores.keys()];
    const w = await runWorker(app, old.stores);
    assert(![...w.stores.keys()].some(n => oldNames.includes(n)), `the published version's cache (${oldNames.join(", ")}) is kept or reused: raise RELEASE, or delete it by name`);
    const oldConfig = join(previous, "data-config.js");
    if (!existsSync(oldConfig)) { assert(config.legacy, "the published version stores data elsewhere: config.legacy is needed to read it"); return; }
    const { config: was } = await load(oldConfig, "previous-config.js"), before = was.fixtures[was.schemaVersion];
    assert(was.appId === config.appId, `appId changed from ${was.appId}: the app would start empty`);
    assert(V >= was.schemaVersion, "schemaVersion went down");
    const a = seeded(was.schemaVersion, before), store = await openStore(plain, a);
    assert(["ok", "migrated"].includes(store.status), `data from the published version does not open: ${store.error}. If stored fields changed, raise schemaVersion and add a migration`);
    if (V === was.schemaVersion) same(await dataIn(a), before, "the data changed");
    else { same(sorted(fx(was.schemaVersion)), sorted(before), `fixtures[${was.schemaVersion}] was edited: keep earlier samples as they were`); matchesSample(await dataIn(a), "after updating"); }
  });
}

console.log(failures ? `\n${failures} check(s) FAILED, ${passed} passed` : `\nAll ${passed} data checks passed. Not covered: real IndexedDB, screens, phone.`);
process.exit(failures ? 1 : 0);
