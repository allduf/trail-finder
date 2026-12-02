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
ok(day.alp === 3 && day.tln === 2 && day.btl === 2, "the day's ratings are never changed");
if (bad) { console.log(`${bad} trip planner light check(s) failed`); process.exit(1); }
console.log("Trip planner light: the chart and the rating it reads match Avalanche Canada's trip planner.");
