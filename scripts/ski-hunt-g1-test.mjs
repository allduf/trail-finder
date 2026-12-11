// Skiing bug hunt 2026-12-10 (G1, avalanche core): checks that need no browser.
//  - A3: the estimated band heights (ski-terrain.js bandsFor) go by the area's name. Avalanche Canada regrouped its areas
//    and names each by its sub-areas, and the old rules misfired: the Columbia area ("…Central Selkirk…West Purcell…")
//    got the Rockies' heights, the north-west coast ("Boundary-Howson-…") the Kootenay Boundary's, and the north Rockies,
//    the north-west inland and the Yukon fell to the coast's without a rule. Every area name in data/avalanche.json must
//    hit a rule of its own, so the next regroup fails here instead of showing a wrong band.
// Run: node scripts/ski-hunt-g1-test.mjs (the "phone" check runs it).
import { readFileSync, existsSync } from "node:fs";
new Function(readFileSync(new URL("../ski-terrain.js", import.meta.url), "utf8"))();
const T = globalThis.tfTerrain;
let bad = 0;
const ok = (c, msg) => { if (!c) { bad++; console.log("FAIL: " + msg); } };
const is = (name, lo, hi) => { const b = T.bandsFor(name); ok(b.lo === lo && b.hi === hi, `${name}: ${b.lo}/${b.hi}, expected ${lo}/${hi}`); };
is("Badshot-Battle-Central Selkirk-Clemina-Esplanade-Goat-Gold-Jordan-North Monashee-North Selkirk-Retallack-Valhalla-West Purcell-Whatshan", 1700, 2200);
is("Dogtooth-East Purcell", 1900, 2400);
is("Glacier", 1700, 2200);
is("Banff, Yoho and Kootenay", 1900, 2400);
is("Jasper", 1900, 2400);
is("Kootenay Boundary", 1700, 2200);
is("Bonnington-Crawford-Grohman-Kokanee-Kootenay Pass-Moyie-Norns-St. Mary-Ymir", 1700, 2200);
is("Blue River-Kakwa-McBride-McGregor-Pine Pass-Premier-Quesnel-Renshaw-Robson-Sugarbowl", 1700, 2200);
is("East Kakwa-Tumbler", 1700, 2200);
is("Chic-Chocs", 900, 1100);
is("Corner Brook-Gros Morne-Northern Peninsula", 450, 650);
is("Hakuba (Japan)", 1700, 2100);
// "Boundary" alone must be no rule: the north-west coast's sub-area is not the Kootenay Boundary.
ok(typeof T.bandRule === "function" && T.bandRule("Boundary") === null, "\"Boundary\" alone hits a rule (it is a north-west coast sub-area)");
const named = (n) => typeof T.bandRule === "function" && !!T.bandRule(n);
// Today's names (2026-12-10), then whatever the data file holds now.
const NOW = ["Bow Valley-Highwood Pass-North 40-Spray - KLakes", "Waterton", "Haines Pass", "Coquihalla-Harrison-Fraser-Manning-Skagit", "East Island-North Island-South Island-West Island",
  "North Shore-Sasquatch-Sky Pilot-Tetrahedron", "Birkenhead-Duffey-South Chilcotin-Stein-Taseko", "Clearwater-North Okanagan-Rossland-Shuswap-South Okanagan",
  "Brandywine-Garibaldi-Homathko-Powell River-Spearhead-Tantalus", "Boundary-Howson-Kitimat-Nass-Rupert-Seven Sisters-Shames-Stewart", "Tutshi-Wheaton-White Pass East-White Pass West",
  "Kispiox-Microwave-Sinclair-Ningunsaw-North Bulkley-South Bulkley-Telkwa", "Akamina-Bull-Crowsnest North-Crowsnest South-Elkford East-Elkford West-Flathead-Lizard"];
for (const n of NOW) ok(named(n), `no band height rule for "${n}"`);
const file = new URL("../data/avalanche.json", import.meta.url);
if (existsSync(file)) {
  // The early season bulletin (one for the whole province, no ratings) has no bands to place.
  const areas = (JSON.parse(readFileSync(file, "utf8")).areas || []).filter((a) => a.name && !/early season bulletin/i.test(a.name));
  // A warning only: this file changes every 2 hours on its own, and a new area name there must not fail every pull
  // request's check. The warning shows on the check's run; the names above still fail here.
  for (const a of areas) if (!named(a.name)) console.log(`::warning::data/avalanche.json: no band height rule for "${a.name}" (add one to BANDS in ski-terrain.js): it shows the default heights, as an estimate`);
  console.log(`band heights: ${areas.length} area names in data/avalanche.json checked`);
} else console.log("band heights: no data/avalanche.json here, checked today's names only");
if (bad) { console.log(`${bad} Skiing bug hunt (G1) check(s) failed`); process.exit(1); }
console.log("Skiing bug hunt (G1) checks passed");
