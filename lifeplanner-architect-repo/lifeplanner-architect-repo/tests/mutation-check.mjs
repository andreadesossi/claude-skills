#!/usr/bin/env node
// Puts known bugs back, one at a time, and makes sure check-data.mjs notices each of them.
// Usage: node tests/mutation-check.mjs
import { mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const here = dirname(fileURLToPath(import.meta.url)), skill = join(here, "../lifeplanner-architect");
const CORE = "data-core.js", CONFIG = "data-config.js", SW = "sw.js";
const bugs = [
  ["A deletion markers lost on rename", CORE, "for (const h of homes) (markers[h] ??= [])", "for (const h of homes) if (h === name) (markers[h] ??= [])"],
  ["A undeclared rename drops markers silently", CORE, "if (deleted[name]?.length && !homes.length) fail(", "if (false) fail("],
  ["B restore refused in read-only states", CORE, 'if (status === "newer") throw new Error(NEWER);\n    try {', "if (readOnly()) throw new Error(error);\n    try {"],
  ["B copy restored without checking it", CORE, "return migrate(config, copy.state.data, v);", "return copy.state.data;"],
  ["B damaged data not kept before a restore", CORE, "}, cur => copyOf(cur ?? state, reason));", "}, () => null);"],
  ["B status stays read-only after repair", CORE, 'status = "ok"; error = null;\n    } catch', "} catch"],
  ["B data without a version opens as normal", CORE, 'if (v === null) { status = "damaged";', 'if (v === null) { status = "ok";'],
  ["C empty export after a failed takeover", CORE, "if (readOnly() && !items) return", "if (false) return"],
  ["C empty planner saved after a failed takeover", CORE, 'status = "migration-failed"; error = `the data of', 'await adapter.put(STATE, blank()); status = "migration-failed"; error = `the data of'],
  ["C rescue file not marked", CORE, "...(info.complete ? {} : { damaged: true }), ", ""],
  ["D pre-import copy from memory instead of storage", CORE, "cur => copyOf(cur ?? state, reason)", "() => copyOf({ ...state, data: { ...state.data, tasks: [] } }, reason)"],
  ["D replace ignores later changes", CORE, "if (token(cur) !== expected) throw", "if (false) throw"],
  ["D same field overwritten silently", CORE, "if (was && !same(was[k], now[k]) && !same(fields[k], now[k])) throw", "if (false) throw"],
  ["D delete ignores a later change", CORE, "if (was && !same(was, now)) throw", "if (false) throw"],
  ["D quick taps look like conflicts", CORE, "const p = queue.then(fn);", "const p = fn();"],
  ["D later change counted as backed up", CORE, "backedUpRevision: lastExport.revision", "backedUpRevision: revisionOf(s)"],
  ["E contents not compared", CORE, "&& !same(old[field], next[field])) fail(", "&& false) fail("],
  ["E lost item hidden by the same id elsewhere", CORE, "const home = homes.find(h => index[h].has(old.id));", "const home = homes.find(h => index[h].has(old.id)) ?? (Object.values(index).some(m => m.has(old.id)) ? null : undefined);\n      if (home === null) continue;"],
  ["E invented items accepted", CORE, "if (!creates.includes(name) &&", "if (false &&"],
  ["old app writes to newer data", CORE, 'else if (v > V) { status = "newer"; error = NEWER; }', 'else if (v > V) { status = "ok"; }'],
  ["app: migration turns the category into the wrong tag", CONFIG, "tags: category ? [category] : []", "tags: []"],
  ["app: earlier app's ticks not taken over", CONFIG, "habits: raw.habits.map(h => ({ ...h,", "habits: raw.habits.map(h => ({ ...h, days: [],"],
  ["sw: file only named in a comment", SW, '"app.js", ', '/* "app.js" */ '],
  ["sw: a listed file does not exist", SW, '"app.js", ', '"app.js", "missing.js", '],
  ["sw: files taken from the browser's own cache", SW, '{ cache: "reload" }', "{ }"],
  ["sw: deletes other apps' caches", SW, "k.startsWith(`${APP}-`) && k !== CACHE", "k !== CACHE"],
  ["sw: published version's cache kept", SW, 'k === "planner-v1" || ', ""],
];
let missed = 0;
for (const [name, file, from, to] of [["(no bug: must pass)", CORE, "", ""], ...bugs]) {
  const dir = mkdtempSync(join(tmpdir(), "mutation-"));
  cpSync(skill, join(dir, "skill"), { recursive: true }); cpSync(join(here, "demo-app"), join(dir, "app"), { recursive: true });
  cpSync(join(skill, "assets/data-core.js"), join(dir, "app/data-core.js"));
  const target = join(dir, "app", file), text = readFileSync(target, "utf8");
  if (text.split(from).length !== 2 && from) { console.log(`ERROR   ${name}: the code to change was not found once`); missed++; continue; }
  writeFileSync(target, from ? text.replace(from, () => to) : text);
  if (file === CORE) cpSync(target, join(dir, "skill/assets/data-core.js"));
  const r = spawnSync("node", [join(dir, "skill/scripts/check-data.mjs"), join(dir, "app"), "--previous", join(here, "old-app")], { encoding: "utf8" });
  const caught = r.status !== 0, ok = from ? caught && r.stdout.includes("FAIL ") : !caught;
  if (!ok) missed++;
  console.log(`${ok ? "OK      " : "MISSED  "}${name}${from && ok ? `  ->  ${r.stdout.split("\n").find(l => l.startsWith("FAIL")).slice(6, 90)}` : ""}`);
  rmSync(dir, { recursive: true, force: true });
}
console.log(missed ? `\n${missed} problem(s)` : `\nAll ${bugs.length} bugs are caught.`);
process.exit(missed ? 1 : 0);
