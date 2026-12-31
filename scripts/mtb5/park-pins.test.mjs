// A lift-served bike park's pin sits at its bike trails. Run: node scripts/mtb5/park-pins.test.mjs
// alex's recording of 2026-12-29 (iPhone, MTB 3D): the "Lift-served bike park: Whistler Blackcomb" pin sat up the valley,
// 1.7 km from the nearest bike park trail: it was the middle of the whole ski resort, two mountains wide. The nightly job
// (scripts/build-bike-parks.mjs) runs here on a made-up province, in a throwaway folder. Nothing is fetched.
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, cpSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../.."), dir = mkdtempSync(join(tmpdir(), "park-pins-")), problems = [];
const metres = (a, b) => Math.hypot((a[1] - b[1]) * Math.cos((a[0] * Math.PI) / 180) * 111320, (a[0] - b[0]) * 110540);
let id = 1;
const feature = (type, coordinates, tags) => JSON.stringify({ type: "Feature", geometry: { type, coordinates }, properties: { "@type": "way", "@id": id++, ...tags } });
const hill = (name, [s, w, n, e]) => feature("Polygon", [[[w, s], [e, s], [e, n], [w, n], [w, s]]], { landuse: "winter_sports", name });
const lift = (name, a, b, bike) => feature("LineString", [[a[1], a[0]], [b[1], b[0]]], { aerialway: "chair_lift", name, ...(bike ? { "aerialway:bicycle": "summer" } : {}) });
// n short trails around a spot, 100 m apart.
const trails = (n, [lat, lon], tags) => Array.from({ length: n }, (_, i) => { const y = lat + (i - (n >> 1)) * 0.0009; return feature("LineString", [[lon - 0.001, y], [lon, y], [lon + 0.001, y]], { highway: "path", ...tags }); });

const PAID = [50.09, -122.96], LOOP = [50.42, -119.02], GRAVITY = [49.09, -117.83], CHAIR = [50.36, -119.05], LIKELY = [46.21, -74.58];
const places = [
  // Two mountains, the bike park on the west one (Whistler Blackcomb).
  hill("Two Mountains", [50.04, -123.0, 50.12, -122.86]), lift("Bike Chair", [50.085, -122.965], [50.095, -122.955], true), lift("Ski Chair", [50.08, -122.88], [50.09, -122.87]),
  // A long cross-country loop far from the bike lift, and no other trail mapped (Silver Star): the lift itself.
  hill("Loop Hill", [50.33, -119.08, 50.43, -119.0]), lift("Comet", [50.355, -119.055], [50.365, -119.045], true),
  // Gravity trails by the bike lift, more easy trails at the other end (Red Mountain).
  hill("Gravity Hill", [49.08, -117.88, 49.13, -117.81]), lift("Silver", [49.085, -117.835], [49.095, -117.825], true),
  // Lifts not known to carry bikes ("likely"): its gravity trails (Mont Tremblant).
  hill("Likely Hill", [46.19, -74.6, 46.26, -74.5]), lift("Village", [46.21, -74.58], [46.22, -74.57]),
];
const paths = [...trails(9, PAID, { bicycle: "customers", "mtb:scale": "1" }), ...trails(12, [50.06, -122.88], { "mtb:scale": "2" }),
  ...trails(30, LOOP, { "mtb:scale": "2" }), ...trails(7, GRAVITY, { "mtb:type": "downhill" }), ...trails(20, [49.12, -117.87], { "mtb:scale": "0" }), ...trails(11, LIKELY, { "mtb:scale:imba": "3" })];
try {
  mkdirSync(join(dir, "scripts"));
  cpSync(join(ROOT, "scripts/build-bike-parks.mjs"), join(dir, "scripts/build-bike-parks.mjs"));
  writeFileSync(join(dir, "places"), places.join("\n")); writeFileSync(join(dir, "paths"), paths.join("\n"));
  for (const args of [["ingest", "bc", join(dir, "places"), join(dir, "paths")], ["finish"]]) {
    const r = spawnSync(process.execPath, [join(dir, "scripts/build-bike-parks.mjs"), ...args], { encoding: "utf8" });
    if (r.status !== 0) throw new Error(`${args[0]} failed: ${r.stderr.trim().slice(0, 300)}`);
  }
  const got = JSON.parse(readFileSync(join(dir, "out/ca/bike-parks.json"), "utf8")).places;
  for (const [name, want, what] of [["Two Mountains", PAID, "its pay-to-ride trails"], ["Loop Hill", CHAIR, "its bike lift"], ["Gravity Hill", GRAVITY, "its gravity trails"], ["Likely Hill", LIKELY, "its gravity trails"]]) {
    const x = got.find((p) => p.t.name === name);
    if (!x || !x.lift) problems.push(`${name} is not a lift-served bike park`);
    else if (metres(x.c, want) > 150) problems.push(`${name}'s pin is ${Math.round(metres(x.c, want))} m from ${what}`);
    if (x && ("at" in x)) problems.push(`${name} has a leftover field in the file the site loads`);
  }
} catch (e) { problems.push(e.message); }
rmSync(dir, { recursive: true, force: true });
if (problems.length) { console.error(`✗ Lift-served bike park pins sit at their bike trails\n    ${problems.join("\n    ")}`); process.exit(1); }
console.log("✓ Lift-served bike park pins sit at their bike trails");
