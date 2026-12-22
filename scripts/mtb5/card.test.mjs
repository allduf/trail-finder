// MTB bug hunt pass 5 (2026-12-18), the trail card group: the checks that need no browser.
//  A1: the Canada name index (scripts/build-name-index.mjs) listed walkers' and skiers' paths with no bike tag as
//      "Trail" for the MTB search (hiking trails in a BC park opened as bike trails).
//  F3: a riding area outside its zone's box (scripts/zone-box-check.mjs): Sugarloaf Mountain's trails vanished from the
//      map when zoomed in on them.
// Run: node scripts/mtb5/card.test.mjs   (exits 1 on a failure)
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = fileURLToPath(new URL("../../", import.meta.url));
const bad = [];
const ok = (cond, what) => { if (!cond) bad.push(what); };
const run = (script, args) => spawnSync(process.execPath, [join(root, "scripts", script), ...args], { encoding: "utf8" });

// ---------- A1: the Canada name index ----------
{
  const dir = mkdtempSync(join(tmpdir(), "mtb5-card-")), chunks = join(dir, "c"), out = join(dir, "names.json");
  mkdirSync(chunks);
  const g = [45.5, -73.5, 45.501, -73.501, 45.502, -73.502, 45.503, -73.503];
  writeFileSync(join(chunks, "45_-74.4.json"), JSON.stringify({ v: 1, names: [
    { t: "w", id: 1, c: [45.5, -73.5], tags: { highway: "path", name: "Ski Tour Path Test", "piste:type": "skitour" } },
    { t: "w", id: 2, c: [45.6, -73.5], tags: { highway: "path", name: "Hiking Grade Test", sac_scale: "mountain_hiking" } },
    { t: "w", id: 3, c: [45.7, -73.5], tags: { highway: "footway", name: "Walkers Sign Test", foot: "designated" } },
    { t: "w", id: 4, c: [45.8, -73.5], tags: { highway: "path", name: "Area Path Test", sac_scale: "hiking" } },   // in the chunk's MTB list (a riding area)
    { t: "w", id: 5, c: [45.9, -73.5], tags: { highway: "path", name: "Shared Path Test", sac_scale: "hiking", bicycle: "yes" } },
    { t: "w", id: 6, c: [46.0, -73.5], tags: { highway: "path", name: "Plain Path Test" } },   // no use tags at all: stays a "Trail"
    { t: "w", id: 7, c: [46.1, -73.5], tags: { highway: "path", name: "Rated Path Test", sac_scale: "hiking", "mtb:scale": "2" } },
    { t: "r", id: 8, c: [46.2, -73.5], tags: { type: "route", route: "hiking", name: "Hiking Route Test" } },
  ], mtb: { ways: { 4: { tags: { highway: "path", name: "Area Path Test", sac_scale: "hiking", "tf:area": "Test Area" }, g } } } }));
  const r = run("build-name-index.mjs", [chunks, out]);
  ok(r.status === 0, `build-name-index.mjs failed: ${(r.stderr || "").split("\n")[0]}`);
  let names = [];
  try { names = JSON.parse(readFileSync(out, "utf8")).names.map((e) => e[0]); } catch { ok(false, "build-name-index.mjs wrote no names file"); }
  for (const n of ["Ski Tour Path Test", "Hiking Grade Test", "Walkers Sign Test"]) ok(!names.includes(n), `the name index lists “${n}”, a walkers' or skiers' path with no bike tag (A1)`);
  for (const n of ["Area Path Test", "Shared Path Test", "Plain Path Test", "Rated Path Test", "Hiking Route Test"]) ok(names.includes(n), `the name index lost “${n}”`);
  // The same test in the page (index.html) and in the nightly build: one list of bike keys.
  const key = (src) => (src.match(/const BIKE_KEY = (\/.+\/);/) || [])[1];
  const a = key(readFileSync(join(root, "index.html"), "utf8")), b = key(readFileSync(join(root, "scripts/build-name-index.mjs"), "utf8"));
  ok(a && a === b, "index.html and scripts/build-name-index.mjs no longer use the same list of bike tags (BIKE_KEY)");
}

// ---------- F3: riding areas inside their zone's box ----------
{
  // The check runs on the two files kept in the repository (index.html's zones and data/riding-areas.json), in a folder
  // of their own: its second half reads the zones' built trail files when they are there, and what the jobs built last
  // night must not fail this test (code review 2026-12-18). What it says about today's files is printed as a note.
  const site = (html) => { const d = mkdtempSync(join(tmpdir(), "mtb5-zones-")); mkdirSync(join(d, "data")); writeFileSync(join(d, "index.html"), html);
    writeFileSync(join(d, "data/riding-areas.json"), readFileSync(join(root, "data/riding-areas.json"))); return d; };
  const html = readFileSync(join(root, "index.html"), "utf8");
  const r = run("zone-box-check.mjs", [site(html)]);
  ok(r.status === 0, `zone-box-check.mjs fails on this checkout's zones and riding areas: ${(r.stderr || r.stdout || "").split("\n").slice(0, 3).join(" ")}`);
  const built = run("zone-box-check.mjs", []);
  console.log(`  note: with today's built trail files (data/mtb-*.json), zone-box-check.mjs says: ${(built.status === 0 ? built.stdout : built.stderr || "").trim().split("\n").slice(0, 4).join(" ").slice(0, 600) || "nothing"}`);
  // With Merritt's old box (east edge -120.62) the check names Sugarloaf Mountain.
  const old = html.replace(/(\{ id: "mer", name: "Merritt", box: \[[^\]]*?)-120\.\d+\] \}/, "$1-120.62] }");
  ok(old !== html, "Merritt's zone box was not found in index.html");
  const o = run("zone-box-check.mjs", [site(old)]);
  ok(o.status === 1 && /Sugarloaf Mountain/.test(o.stderr || ""), "zone-box-check.mjs does not catch Sugarloaf Mountain outside Merritt's old box (F3)");
}

// ---------- climbing trails a local source names (directions.js HAND) ----------
// alex 2026-12-22 ("double check all the uphill trail"): Sunnyside Up in Revelstoke, one way uphill on the club's own
// page, had no direction at all on its card. Upstream (alex rides it as a climb, 2026-12-21) with it.
{
  globalThis.window = globalThis;
  await import(join(root, "directions.js"));
  // alex 2026-12-22, "add all": the seven a local source describes as a climb, and "Going Up Trail" by its name.
  for (const [name, at] of [["Sunnyside Up", [50.9262, -118.1387]], ["Upstream", [49.79, -123.099]], ["Farside", [50.0818, -123.0363]], ["Darwin's", [50.1156, -123.0029]], ["Sirloin", [50.1155, -122.9998]],
    ["Jack's", [49.776, -123.1199]], ["Tamarack", [49.0404, -117.8034]], ["Apex Trail", [49.9115, -119.4839]], ["Royal Assent", [50.1661, -119.2085]],
    // alex 2026-12-22, "Search and add arrows": the climbs the search of club, society and tourism pages found.
    ["50 Shades More", [49.7754, -123.1122]], ["Piece of Cake", [50.0963, -123.0047]], ["Lower Griffen", [49.3558, -123.0329]], ["Good Sir Martin Trail", [49.332, -122.9832]], ["Too Much Info", [50.0879, -120.7462]],
    ["Lone Pine", [50.0792, -120.7379]], ["Pneuma", [50.8901, -114.7468]], ["Road to Gondor", [50.885, -114.7754]], ["Sisyphus", [51.0194, -118.2542]]]) {
    const r = globalThis.tfDir.of({ highway: "path", name }, [at, [at[0] + 0.002, at[1] + 0.002]], 1);
    ok(r && r.dir === "climb" && /says /.test(r.why), `${name} is not a climbing trail with its source on its card (${r && r.dir})`);
  }
  const up = globalThis.tfDir.of({ highway: "path", name: "Going Up Trail" }, [[49.507, -115.708], [49.509, -115.731]], 1);
  ok(up && up.dir === "climb", `Going Up Trail is not a climbing trail (${up && up.dir})`);
  // (the other Farside, in Squamish, and names that only hold "up" stay as they were)
  // (Pemberton's Piece of Cake is another trail: only Whistler's is the one WORCA calls a climbing trail)
  const cake = globalThis.tfDir.of({ highway: "path", name: "Piece of Cake" }, [[50.3077, -122.8072], [50.308, -122.807]], 1);
  ok(cake && cake.dir === "both", `Piece of Cake in Pemberton reads as ${cake && cake.dir}`);
  const far = globalThis.tfDir.of({ highway: "path", name: "Farside" }, [[49.72, -123.1], [49.721, -123.101]], 1);
  ok(far && far.dir === "both", `Farside in Squamish reads as ${far && far.dir}`);
  for (const name of ["Sunny Side Up", "Get Up On It", "Surf's Up"]) { const r = globalThis.tfDir.of({ highway: "path", name }, [[50, -123], [50.001, -123.001]], 1); ok(r && r.dir === "both", `${name} reads as ${r && r.dir}`); }
}

if (bad.length) { console.error(`mtb5 card test: ${bad.length} problem${bad.length === 1 ? "" : "s"}:\n  ` + bad.join("\n  ")); process.exit(1); }
console.log("mtb5 card test: the Canada name index leaves out walkers' paths with no bike tag, and every riding area is inside its zone's box.");
