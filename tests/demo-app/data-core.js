// data-core.js: storage, migrations and backup files for a personal planner.
// Copy it into the app UNCHANGED. Everything app-specific goes in data-config.js:
//
// export const config = {
//   appId: "planner-k7q2",           // unique: apps on the same web address share one storage space
//   schemaVersion: 1,                // raise by 1 on EVERY change to the stored fields
//   collections: ["tasks"],          // every list the app stores
//   migrations: {                    // migrations[n] turns version n-1 into n and DECLARES what it touches
//     2: {
//       changes: { tasks: ["category", "tags"] },  // fields added, changed or removed, by old list name
//       renames: { tasks: "todos" },               // lists that move (or ["a", "b"] when one is split)
//       creates: ["checkins"],                     // lists that receive brand-new items
//       run: data => newData,                      // never sees deleted items; keeps id and updatedAt
//     },
//   },                               // anything touched but not declared makes the migration fail safely
//   validators: { tasks: r => typeof r.title === "string" },  // one per list, checks every field
//   fixtures: { 1: { tasks: [ ... ] } },  // the SAME sample items written in every version's format
//   legacy: { read: async () => raw | null, convert: raw => version1Data, sample: raw },
//                                    // only when taking over data an older app stored elsewhere
// };
//
// Every record is { id: string, updatedAt: ISO date, ...fields }, JSON values only.
// A deleted record stays as { id, updatedAt, deleted: true }: without that marker,
// merging an old backup would bring deleted items back.

const STATE = "current";
const FORMAT = "planner-backup";
const DAY = 86400000;
const KEEP_COPIES = 5; // enough to undo a bad import after an update, small enough to stay cheap

const clone = v => JSON.parse(JSON.stringify(v));
const canon = v => JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
const same = (a, b) => canon(a) === canon(b);
const isObject = v => !!v && typeof v === "object" && !Array.isArray(v);
const conflict = msg => Object.assign(new Error(msg), { code: "conflict" });
const nowIso = () => new Date().toISOString();
const newId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
const asList = v => (Array.isArray(v) ? v : []);

// The person's own calendar day, "YYYY-MM-DD". toISOString() gives the wrong day near midnight.
export function localDay(d = new Date()) {
  const p = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// ---------- Where the data is kept ----------

// For tests only: nothing survives a reload.
export function memoryAdapter(seed = {}) {
  const m = new Map(Object.entries(structuredClone(seed)));
  const get = k => (m.has(k) ? structuredClone(m.get(k)) : undefined);
  return {
    async get(k) { return get(k); },
    async put(k, v) { m.set(k, structuredClone(v)); },
    async delete(k) { m.delete(k); },
    async keys() { return [...m.keys()]; },
    async update(k, fn, copy) {
      const c = copy?.(get(k)), next = structuredClone(fn(get(k)));
      if (c) m.set(c.key, structuredClone(c.value));
      m.set(k, next);
      return structuredClone(next);
    },
  };
}

// The IndexedDB version stays 1 forever: changes to the data go through schemaVersion.
export async function idbAdapter(appId) {
  let db = null;
  const connect = () => new Promise((resolve, reject) => {
    const req = indexedDB.open(appId, 1);
    req.onupgradeneeded = () => req.result.createObjectStore("kv");
    req.onsuccess = () => { db = req.result; db.onclose = () => { db = null; }; resolve(db); };
    req.onerror = () => reject(req.error);
  });
  await connect();
  async function run(mode, work) {
    let tx;
    // phones may drop the connection while the app is in the background: reconnect
    try { tx = (db ?? await connect()).transaction("kv", mode); } catch { tx = (await connect()).transaction("kv", mode); }
    return new Promise((resolve, reject) => {
      let out, failure;
      tx.oncomplete = () => resolve(out);
      tx.onabort = tx.onerror = () => reject(failure ?? tx.error ?? new Error("the data could not be saved"));
      work(tx.objectStore("kv"), v => { out = v; }, e => { failure = e; tx.abort(); });
    });
  }
  return {
    get: k => run("readonly", (s, done) => { s.get(k).onsuccess = e => done(e.target.result); }),
    put: (k, v) => run("readwrite", s => { s.put(v, k); }),
    delete: k => run("readwrite", s => { s.delete(k); }),
    keys: () => run("readonly", (s, done) => { s.getAllKeys().onsuccess = e => done(e.target.result); }),
    // Read, copy, change and write in ONE transaction: all or nothing, always on the data
    // that is really stored, even when another window changed it a moment ago.
    update: (k, fn, copy) => run("readwrite", (s, done, fail) => {
      s.get(k).onsuccess = e => {
        try {
          const c = copy?.(e.target.result);
          if (c) s.put(c.value, c.key);
          const next = fn(e.target.result);
          s.put(next, k);
          done(next);
        } catch (err) { fail(err); }
      };
    }),
  };
}

// ---------- Rules ----------

function recordProblem(config, name, r) {
  if (!r || typeof r !== "object" || typeof r.id !== "string" || !r.id) return `an item in "${name}" has no id`;
  if (typeof r.updatedAt !== "string" || Number.isNaN(Date.parse(r.updatedAt))) return `an item in "${name}" has no valid date`;
  if (r.deleted) return null;
  let valid = false;
  try { valid = config.validators[name](r); } catch { /* a rule that crashes on a value rejects it */ }
  return valid ? null : `an item in "${name}" has a wrong or missing value`;
}

function dataProblem(config, data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return "the data is missing";
  for (const key of Object.keys(data)) if (!config.collections.includes(key)) return `unknown list "${key}"`;
  for (const name of config.collections) {
    if (!Array.isArray(data[name])) return `the list "${name}" is missing`;
    const seen = new Set();
    for (const r of data[name]) {
      const problem = recordProblem(config, name, r);
      if (problem) return problem;
      if (seen.has(r.id)) return `two items in "${name}" have the same id`;
      seen.add(r.id);
    }
  }
  return null;
}

// Works on a copy and throws unless every item arrives, in its place, with every field that
// the migration did not declare exactly as it was.
function migrate(config, data, from) {
  if (!isObject(data)) throw new Error("the data is missing");
  let live = {}, deleted = {};
  for (const [name, list] of Object.entries(clone(data))) {
    if (!Array.isArray(list) || list.some(r => !isObject(r) || typeof r.id !== "string" || !r.id)) throw new Error(`the list "${name}" is damaged`);
    live[name] = list.filter(r => !r.deleted);
    deleted[name] = list.filter(r => r.deleted);
  }
  for (let v = from + 1; v <= config.schemaVersion; v++) {
    const step = config.migrations?.[v];
    const run = typeof step === "function" ? step : step?.run;
    if (typeof run !== "function") throw new Error(`there is no migration to version ${v}`);
    const before = live;
    const result = run(clone(before));
    if (!isObject(result) || !Object.values(result).every(Array.isArray)) throw new Error(`the migration to version ${v} did not return lists`);
    live = clone(result);
    deleted = checkStep(v, step, before, live, deleted);
  }
  for (const [name, list] of Object.entries(deleted)) if (list.length) live[name].push(...list);
  const problem = dataProblem(config, live);
  if (problem) throw new Error(problem);
  return live;
}

// Returns the deletion markers under their new list names.
function checkStep(v, { renames = {}, changes = {}, creates = [] }, before, live, deleted) {
  const fail = msg => { throw new Error(`the migration to version ${v} ${msg}`); };
  const index = Object.fromEntries(Object.entries(live).map(([name, list]) => [name, new Map(list.map(r => [r?.id, r]))]));
  const known = Object.fromEntries(Object.keys(live).map(name => [name, new Set()]));
  const markers = {};
  for (const name of Object.keys(before)) {
    const homes = [renames[name] ?? name].flat().filter(h => index[h]);
    const free = new Set(changes[name] ?? []);
    for (const old of before[name]) {
      const home = homes.find(h => index[h].has(old.id));
      if (!home) fail(`lost an item of "${name}" (or moved it without declaring it in renames)`);
      const next = index[home].get(old.id);
      known[home].add(old.id);
      for (const field of new Set([...Object.keys(old), ...Object.keys(next)])) {
        if ((field === "updatedAt" || !free.has(field)) && !same(old[field], next[field])) fail(`changed "${field}" in "${name}" without declaring it`);
      }
    }
    if (deleted[name]?.length && !homes.length) fail(`lost the deleted items of "${name}": declare its new name in renames`);
    for (const h of homes) (markers[h] ??= []).push(...clone(deleted[name] ?? []));
  }
  for (const [name, list] of Object.entries(live)) {
    if (!creates.includes(name) && list.some(r => !known[name].has(r?.id))) fail(`added items to "${name}" without declaring it in creates`);
  }
  return markers;
}

function countChanges(config, current, next) {
  const out = { added: 0, changed: 0, removed: 0 };
  const index = list => new Map(asList(list).filter(r => r && !r.deleted).map(r => [r.id, JSON.stringify(r)]));
  for (const name of config.collections) {
    const a = index(current?.[name]), b = index(next[name]);
    for (const [id, v] of b) { if (!a.has(id)) out.added++; else if (a.get(id) !== v) out.changed++; }
    for (const id of a.keys()) if (!b.has(id)) out.removed++;
  }
  return out;
}

// Same item on both sides: the newer change wins, and a deletion counts as a change.
function merge(config, current, incoming) {
  const out = {};
  for (const name of config.collections) {
    const map = new Map(current[name].map(r => [r.id, r]));
    for (const r of incoming[name]) {
      const mine = map.get(r.id);
      if (!mine || Date.parse(r.updatedAt) > Date.parse(mine.updatedAt)) map.set(r.id, r);
    }
    out[name] = [...map.values()];
  }
  return out;
}

// ---------- The store ----------

// store.status:
//   "ok", "migrated"     normal use
//   "migration-failed"   the old data is untouched, or an older app's data could not be read
//   "damaged"            the stored data breaks the rules
//   "newer"              this copy of the app is older than its data
// The last three are read-only: show store.error in plain words. "migration-failed" and
// "damaged" can be repaired with restoreCopy() or an import with "replace". "newer" can't:
// the app must be updated first; only export works.
//
// Errors with code "conflict" mean another window changed the same thing. Nothing was written
// and the store has reloaded: show the current data and let the person decide.
export async function openStore(config, adapter) {
  const V = config.schemaVersion;
  let state = await adapter.get(STATE); // undefined: nothing stored yet
  let stored = state;                   // what the database held when this window last looked
  let status = "ok", error = null, takingOver = false, lastExport = null;
  const blank = () => ({ schemaVersion: V, revision: 0, data: Object.fromEntries(config.collections.map(c => [c, []])), firstChangeAt: null, changedAt: null, lastBackupAt: null });
  const readOnly = () => status !== "ok" && status !== "migrated";
  const versionOf = s => (isObject(s) && Number.isInteger(s.schemaVersion) && s.schemaVersion >= 1 ? s.schemaVersion : null);
  const revisionOf = s => (Number.isInteger(s?.revision) ? s.revision : 0);
  const token = s => (s === undefined ? "none" : `${versionOf(s)}.${revisionOf(s)}`);
  const NEWER = "this copy of the app is older than its data: close it and open it again, or update it";

  const copyOf = (value, reason, key = `copy:${Date.now()}-${newId().slice(0, 8)}:${reason}`) =>
    (value === undefined ? null : { key, value: { savedAt: nowIso(), reason, state: value } });
  async function tidyCopies() {
    try {
      const keys = (await adapter.keys()).filter(k => /^copy:\d/.test(k)).sort();
      for (const old of keys.slice(0, -KEEP_COPIES)) await adapter.delete(old);
    } catch { /* an extra copy does no harm */ }
  }

  // Decides the status from what is really stored.
  function assess() {
    if (state === undefined) return;
    const v = versionOf(state);
    if (v === null) { status = "damaged"; error = "the stored data has no valid version"; }
    else if (v > V) { status = "newer"; error = NEWER; }
    else if (v === V) {
      error = dataProblem(config, state.data);
      if (error) status = "damaged"; else if (status !== "migrated") status = "ok";
    }
  }
  async function reread() {
    const cur = await adapter.get(STATE);
    stored = cur;
    if (cur !== undefined) { state = cur; assess(); }
  }

  // One operation at a time, so quick taps in this window never look like conflicts.
  let queue = Promise.resolve();
  const inTurn = fn => { const p = queue.then(fn); queue = p.catch(() => {}); return p; };

  if (state === undefined) {
    try {
      let old = null;
      if (typeof config.legacy === "function") old = await config.legacy();
      else if (config.legacy) { const raw = await config.legacy.read(); old = raw == null ? null : config.legacy.convert(raw); }
      if (old) {
        takingOver = true;
        state = { ...blank(), schemaVersion: 1, data: old, firstChangeAt: nowIso(), changedAt: nowIso() };
      } else {
        state = stored = await adapter.update(STATE, cur => cur ?? blank());
      }
    } catch (e) { // nothing is written: the next start tries again
      status = "migration-failed"; error = `the data of the earlier app could not be read (${e.message})`;
    }
  }

  if (!readOnly() && (takingOver || (versionOf(state) !== null && versionOf(state) < V))) {
    const original = state;
    try {
      state = await adapter.update(STATE, cur => {
        if (cur !== undefined && !(versionOf(cur) < V)) return cur; // another window already did it
        const base = cur ?? original;
        return { ...base, schemaVersion: V, data: migrate(config, base.data, base.schemaVersion) };
      }, cur => {
        if (cur === undefined) return copyOf(original, "taken-over", "copy:taken-over");
        return versionOf(cur) < V ? copyOf(cur, `before-version-${V}`) : null;
      });
      stored = state;
      status = "migrated";
      await tidyCopies();
    } catch (e) {
      status = "migration-failed"; error = e.message; state = original;
    }
  }
  if (!readOnly()) assess();

  const write = mutate => inTurn(async () => {
    if (readOnly()) throw new Error(`the app is read-only: ${error}`);
    const seen = state;
    try {
      state = await adapter.update(STATE, cur => {
        if (versionOf(cur) !== V) throw conflict("the data was changed by another version of the app: close it and open it again");
        mutate(cur.data, seen);
        cur.changedAt = nowIso();
        cur.firstChangeAt ??= cur.changedAt;
        cur.revision = revisionOf(cur) + 1;
        return cur;
      });
      stored = state;
    } catch (e) { await reread().catch(() => {}); throw e; }
  });

  // Replaces everything in one transaction, after copying what is really stored at that moment.
  // Works in read-only states too: this is how a damaged app is repaired.
  const replaceAll = (reason, expected, build) => inTurn(async () => {
    if (status === "newer") throw new Error(NEWER);
    try {
      state = await adapter.update(STATE, cur => {
        if (versionOf(cur) > V) throw new Error(NEWER);
        if (token(cur) !== expected) throw conflict("the data was changed in another window: look at it again before replacing it");
        const data = clone(build(cur));
        const problem = dataProblem(config, data);
        if (problem) throw new Error(problem);
        const date = v => (typeof v === "string" ? v : null);
        return { ...blank(), data, revision: revisionOf(cur) + 1, changedAt: nowIso(), firstChangeAt: date(cur?.firstChangeAt) ?? nowIso(), lastBackupAt: date(cur?.lastBackupAt) };
      }, cur => copyOf(cur ?? state, reason)); // nothing stored yet: keep what was read from the earlier app
      stored = state;
      status = "ok"; error = null;
    } catch (e) { await reread().catch(() => {}); throw e; }
    await tidyCopies();
  });

  const mustBeValid = (name, r) => { const problem = recordProblem(config, name, r); if (problem) throw new Error(problem); };
  const findIn = (data, name, id) => asList(data?.[name]).find(r => r?.id === id && !r.deleted);

  function readCopy(copy) {
    const v = versionOf(copy?.state);
    if (v === null) throw new Error("this copy is damaged");
    if (v > V) throw new Error("this copy comes from a newer version of the app: update the app first");
    return migrate(config, copy.state.data, v);
  }

  function exportInfo() {
    const items = Object.values(isObject(state?.data) ? state.data : {}).flatMap(asList).filter(r => r && !r.deleted).length;
    if (readOnly() && !items) return { available: false, complete: false, items: 0, reason: `there is no readable data to save: ${error}` };
    return { available: true, complete: status !== "damaged", items, reason: status === "damaged" ? error : null };
  }

  return {
    get status() { return status; },
    get error() { return error; },
    list: name => clone(asList(state?.data?.[name]).filter(r => r && !r.deleted)),

    async add(name, fields, id = newId()) {
      const record = clone({ ...fields, id, updatedAt: nowIso() });
      mustBeValid(name, record);
      await write(data => {
        const i = data[name].findIndex(r => r.id === id);
        if (i < 0) data[name].push(record);
        else if (data[name][i].deleted) data[name][i] = record;
        else throw new Error("an item with this id already exists");
      });
      return clone(record);
    },
    // base: the item as the person saw it when they started editing (from list()). Pass it from
    // edit forms, so a change made meanwhile in another window is noticed, not overwritten.
    async change(name, id, fields, base) {
      await write((data, seen) => {
        const now = findIn(data, name, id);
        if (!now) throw conflict("this item was deleted in another window");
        const was = base ?? findIn(seen.data, name, id);
        for (const k of Object.keys(fields)) {
          if (was && !same(was[k], now[k]) && !same(fields[k], now[k])) throw conflict("this item was changed in another window");
        }
        const next = clone({ ...now, ...fields, id, updatedAt: nowIso() });
        mustBeValid(name, next);
        data[name][data[name].indexOf(now)] = next;
      });
    },
    async remove(name, id, base) {
      await write((data, seen) => {
        const now = findIn(data, name, id);
        if (!now) return;
        const was = base ?? findIn(seen.data, name, id);
        if (was && !same(was, now)) throw conflict("this item was changed in another window");
        data[name][data[name].indexOf(now)] = { id, updatedAt: nowIso(), deleted: true };
      });
    },
    // Call when the app comes back to the foreground.
    refresh: () => inTurn(reread),

    // Ask this before offering Export.
    //   available: false  there is nothing that could be saved: show reason, never a "saved" message
    //   complete: false   rescue file: the data is damaged, so the file may not import as it is
    exportInfo,
    exportText() {
      const info = exportInfo();
      if (!info.available) throw new Error(info.reason);
      lastExport = { revision: revisionOf(state), at: nowIso() };
      return JSON.stringify({ format: FORMAT, app: config.appId, schemaVersion: state.schemaVersion, exportedAt: lastExport.at, ...(info.complete ? {} : { damaged: true }), data: state.data }, null, 2);
    },

    // Writes nothing. Returns { ok: false, reason } or
    // { ok: true, exportedAt, merge: {added, changed, removed} | null, replace: {added, changed, removed} }.
    // merge is null when only "replace" is possible.
    async previewImport(text) {
      const no = reason => ({ ok: false, reason });
      await inTurn(reread);
      if (status === "newer") return no(NEWER);
      let file;
      try { file = JSON.parse(text); } catch { return no("this is not a complete backup file"); }
      if (file?.format !== FORMAT || file.app !== config.appId) return no("this file is not a backup of this app");
      const v = file.schemaVersion;
      if (!Number.isInteger(v) || v < 1) return no("the file has no valid version");
      if (v > V) return no("this backup comes from a newer version of the app: update the app first");
      let incoming;
      try { incoming = migrate(config, file.data, v); } catch (e) { return no(e.message); }
      return {
        ok: true, exportedAt: file.exportedAt, incoming, basedOn: token(stored),
        merge: readOnly() ? null : countChanges(config, state.data, merge(config, state.data, incoming)),
        replace: countChanges(config, state?.data, incoming),
      };
    },
    // Throws a "conflict" if anything changed since the preview: make a new preview and ask again.
    async applyImport(preview, mode) {
      if (!preview?.ok || (mode !== "replace" && !(mode === "merge" && preview.merge))) throw new Error("choose merge or replace");
      await replaceAll("before-import", preview.basedOn, cur => (mode === "replace" ? preview.incoming : merge(config, cur.data, preview.incoming)));
    },

    // Automatic copies, newest first: made before a migration, an import or a restore.
    // usable: false means the copy itself is damaged; it is kept, but can't be restored.
    async copies() {
      const out = [];
      for (const key of (await adapter.keys()).filter(k => String(k).startsWith("copy:"))) {
        const copy = await adapter.get(key);
        let usable = status !== "newer";
        try { readCopy(copy); } catch { usable = false; }
        out.push({ key, savedAt: copy?.savedAt ?? "", reason: copy?.reason ?? "", usable });
      }
      return out.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    },
    async restoreCopy(key) {
      const copy = await adapter.get(key);
      if (!copy) throw new Error("this copy no longer exists");
      const data = readCopy(copy); // checked completely before anything is written
      await replaceAll("before-restore", token(stored), () => data);
    },

    // Call only when saveFile() returned "shared" or "downloaded". Counts what the last exported
    // file really contains: changes made after it stay marked as not backed up.
    markBackedUp: () => inTurn(async () => {
      if (readOnly() || !lastExport) return false;
      state = await adapter.update(STATE, s => ({ ...s, lastBackupAt: lastExport.at, backedUpRevision: lastExport.revision }));
      return true;
    }),
    // remind: there are changes no backup contains, and the last backup (or first use) is old.
    backupStatus(maxAgeDays = 14, now = Date.now()) {
      const last = state?.lastBackupAt ?? null, since = last ?? state?.firstChangeAt;
      const unsaved = !!state?.changedAt && state.backedUpRevision !== revisionOf(state);
      return { lastBackupAt: last, unsaved, remind: unsaved && now - Date.parse(since) > maxAgeDays * DAY };
    },
  };
}

// Asks the phone not to clear this app's data when space runs out.
// "granted": less likely to be cleared, NOT a guarantee. "denied" or "unavailable": backups matter even more.
export async function requestPersistence() {
  try {
    if (!navigator.storage?.persist) return "unavailable";
    return (await navigator.storage.persisted?.()) || (await navigator.storage.persist()) ? "granted" : "denied";
  } catch { return "unavailable"; }
}

// Hands a file to the phone. Returns "shared", "downloaded", "cancelled" or "failed".
// Call it straight from the tap, with the text already built: the share sheet needs a fresh tap.
export async function saveFile(text, filename, type = "application/json") {
  const file = new File([text], filename, { type });
  const iphoneApp = navigator.standalone === true;
  const touch = globalThis.matchMedia?.("(pointer: coarse)").matches;
  if ((iphoneApp || touch) && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return "shared"; }
    catch (e) { if (e.name === "AbortError") return "cancelled"; } // Android refuses some file types here: download instead
  }
  // In an installed iPhone app a download link opens a screen with no way back.
  if (iphoneApp) return "failed";
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return "downloaded";
}
