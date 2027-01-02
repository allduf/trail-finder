// The saved avalanche copy never drops a bulletin Avalanche Canada still gives (2026-12-14, reported by the "Skiing
// Today card" thread: data/avalanche.json built 16:25 UTC had 15 of Avalanche Canada's 24 areas with no name and no
// forecast, because its full forecast list wasn't read and only the per-point answers were; the phone and computer
// checks went red on every pull request, and phones with no signal showed nothing in Waterton, Glacier, Jasper, the
// Chic-Chocs...). Checks scripts/avy-saved-check.mjs on that case and its neighbours, and that scripts/build-winter.mjs
// uses it before writing the file. Run: node scripts/avy-saved-check-test.mjs (phone test).
import { readFileSync } from "node:fs";
import { avyMerge, janKeep } from "./avy-saved-check.mjs";

let bad = 0;
const ok = (cond, what) => { console.log(`${cond ? "ok  " : "FAIL"} ${what}`); if (!cond) bad++; };
const now = Date.parse("2026-12-14T16:25:00Z");
const fc = (id, until = "2026-12-14T23:00:00Z", days = [{ date: "2026-12-14", alp: 2, tln: 2, btl: 1 }]) => ({ id, issued: "2026-12-13T23:00:00Z", validUntil: until, days, problems: [] });
const ids = Array.from({ length: 24 }, (_, i) => `a${String(i).padStart(23, "0")}`);
const rings = [[49, -123, 49, -122, 50, -122, 50, -123]];
const good = { builtAt: "2026-12-14T14:25:04Z", areas: ids.map((id, i) => ({ id, name: `Area ${i}`, rings, forecast: fc(`old${i}`) })) };
// 2026-12-14 16:25: only the 9 areas the per-point answers covered came back named, with a forecast.
const partial = ids.map((id, i) => (i < 9 ? { id, name: `Area ${i}`, rings, forecast: fc(`new${i}`) } : { id, name: "", rings, forecast: null }));
const full = (r) => r.areas.filter((a) => a.name && a.forecast && a.forecast.days.length).length;

let r = avyMerge(partial, { ok: false, ids: [] }, good, now);
ok(full(r) === 24 && r.kept.length === 15 && r.problems.length === 0, "list not read (the 2026-12-14 case): all 24 areas named with a bulletin");
ok(r.areas[0].forecast.id === "new0" && r.areas[20].forecast.id === "old20", "  fresh bulletins where read, the last saved one elsewhere");
ok(r.areas[20].forecast.liveAt === Date.parse(good.builtAt), "  a kept bulletin says when it was last read (the app's saved-copy warning after 12 h)");
r = avyMerge(partial, { ok: true, ids }, good, now);
ok(full(r) === 24, "list read with 24 bulletins but only 9 joined: the other 15 keep their last saved bulletin");
r = avyMerge(partial, { ok: true, ids: ids.slice(0, 9) }, good, now);
ok(full(r) === 9 && r.areas[20].name === "Area 20" && r.areas[20].forecast === null, "Avalanche Canada forecasts only 9 areas now: the others have none (names kept)");
const expired = { builtAt: good.builtAt, areas: good.areas.map((a) => ({ ...a, forecast: fc(a.forecast.id, "2026-12-14T10:00:00Z") })) };
r = avyMerge(partial, { ok: false, ids: [] }, expired, now);
ok(full(r) === 9 && r.kept.length === 0 && r.areas[20].name === "Area 20", "list not read, last bulletins expired: never kept (names kept)");
const noDate = { builtAt: good.builtAt, areas: good.areas.map((a) => ({ ...a, forecast: { ...a.forecast, validUntil: "" } })) };
ok(avyMerge(partial, { ok: false, ids: [] }, noDate, now).kept.length === 0, "a saved bulletin with no valid-until is never kept");
r = avyMerge(ids.map((id) => ({ id, name: "", rings, forecast: null })), { ok: true, ids: [] }, expired, now);
ok(full(r) === 0 && r.areas.every((a) => a.name), "off season (empty list): no bulletins, names kept");
ok(full(avyMerge(ids.map((id) => ({ id, name: "", rings, forecast: null })), { ok: true, ids: [] }, good, now)) === 24, "empty list while saved bulletins are in date: they are kept");
r = avyMerge(partial.map((a, i) => (i === 3 ? { ...a, name: "", forecast: { ...a.forecast, title: "" } } : a)), { ok: true, ids }, null, now);
ok(r.problems.length === 1 && r.areas[3].forecast === null, "a forecast with no name anywhere: left out and reported, never saved nameless");
r = avyMerge(partial.map((a, i) => (i === 3 ? { ...a, name: "", forecast: { ...a.forecast, title: "Glacier" } } : a)), { ok: true, ids }, null, now);
ok(r.areas[3].name === "Glacier" && r.problems.length === 0, "a nameless area takes its bulletin's title");
const early = { builtAt: good.builtAt, areas: good.areas.map((a, i) => (i === 20 ? { ...a, name: "Avalanche Canada early season bulletin", forecast: { ...fc("e", "2026-12-14T10:00:00Z"), title: "Avalanche Canada early season bulletin" } } : a)) };
ok(avyMerge(partial, { ok: false, ids: [] }, early, now).areas[20].name === "", "a stand-in title (early season bulletin) is never carried as an area's name");
const earlyIn = { builtAt: good.builtAt, areas: early.areas.map((a, i) => (i === 20 ? { ...a, forecast: { ...a.forecast, validUntil: "2026-12-15T23:00:00Z" } } : a)) };
r = avyMerge(partial, { ok: false, ids: [] }, earlyIn, now);
ok(r.areas[20].forecast.id === "e" && r.areas[20].name === "Avalanche Canada early season bulletin", "  a kept in-date early season bulletin keeps the label it was saved with");
const noDays = partial.map((a, i) => (i === 0 ? { ...a, forecast: { ...a.forecast, id: "nodays", days: [] } } : a));
ok(avyMerge(noDays, { ok: false, ids: [] }, good, now).areas[0].forecast.id === "nodays", "a fresh bulletin with no danger days stands (never replaced by an older rated one)");
r = avyMerge([{ id: ids[0], name: "Area 0", rings: [], forecast: fc("p0") }, { id: "brandnew", name: "New", rings: [], forecast: fc("pn") }], { ok: false, ids: [], areasOk: false }, good, now);
ok(r.areas[0].forecast.id === "p0" && r.areas[0].rings.length && full(r) === 25 && r.areas.some((a) => a.id === "brandnew"), "no outlines came back: the last file's outlines, fresh bulletins on their areas, a new area kept");
r = avyMerge([{ id: ids[0], name: "Area 0", rings: [[1, 2]], forecast: fc("p0") }], { ok: true, ids: [ids[0]], areasOk: false }, good, now);
ok(full(r) === 1, "no outlines, list read and it forecasts one area: the old bulletins of the others are not kept");
r = avyMerge([], { ok: false, ids: [], areasOk: false }, expired, now);
ok(full(r) === 0 && r.areas.length === 24, "no outlines and expired old bulletins: outlines kept, no bulletins");
ok(avyMerge(partial.concat([{ id: "jan-1", name: "Tateyama (Japan)", forecast: null }]), { ok: true, ids }, good, now).areas.some((a) => a.id === "jan-1"), "Japan's areas are left alone");

// Japan (audit 2026-12-25): one failed read of an area's page saved it with no bulletin while its last one was in date.
{
  const jan = (o) => ({ id: "jan-1", name: "Hakuba (Japan)", rings, ...o }), last = { builtAt: good.builtAt, areas: [jan({ forecast: fc("jan-9") })] }, late = Date.parse("2026-12-15T00:00:00Z");
  const run = (a, t = now) => { const l = [jan(a)], kept = janKeep(l, last, t); return { a: l[0], kept }; };
  let k = run({ failed: true, forecast: null });
  ok(k.a.forecast?.id === "jan-9" && k.a.forecast.liveAt === Date.parse(good.builtAt) && k.kept.length === 1 && !("failed" in k.a), "Japan, page not read: the last in-date bulletin is kept, with when it was read");
  ok(run({ failed: true, forecast: null }, late).a.forecast === null, "  never an expired one");
  ok(run({ failed: true, forecast: null }, late).a.ended === "2026-12-14T23:00:00Z", "  but when it ended, so the same danger the next morning doesn't ring again");
  ok(run({ forecast: null }).a.forecast === null, "  a page read with no bulletin stands");
  ok(run({ forecast: fc("jan-10") }).a.forecast.id === "jan-10", "  a new bulletin stands");
  // The "Last read" time beside "No danger rating here" is the area's own: a page that didn't answer never counts as read (2027-01-01).
  const l2 = [jan({ failed: true, forecast: null })]; janKeep(l2, { areas: [jan({ readAt: "2026-12-14T21:00:00Z" })] }, late);
  ok(l2[0].readAt === "2026-12-14T21:00:00Z" && run({ forecast: null }).a.readAt === new Date(now).toISOString() && !run({ failed: true, forecast: null }).a.readAt, "  when an area was last read: only when its page answered");
}

// build-winter.mjs merges before it writes data/avalanche.json.
const src = readFileSync(new URL("./build-winter.mjs", import.meta.url), "utf8");
const at = src.indexOf("avyMerge(areas, list, old)"), write = src.indexOf('writeFileSync(new URL("avalanche.json"');
ok(at > 0 && write > at, "build-winter.mjs merges the new copy with the last one before writing data/avalanche.json");
ok(/janKeep\(/.test(src.slice(0, write).replace(/^import.*$/gm, "")), "build-winter.mjs keeps Japan's bulletins the same way");
ok(/list\.ok = true/.test(src) && /list\.ids\.add/.test(src), "build-winter.mjs says whether Avalanche Canada's full list was read and what it forecasts");

if (bad) { console.log(`${bad} failed`); process.exit(1); }
console.log("All saved avalanche copy checks passed");
