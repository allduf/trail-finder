// Tests for the MTB data jobs (MTB bug hunt pass 5, 2026-12-18). Run: node scripts/mtb5/data.test.mjs
// Needs the built data files in data/ (bash scripts/site-data.sh get). Nothing is fetched: the jobs' rules run on the
// real zone files, and the alpine and official jobs run whole in a throwaway folder with the network stubbed.
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, cpSync, rmSync, existsSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import { liftParks, liftPark, offData, inZone, inBox, areasOf, shrunk, ZONES } from "../build-mtb.mjs";
import { infoUnmatched } from "../audit.mjs";
import { isMtb, areaTagged } from "../build-canada.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (f) => JSON.parse(readFileSync(join(ROOT, f), "utf8"));
const zone = (id) => read(`data/mtb-${id}.json`);
const geo = (g) => Array.from({ length: g.length / 2 }, (_, i) => ({ lat: g[2 * i], lon: g[2 * i + 1] }));
const pts = (g) => geo(g).map((p) => [p.lat, p.lon]);
let bad = 0;
const check = (name, problems) => {
  if (problems.length) { bad++; console.error(`✗ ${name}\n    ${problems.slice(0, 12).join("\n    ")}`); } else console.log(`✓ ${name}`);
};
// A way of a zone file as the build sees it, without the lift marks of the last build.
const asBuilt = (id, w) => { const tags = { ...w.tags }; delete tags["tf:lift"]; delete tags["tf:lift-why"]; return { w: { id: +id, geometry: geo(w.g) }, tags }; };

// ---------- F1: loops at Canada Olympic Park (Calgary) used WinSport's lift-served bike park trails ----------
// WinSport has no named resort area on the map, so its data/lift-parks.json entry never took effect: 0 ways of
// data/mtb-yyc.json were bike park trails. Its entry now has a centre and a radius.
{
  const p = [], yyc = zone("yyc"), parks = liftParks([], yyc.box);
  const WINSPORT = ["Muscle Hamster", "BBQ Jello", "Squirrely Dan", "Haircut Rabbit", "Tender Vittles", "Pandamonium", "Dragon Slayer", "Double Jeopardy",
    "Toad's Salami", "Needatowie", "Safari", "Lazer Fade"];
  // Pedal trails of Paskapoo Slopes and around Canada Olympic Park, next to the hill.
  const PEDAL = ["Down Right", "Tonic", "Lemon Orchard", "Gin Ger Lee", "Zues", "Beaver Fever", "SFD", "Ridge Run", "The Bodhi Tree", "Hawkeye", "Mr. T",
    "Turtle Soup", "Jungle Run", "Homestead", "Bush Party", "Low Road", "High Road", "Gully"];
  if (!parks.some((k) => k.name === "WinSport Bike Park")) p.push("WinSport Bike Park is not a lift park of the Calgary zone");
  const lift = new Set(), all = new Set();
  let n = 0;
  for (const [id, way] of Object.entries(yyc.ways)) {
    const { w, tags } = asBuilt(id, way);
    if (tags.name) all.add(tags.name);
    if (liftPark(parks, w, tags, null)) { n++; if (tags.name) lift.add(tags.name); }
  }
  WINSPORT.forEach((x) => { if (!all.has(x)) p.push(`${x} is not in data/mtb-yyc.json any more: update this test`); else if (!lift.has(x)) p.push(`${x} (WinSport) is not a bike park trail`); });
  PEDAL.forEach((x) => { if (!all.has(x)) p.push(`${x} is not in data/mtb-yyc.json any more: update this test`); else if (lift.has(x)) p.push(`${x} (a pedal trail) is marked as a bike park trail`); });
  [...lift].filter((x) => !WINSPORT.includes(x)).forEach((x) => p.push(`${x} is marked as a WinSport bike park trail`));
  if (n < 12 || n > 20) p.push(`${n} ways marked (expected WinSport's 16 or so)`);
  if (liftParks([], zone("wh").box).some((k) => k.name === "WinSport Bike Park")) p.push("WinSport is a lift park of the Whistler zone too");
  check(`F1 WinSport's ${WINSPORT.length} trails are bike park trails (${n} ways), the pedal trails next to them are not`, p);
}

// ---------- F2: pedal and climb trails inside a resort area read "Bike park trail · lift access" ----------
// Every way the last build marked tf:lift goes through the rule again, as if inside that park.
{
  const p = [], dirs = read("data/directions.json").ways;
  const PEDAL = { wh: ["Blackcomb Bench Climb", "Out of the Dust", "Micro Climate Access", "Blackcomb XCO", "Roam in the Loam", "Upper Golden Boner", "Lower Golden Boner",
    "Magic Chair Part 2", "Magic Chair 3", "Ride Don't Slide", "Million Dollar", "Four Eyes", "Quick Exit"], kam: ["Packhorse Climb"], rev: ["Bottoms Up Climb"] };
  // Real bike park trails stay bike park trails (Ride Don't Slide's lower part is in the park's network).
  const PARK = { wh: ["Top of the World", "Big Timber", "Freight Train", "Schleyer", "Ninja Cougar", "Earth Circus", "Lower Ride Don't Slide", "B-Line Connector"],
    gol: ["Buffalo Jump"], rev: ["All Star"], fer: ["Double Creek"] };
  let kept = 0, freed = 0;
  for (const id of [...new Set([...Object.keys(PEDAL), ...Object.keys(PARK)])]) {
    const z = zone(id), off = offData(z.box), lift = new Set(), pedal = new Set();
    for (const [wid, way] of Object.entries(z.ways)) {
      if (!way.tags["tf:lift"]) continue;
      const { w, tags } = asBuilt(wid, way), park = { name: way.tags["tf:lift"], box: [-90, -180, 90, 180], polys: [[[[-89, -179], [-89, 179], [89, 179], [89, -179]]]] };   // a resort area, everywhere
      const still = !!liftPark([park], w, tags, off, dirs);
      if (still) kept++; else freed++;
      // By name, except the Whistler South network's Ride Don't Slide, whose lower part is the park's.
      if (tags.name) (still ? lift : pedal).add(tags.name);
    }
    (PEDAL[id] || []).forEach((x) => { if (lift.has(x)) p.push(`${id}: ${x} is still a bike park trail`); else if (!pedal.has(x)) p.push(`${id}: ${x} has no tf:lift way in data/mtb-${id}.json any more: update this test`); });
    (PARK[id] || []).forEach((x) => { if (pedal.has(x)) p.push(`${id}: ${x} (a bike park trail) is no longer one`); else if (!lift.has(x)) p.push(`${id}: ${x} has no tf:lift way in data/mtb-${id}.json any more: update this test`); });
  }
  if (freed > kept / 4) p.push(`${freed} ways freed and ${kept} kept: the rule frees too much`);
  check(`F2 climbs and pedal trails inside a resort area are not bike park trails (${freed} ways), the park's own stay (${kept})`, p);
}

// ---------- F7: a Colorado path sat in the Banff, Fernie and Kananaskis lists ----------
// way(r.r) brought in every member of a route relation wherever it lies. After the filter, way 653740495 is in no zone,
// and no zone loses a way with a point inside its box or one of its riding areas' own (tf:area).
{
  const p = [];
  let dropped = 0, colorado = 0;
  for (const z of ZONES) {
    const f = zone(z.id), areas = areasOf(z);
    for (const [id, w] of Object.entries(f.ways)) {
      const g = pts(w.g), keep = inZone(g, f.box, areas);
      if (!keep) dropped++;
      if (id === "653740495" && keep) colorado++;
      if (!keep && g.some((q) => inBox(q, f.box))) p.push(`${z.id}: way ${id} has a point in the zone's box and is dropped`);
      if (!keep && w.tags["tf:area"]) p.push(`${z.id}: way ${id} of a riding area is dropped`);
    }
  }
  if (colorado) p.push(`way 653740495 (Colorado) is still in ${colorado} zones`);
  if (!inZone([[49.0, -120.0]], [49, -121, 50, -120]) || inZone([[39.54, -106.04]], [49, -121, 50, -120]) || !inZone([[48.99, -120.3]], [49, -121, 50, -120], [{ c: [48.98, -120.3], r: 4000 }])) p.push("inZone: box edge, far away or riding area outside the box");
  check(`F7 ways with no point in their zone are left out (${dropped} in the files now), none with a point inside`, p);
}

// ---------- F8: trail facts that never showed because the map spells the name another way ----------
// Fernie Alpine Resort's "Yellowjacket" is "Yellow Jacket" on the map, "Silk/Manchuria" are "Silk Trail" and "Manchurina
// Trail", Revelstoke's "Fifty Six Twenty" has no Lower, Mid or Upper there. The weekly audit now lists the entries of
// data/trail-info.json that match no trail (a list to look over: the trail may not be mapped), printed here too.
{
  const p = [], info = read("data/trail-info.json"), open = infoUnmatched(info), is = (s, n) => (e) => e.s === s && e.n.includes(n);
  [["fer", "Yellowjacket"], ["fer", "Silk"], ["rev", "Fifty Six Twenty"]].forEach(([s, n]) => {
    if (!info.trails.some(is(s, n))) p.push(`${s}: no entry named ${n} any more: update this test`);
    else if (open.some(is(s, n))) p.push(`${s}: ${n} matches no trail on the map`);
  });
  const fake = { src: { x: { name: "test", c: [49.462, -115.1], r: 3500 } }, trails: [{ s: "x", n: ["Yellow Jacket"] }, { s: "x", n: ["No Trail Of This Name"] }, { s: "x", n: ["Yellow Jacket"], c: [49.47, -115.05], r: 300 }] };
  const got = infoUnmatched(fake).map((e) => e.n[0] + (e.c[0] === 49.47 ? " (far)" : "")).join(", ");
  if (got !== "No Trail Of This Name, Yellow Jacket (far)") p.push(`the list of a made-up file is "${got}" (expected the unknown name and the one too far away)`);
  check(`F8 Fernie's and Revelstoke's entries match the map's spelling; ${open.length} entries match no trail (listed below, for the weekly audit)`, p);
  const by = {}; open.forEach((e) => (by[e.source] = by[e.source] || []).push(e.n[0]));
  Object.entries(by).forEach(([src, names]) => console.log(`    ${src}: ${names.join(", ")}`));
}

// ---------- (d) a list that lost more than half its trails is a short answer, not the map ----------
check("A zone list that shrinks by more than half keeps its last good file", [
  !shrunk(400, 150) && "400 -> 150 not caught", shrunk(400, 220) && "400 -> 220 caught", shrunk(30, 2) && "a small list caught", !shrunk(40, 19) && "40 -> 19 not caught",
].filter(Boolean));

// ---------- Canada chunks: a riding area on a chunk edge, and mtb=no ----------
// An area's MTB trails were counted in the first chunk met only: with 12 trails on each side of a chunk edge the area
// read as sparse (under 20) and its hiking paths were added as bike trails. mtb=no counted as a bike tag.
{
  const p = [], a = { c: [50.999, -120.0] }, way = (lat) => ({ g: [lat, -120.0, lat, -120.001] });
  const side = (lat) => ({ mtb: { ways: Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`${lat}-${i}`, way(lat)])) } });
  const chunks = new Map([["50_-120.0", side(50.995)], ["51_-120.0", side(51.003)], ["52_-120.0", side(52.5)]]);
  chunks.get("51_-120.0").mtb.ways["50.995-0"] = way(50.995);   // a way in both chunks counts once
  const n = areaTagged(a, chunks);
  if (n !== 24) p.push(`an area on a chunk edge with 12 MTB trails on each side counts ${n} (expected 24)`);
  if (isMtb({ highway: "path", mtb: "no" })) p.push("mtb=no counts as a bike tag");
  if (!isMtb({ mtb: "yes" }) || !isMtb({ "mtb:scale": "2" }) || !isMtb({ mtb: "no", "mtb:scale": "2" }) || !isMtb({ bicycle: "customers" }) || isMtb({ highway: "path" })) p.push("isMtb: mtb=yes, mtb:scale, bicycle=customers or a plain path");
  check("Across Canada, an area's MTB trails are counted over every chunk around it, and mtb=no is not a bike tag", p);
}

// ---------- F4, F5 and (c): the alpine and official jobs, whole, in a throwaway folder with the network stubbed ----------
const tmp = mkdtempSync(join(tmpdir(), "mtb5-data-"));
const run = (script, cwd, stub, env = {}) => spawnSync(process.execPath, ["--import", stub, script], { cwd, env: { ...process.env, ...env }, encoding: "utf8", timeout: 120000 });
// A height tile (Terrarium PNG) of one height everywhere.
function flatTile(h) {
  const v = Math.round((h + 32768) * 256), row = Buffer.alloc(1 + 256 * 3);
  for (let i = 0; i < 256; i++) { row[1 + i * 3] = v >> 16; row[2 + i * 3] = (v >> 8) & 255; row[3 + i * 3] = v & 255; }
  const chunk = (kind, body) => { const b = Buffer.alloc(12 + body.length); b.writeUInt32BE(body.length, 0); b.write(kind, 4, "ascii"); body.copy(b, 8); return b; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(256, 0); ihdr.writeUInt32BE(256, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(Buffer.concat(Array(256).fill(row)))), chunk("IEND", Buffer.alloc(0))]);
}
{
  // F4: one hiccup of the height tile server emptied a zone's Alpine rideable list for up to a week (a missing height
  // read as "below the tree line", and the empty file was written and counted as fresh for 6 days).
  const p = [], dir = join(tmp, "alp"), Z = "chil";
  mkdirSync(join(dir, "scripts"), { recursive: true }); mkdirSync(join(dir, "data"));
  cpSync(join(ROOT, "scripts/build-alpine.mjs"), join(dir, "scripts/build-alpine.mjs"));
  cpSync(join(ROOT, "scripts/overpass-servers.json"), join(dir, "scripts/overpass-servers.json"));
  cpSync(join(ROOT, "index.html"), join(dir, "index.html"));
  const last = read(`data/alpine-${Z}.json`), n = Object.keys(last.ways).length;
  const els = Object.entries(last.ways).map(([id, w]) => ({ type: "way", id: +id, tags: w.tags, geometry: geo(w.g) }));
  writeFileSync(join(dir, "tile.png"), flatTile(2600));
  writeFileSync(join(dir, "stub.mjs"), `import { readFileSync } from "node:fs";
const els = JSON.parse(readFileSync(${JSON.stringify(join(dir, "els.json"))}, "utf8")), png = readFileSync(${JSON.stringify(join(dir, "tile.png"))});
const real = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => real(f, Math.min(ms, 5), ...a);   // no real waits
globalThis.fetch = async (url) => (/elevation-tiles/.test(String(url))
  ? (process.env.TILES === "down" ? new Response("Service Unavailable", { status: 503 }) : new Response(png, { status: 200 }))
  : new Response(JSON.stringify({ osm3s: { timestamp_osm_base: new Date().toISOString() }, elements: process.env.SHORT ? els.slice(0, 3) : els }), { status: 200 }));`);
  writeFileSync(join(dir, "els.json"), JSON.stringify(els));
  const old = JSON.stringify({ ...last, builtAt: "2026-01-01T00:00:00Z" });
  const reset = () => writeFileSync(join(dir, `data/alpine-${Z}.json`), old), now = () => JSON.parse(readFileSync(join(dir, `data/alpine-${Z}.json`), "utf8"));
  const alpine = (env) => { reset(); return run(join(dir, "scripts/build-alpine.mjs"), dir, join(dir, "stub.mjs"), { ZONES: Z, FORCE: "", ...env }); };
  if (n < 10) p.push(`data/alpine-${Z}.json has only ${n} paths: pick another zone for this test`);
  let r = alpine({ TILES: "down" });
  if (Object.keys(now().ways).length !== n) p.push(`with the height tiles down, the list went from ${n} paths to ${Object.keys(now().ways).length}`);
  if (!/failed \(height tile/.test(r.stdout)) p.push(`with the height tiles down, the zone did not fail: ${(r.stdout + r.stderr).trim().split("\n").slice(-2).join(" / ").slice(0, 200)}`);
  r = alpine({ SHORT: "1" });
  if (Object.keys(now().ways).length !== n) p.push(`with a short answer from the map server (3 paths), the list went from ${n} paths to ${Object.keys(now().ways).length}`);
  r = alpine({});
  const got = Object.keys(now().ways).length;
  if (now().builtAt === "2026-01-01T00:00:00Z" || got < n * 0.9) p.push(`with everything answering, the list was not rebuilt (${got} of ${n} paths): ${(r.stdout + r.stderr).trim().split("\n").slice(-2).join(" / ").slice(0, 200)}`);
  check(`F4 a zone's alpine list (${n} paths) survives the height tiles being down and a short answer, and is rebuilt when all answer`, p);
}
{
  // F5: the Columbia Shuswap job writes two sources (csrd, csrd2); when it failed only csrd's lines were kept.
  // (c): an answer with no error and no trails counted as a good download and dropped the source's lines.
  const p = [], dir = join(tmp, "off"), out = join(dir, "data/official");
  mkdirSync(out, { recursive: true });
  const line = (src, name) => [1, src, name, "", [5100000, -11800000, 100, 100]];
  writeFileSync(join(out, "index.json"), JSON.stringify({ v: 2, squares: { "51_-118": 1 } }));
  writeFileSync(join(out, "51_-118.json"), JSON.stringify({ v: 2, lines: [line("csrd", "A"), line("csrd2", "B"), line("csrd2", "C"), line("wh", "D"), line("ott", "old"),
    ...["on", "qc", "bc", "ab", "pc"].map((src) => line(src, "E"))] }));
  // The Columbia Shuswap's server is down, Ottawa answers one trail, every other source answers with no trails.
  writeFileSync(join(dir, "stub.mjs"), `const real = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => real(f, Math.min(ms, 5), ...a);
const json = (o) => new Response(JSON.stringify(o), { status: 200 });
globalThis.fetch = async (url) => { url = String(url);
  if (/services5\\.arcgis\\.com/.test(url)) return new Response("Service Unavailable", { status: 503 });
  if (/trailfinderapp\\.ca/.test(url)) return new Response("not found", { status: 404 });
  if (/maps\\.ottawa\\.ca/.test(url)) return json({ features: [{ attributes: { TRAILNAME_EN: "new" }, geometry: { paths: [[[-118.2, 51.2], [-118.201, 51.201]]] } }] });
  if (/donneesquebec/.test(url)) return json({ crs: { properties: { name: "EPSG:32198" } }, features: [] });
  return json({ features: [] }); };`);
  const r = run(join(ROOT, "scripts/build-official.mjs"), dir, join(dir, "stub.mjs"));
  const lines = existsSync(out) ? readdirSync(out).filter((f) => f !== "index.json").flatMap((f) => JSON.parse(readFileSync(join(out, f), "utf8")).lines) : [];
  const n = (src) => lines.filter((l) => l[1] === src).length, names = (src) => lines.filter((l) => l[1] === src).map((l) => l[2]).join(",");
  if (r.status !== 0) p.push(`the run stopped: ${(r.stdout + r.stderr).trim().split("\n").slice(-2).join(" / ").slice(0, 240)}`);
  if (n("csrd") !== 1) p.push(`csrd: ${n("csrd")} lines kept (expected its 1)`);
  if (n("csrd2") !== 2) p.push(`csrd2: ${n("csrd2")} lines kept (expected its 2: the job that failed writes both sources)`);
  if (n("wh") !== 1) p.push(`wh: ${n("wh")} lines after an answer with no trails (expected its last 1)`);
  if (names("ott") !== "new") p.push(`ott: "${names("ott")}" (expected only the new line of a source that answered)`);
  check("F5 a failed job keeps the last lines of every source it writes; an answer with no trails keeps them too", p);
}
if (!process.env.KEEP_TMP) rmSync(tmp, { recursive: true, force: true }); else console.log(tmp);

// ---------- F6: the nightly Canada job could take a file off the live site ----------
// A side step that fails leaves its file out and the branch is replaced whole; a run for some provinces replaced it
// with those provinces only; runs were cancelled at 180 minutes. The step that keeps last night's files runs here on a
// throwaway repository.
{
  const p = [], yml = readFileSync(join(ROOT, ".github/workflows/canada-data.yml"), "utf8");
  const step = (name) => { const i = yml.indexOf(`      - name: ${name}`); return i < 0 ? "" : yml.slice(i).split(/\n      (?:- |# )/)[0]; };   // up to the next step or its comment
  const limit = +(yml.match(/timeout-minutes: (\d+)/) || [])[1];
  if (!(limit >= 220)) p.push(`time limit ${limit} minutes (good runs took up to 2 h 44)`);
  if (!/\n        if: \$\{\{ !github\.event\.inputs\.provinces \}\}/.test(step("Replace the canada-data branch"))) p.push("a run for some provinces still replaces the canada-data branch");
  const keep = step("Keep last night's copy of anything not built tonight"), body = keep.split("        run: |\n")[1];
  if (!body) p.push("no step keeps last night's copy of what was not built");
  else if (yml.indexOf(keep) > yml.indexOf("      - name: Replace the canada-data branch")) p.push("last night's copy is kept after the branch is replaced");
  else {
    const dir = mkdtempSync(join(tmpdir(), "mtb5-ca-")), sh = (cmd) => spawnSync("bash", ["-e", "-c", cmd], { cwd: dir, encoding: "utf8" });
    sh(`git init -q -b main . && mkdir -p ca/a ca/c && echo n > ca/names.json && echo a > ca/a/1.json && echo old > ca/c/old.json && echo b > ca/bike-parks.json
      git add -A && git -c user.name=test -c user.email=test@example.invalid commit -q -m last && git update-ref refs/ca/last HEAD && rm -rf ca
      mkdir -p out/ca/c && echo new > out/ca/c/new.json && echo b2 > out/ca/bike-parks.json`);
    const r = sh(body.replace(/^ {10}/gm, ""));
    const has = (f) => existsSync(join(dir, "out/ca", f)), text = (f) => readFileSync(join(dir, "out/ca", f), "utf8").trim();
    if (r.status !== 0) p.push(`the step failed: ${r.stderr.trim().slice(0, 200)}`);
    if (!has("names.json") || !has("a/1.json")) p.push("a file or folder not built tonight is not kept from last night");
    if (has("c/old.json")) p.push("a folder built tonight got last night's files mixed in");
    if (has("bike-parks.json") && text("bike-parks.json") !== "b2") p.push("a file built tonight was replaced by last night's");
    rmSync(dir, { recursive: true, force: true });
  }
  check("F6 the Canada job keeps last night's copy of what was not built, publishes nothing from a run for some provinces, and has 240 minutes", p);
}

// The helper's own test (scripts/ci/keep-failed.test.mjs), so one command runs every test of the data jobs.
{
  const r = spawnSync(process.execPath, [join(ROOT, "scripts/ci/keep-failed.test.mjs")], { encoding: "utf8" });
  process.stdout.write(r.stdout); process.stderr.write(r.stderr);
  if (r.status !== 0) bad++;
}
if (bad) { console.error(`${bad} check${bad === 1 ? "" : "s"} failed`); process.exit(1); }
