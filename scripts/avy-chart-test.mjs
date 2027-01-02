// Trip planner light check (monthly avalanche knowledge check, 2026-12-01): the app's Avaluator light must read the
// chart the way Avalanche Canada's own online trip planner does (avalanche.ca/planning/trip-planner):
//  - the chart itself: danger 1 Low to 5 Extreme x Simple / Challenging / Complex gives the same colour as theirs
//    (sampled from their chart at each danger and terrain point, 2026-12-01);
//  - which rating goes on the chart: Simple terrain the rating where the route is, Challenging or Complex the day's
//    highest rating in any band (before 2026-12-01 the app used only the bands the route went through, so a
//    challenging tour below treeline on a Moderate below treeline / Considerable alpine day showed Normal caution
//    where Avalanche Canada shows Extra caution);
//  - a route with no rating on its own bands gets no light, and no rating is ever changed, only picked.
// Run: node scripts/avy-chart-test.mjs (the "phone" check runs it).
import { readFileSync } from "node:fs";
new Function(readFileSync(new URL("../ski-terrain.js", import.meta.url), "utf8"))();
const T = globalThis.tfTerrain;
let bad = 0;
const ok = (c, msg) => { if (!c) { bad++; console.log("FAIL: " + msg); } };
// Avalanche Canada's chart, 0 green Caution, 1 yellow Extra caution, 2 red Not recommended.
const AC = { 1: [0, 0, 1], 2: [0, 0, 1], 3: [0, 1, 2], 4: [1, 2, 2], 5: [2, 2, 2] };
for (const d of [1, 2, 3, 4, 5]) for (const c of [1, 2, 3]) ok(T.light(d, c) === AC[d][c - 1], `chart danger ${d} terrain ${c}: ${T.light(d, c)}, Avalanche Canada ${AC[d][c - 1]}`);
const bands = { lo: 1300, hi: 1900 };
const day = { alp: 3, tln: 2, btl: 2 };
const dg = T.dangerIn(day, bands, 600, 1200);   // a tour below treeline only
ok(dg.r === 2 && dg.band === "btl", "the route's own rating stays below treeline's (2)");
ok(!T.chartDanger(dg, 1).lifted && T.chartDanger(dg, 1).r === 2, "simple terrain: below treeline's own Moderate, never the day's highest");
const ch = T.chartDanger(dg, 2);
ok(ch.r === 3 && ch.band === "alp" && ch.lifted, "challenging terrain: the alpine's Considerable, named as the alpine's");
ok(T.light(ch.r, 2) === 1, "challenging terrain on that day: Extra caution, as Avalanche Canada shows");
ok(T.light(T.chartDanger(dg, 3).r, 3) === 2, "complex terrain on that day: Not recommended");
ok(!T.chartDanger(T.dangerIn({ alp: 4, tln: 0, btl: 0 }, bands, 600, 1200), 3).r, "a route in unrated bands gets no rating");
// Japan (alex 2027-01-02, "Yes, rating and link only"): the Japan Avalanche Network's ratings go on no chart. A watched tour's
// alert there is the network's own rating on the tour's bands, from Considerable up; in Canada it is the light, as before.
const jp = { id: "jan-7" }, ca = { id: "x" };
ok(T.ratingOnly(jp) && !T.ratingOnly(ca) && !T.ratingOnly(null), "ratings only for Japan's network");
ok(T.watchLevel(jp, dg, 3).l === 0 && T.watchLevel(jp, dg, 3).dg.r === 2, "Japan: Moderate on the tour's bands never rings, whatever the terrain or the alpine's rating");
ok([3, 4, 5].every((r) => { const w = T.watchLevel(jp, T.dangerIn({ alp: r, tln: 2, btl: 2 }, bands, 600, 2100), 1); return w.l === r - 2 && w.dg.r === r && w.dg.band === "alp" && !w.dg.lifted; }), "Japan: Considerable, High and Extreme ring as given");
ok(T.watchLevel(jp, T.dangerIn({ alp: 4, tln: 0, btl: 0 }, bands, 600, 1200), 3).l === -1, "Japan: no rating on the tour's bands, no alert");
ok(T.watchLevel(ca, dg, 3).l === 2 && T.watchLevel(ca, dg, 2).l === 1, "Canada: the light, as before");
ok(T.watchKey({ k: "a", c: [42.9, 140.7] }) === "t:jp:a" && T.watchKey({ k: "a", c: [50.1, -122.9] }) === "t:a", "Japan's saved alert levels never compare with a light's");
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
for (const f of ["notify.js", "scripts/push-loam.mjs"]) ok(/TT\.watchLevel\(/.test(read(f)) && !/TT\.light\(/.test(read(f)), `${f}: watched tours go by watchLevel`);
// The push job's own loop (scripts/push-loam.mjs), run on a watched tour in Japan and one in Canada with the same ratings.
import { appFrench, pushWords } from "./push-words.mjs";
const frT = await appFrench();
{
  const src = read("scripts/push-loam.mjs"), at = src.indexOf("for (const t of (w.tours"), loop = src.slice(at, src.indexOf("// An area whose bulletin just ran out", at));
  const send = (id, d, fr) => {
    const lines = [], area = { id, name: "Test", forecast: { id, days: [{ date: "2027-01-15", label: "Today", ...d }] } }, TT = { ...T, areaAt: () => area, bandsFor: () => bands };
    new Function("w", "avyAreas", "TT", "was", "now", "names", "lines", "keys", "W", "avySoon", "avyDay", "avyJustEnded", "avyAll", loop)({ tours: [{ k: "a", n: "Tour", c: [42.9, 140.7], lo: 600, hi: 2100, cls: 3 }] }, [{ a: area }], TT, {}, {}, [], lines, [], pushWords(fr ? "fr" : "en", frT), (f) => f.days, () => "today", () => false, []);
    return lines.join();
  };
  const hi = send("jan-7", { alp: 4, tln: 3, btl: 2 }, false), hiFr = send("jan-7", { alp: 4, tln: 3, btl: 2 }, true);
  ok(/Tour: High .*alpine/.test(hi) && !/caution|recommended|light/i.test(hi), "push, Japan: the network's rating and its band, no light: " + hi);
  ok(/Élevé/.test(hiFr) && !/Prudence|recommandé|feu/i.test(hiFr), "push, Japan, in French: " + hiFr);
  ok(send("jan-7", { alp: 2, tln: 2, btl: 1 }, false) === "", "push, Japan: Moderate sends nothing, even on complex terrain");
  ok(/Not recommended/.test(send("x", { alp: 4, tln: 3, btl: 2 }, false)), "push, Canada: the light, as before");
}
// A Special Public Avalanche Warning flagged on the bulletin is said in the push and on the bell's alert, never for
// Japan's areas (avalanche audit 2027-01-01, B3: the alerts said nothing of it).
{
  const src = read("scripts/push-loam.mjs"), at = src.indexOf("for (const t of (w.tours"), loop = src.slice(at, src.indexOf("// An area whose bulletin just ran out", at));
  const send = (id, fr, spaw) => {
    const lines = [], area = { id, name: "Test", forecast: { id, spaw, days: [{ date: "2027-01-15", label: "Today", alp: 4, tln: 3, btl: 2 }] } }, TT = { ...T, areaAt: () => area, bandsFor: () => bands };
    new Function("w", "avyAreas", "TT", "was", "now", "names", "lines", "keys", "W", "avySoon", "avyDay", "avyJustEnded", "avyAll", loop)({ tours: [{ k: "a", n: "Tour", c: [42.9, 140.7], lo: 600, hi: 2100, cls: 3 }] }, [{ a: area }], TT, {}, {}, [], lines, [], pushWords(fr ? "fr" : "en", frT), (f) => f.days, () => "today", () => false, []);
    return lines.join();
  };
  ok(/Not recommended.* · Special Public Avalanche Warning in effect$/.test(send("x", false, true)), "push, watched tour: the warning is said: " + send("x", false, true));
  ok(/ · Avertissement spécial d’avalanche pour le public en vigueur$/.test(send("x", true, true)), "push, watched tour, in French: " + send("x", true, true));
  ok(!/Warning/.test(send("x", false, false)) && !/Warning/.test(send("jan-7", false, true)), "push: no warning without one, and never in Japan");
  const flat = (f) => read(f).replace(/\s+/g, "");
  ok(/W\.avyArea\(nm,best\.r,at,[^;]*\)\+\(a\.forecast\.spaw&&!\/\^jan-\//.test(flat("scripts/push-loam.mjs")), "push, region alert: the warning is said with its area");
  const bell = read("notify.js"), def = (bell.match(/const\s+spawOf\s*=\s*([^;]+);/) || [])[1], spawOf = def ? new Function("return " + def)() : () => null;
  ok(spawOf({ spaw: true, id: "abc" }) === true && spawOf({ spaw: true, id: "jan-7" }) === false && spawOf({ id: "abc" }) === false && spawOf(null) === false, "bell: the warning flag, never for Japan");
  ok(/spaw:spawOf\(f\)/.test(flat("notify.js")) && /if\(spawOf\(f\)\)now\[now\.length-1\]\.spaw=true/.test(flat("notify.js")) && /\$\{t\.spaw\?`<smallclass="nt-spaw">SpecialPublicAvalancheWarningineffect\.<\/small>`:""\}/.test(flat("notify.js")), "bell: region and watched tour alerts print the warning");
}
// The cabin trip's days (avalanche audit 2027-01-01, B2): the warning of the cabin's bulletin is kept with the saved days
// and its end, printed above them until then, never in Japan or from the example.
{
  const trip = read("cabin-trip.js").replace(/\s+/g, "");
  ok(/if\(bf&&bf\.spaw&&!S\.example\(\)&&!jpHut\(t\)&&!\/\^jan-\/\.test\(String\(bf\.id\|\|""\)\)\)spaw=\{until:bf\.validUntil\|\|""\}/.test(trip) && /check,spaw\}\}/.test(trip), "cabin trip: the warning is kept with the trip's saved days, with its bulletin's end");
  ok(/v\.spaw&&!\(v\.spaw\.until&&Date\.parse\(v\.spaw\.until\)<Date\.now\(\)\)\?`<pclass="tp-spaw"><b>SpecialPublicAvalancheWarningineffectatthiscabin\.<\/b>/.test(trip), "cabin trip: printed above the days until the bulletin runs out");
}
ok(day.alp === 3 && day.tln === 2 && day.btl === 2, "the day's ratings are never changed");
if (bad) { console.log(`${bad} trip planner light check(s) failed`); process.exit(1); }
console.log("Trip planner light: the chart and the rating it reads match Avalanche Canada's trip planner.");
