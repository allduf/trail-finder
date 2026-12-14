// The saved avalanche copy is never replaced by a partial one (2026-12-14, reported by the "Skiing Today card" thread:
// data/avalanche.json built 16:25 UTC had 30 areas, 15 of Avalanche Canada's 24 with no name and no forecast, because
// its full forecast list wasn't read and only the per-point answers were; the phone and computer checks went red on every
// pull request, and phones with no signal showed nothing in Waterton, Glacier, Jasper, the Chic-Chocs...).
// Checks scripts/avy-saved-check.mjs on that case and its neighbours, and that scripts/build-winter.mjs uses it before
// writing the file. Run: node scripts/avy-saved-check-test.mjs (phone test).
import { readFileSync } from "node:fs";
import { avySavedProblems } from "./avy-saved-check.mjs";

let bad = 0;
const ok = (cond, what) => { console.log(`${cond ? "ok  " : "FAIL"} ${what}`); if (!cond) bad++; };
const now = Date.parse("2026-12-14T16:25:00Z");
const fc = (until = "2026-12-14T23:00:00Z") => ({ id: "b", validUntil: until, days: [{ date: "2026-12-14", alp: 2, tln: 2, btl: 1 }], problems: [] });
const ids = Array.from({ length: 24 }, (_, i) => `a${String(i).padStart(23, "0")}`);
const good = { areas: ids.map((id, i) => ({ id, name: `Area ${i}`, forecast: fc() })) };
// 2026-12-14 16:25: only the 9 areas the per-point answers covered came back named, with a forecast.
const partial = ids.map((id, i) => (i < 9 ? { id, name: `Area ${i}`, forecast: fc() } : { id, name: "", forecast: null }));

ok(avySavedProblems(partial, { ok: false, forecasts: 0 }, good, now).length > 0, "list not read, last copy still in date: keep the last copy (the 2026-12-14 case)");
ok(avySavedProblems(partial, { ok: true, forecasts: 24 }, good, now).length > 0, "list read with 24 forecasts but only 9 joined: keep the last copy");
ok(avySavedProblems(good.areas.map((a, i) => (i === 3 ? { ...a, name: "" } : a)), { ok: true, forecasts: 24 }, good, now).length > 0, "an area with a forecast but no name: keep the last copy");
ok(avySavedProblems(ids.map((id, i) => ({ id, name: `Area ${i}`, forecast: null })), { ok: true, forecasts: 0 }, good, now).length > 0, "empty list while saved bulletins are in date: keep the last copy");
ok(avySavedProblems(good.areas, { ok: true, forecasts: 24 }, good, now).length === 0, "full answer: saved");
ok(avySavedProblems(good.areas.slice(0, 20), { ok: true, forecasts: 20 }, good, now).length === 0, "Avalanche Canada forecasts fewer areas (20 of 24) and all 20 joined: saved");
const expired = { areas: ids.map((id, i) => ({ id, name: `Area ${i}`, forecast: fc("2026-04-30T23:00:00Z") })) };
ok(avySavedProblems(ids.map((id, i) => ({ id, name: `Area ${i}`, forecast: null })), { ok: true, forecasts: 0 }, expired, now).length === 0, "off season (empty list, last bulletins expired): saved");
ok(avySavedProblems(partial, { ok: false, forecasts: 0 }, expired, now).length === 0, "list not read but every saved bulletin expired: the fresh points are better, saved");
ok(avySavedProblems(partial.concat([{ id: "jan-1", name: "Tateyama (Japan)", forecast: null }]), { ok: true, forecasts: 9 }, good, now).length === 0, "Japan's areas don't count");

// build-winter.mjs checks before it writes data/avalanche.json, and keeps the last file when the check says no.
const src = readFileSync(new URL("./build-winter.mjs", import.meta.url), "utf8");
const at = src.indexOf("avySavedProblems(areas, list, old)"), write = src.indexOf('writeFileSync(new URL("avalanche.json"');
ok(at > 0 && write > at, "build-winter.mjs checks the new copy before writing data/avalanche.json");
ok(/if \(why\.length && old\) throw/.test(src), "build-winter.mjs keeps the last file when the copy is incomplete");
ok(/list\.ok = true/.test(src), "build-winter.mjs says whether Avalanche Canada's full forecast list was read");

if (bad) { console.log(`${bad} failed`); process.exit(1); }
console.log("All saved avalanche copy checks passed");
