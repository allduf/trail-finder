// Tests for the MTB data jobs (MTB bug hunt pass 5, 2026-12-18). Run: node scripts/mtb5/data.test.mjs
// Nothing is fetched, and no check depends on what the data jobs hold today: each one carries its own trails (made up,
// or copied here from the map as it was on 2026-12-18), so it gives the same answer before and after the jobs rebuild
// their files, with new rules or a changed map (code review 2026-12-18: the lift park check walked the ways the last
// build had marked, and would have failed the phone check on main once the files were rebuilt with the new rules).
// A line starting "note:" says what the same rule gives on today's built files (data/, or DATA_DIR=<folder> for another
// copy of them), for whoever reads the log. A note never fails the run, and the files may be missing.
import fs, { readFileSync, writeFileSync, mkdirSync, mkdtempSync, cpSync, rmSync, existsSync, readdirSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
// The built files (what the jobs write to the site-data branch) can be read from another folder: DATA_DIR for the notes,
// a check's own throwaway folder for a rule that reads them itself (the audit). Files kept in the repository
// (data/trail-info.json, lift-parks.json, riding-areas.json) are always the checkout's.
const BUILT = /^((mtb|names|alpine)-\w+\.json|directions\.json|official\/.*)$/;
let builtDir = process.env.DATA_DIR ? resolve(process.env.DATA_DIR) : null;
const realRead = fs.readFileSync;
fs.readFileSync = (p, ...rest) => {
  if (builtDir) {
    const rel = relative(join(ROOT, "data"), p instanceof URL ? fileURLToPath(p) : String(p)).split(sep).join("/");
    if (!rel.startsWith("..") && BUILT.test(rel)) p = join(builtDir, rel);
  }
  return realRead(p, ...rest);
};
syncBuiltinESMExports();   // the jobs' own readFileSync (import { readFileSync } from "node:fs") is this one from here on
const withBuilt = (dir, run) => { const was = builtDir; builtDir = dir; try { return run(); } finally { builtDir = was; } };
const { liftParks, liftPark, pedalWay, offData, inZone, areasOf, shrunk, ZONES } = await import("../build-mtb.mjs");
const { infoUnmatched } = await import("../audit.mjs");
const { isMtb, areaTagged } = await import("../build-canada.mjs");

const read = (f) => JSON.parse(readFileSync(join(ROOT, f), "utf8"));
const today = (f) => { try { return read(f); } catch { return null; } };   // a built file as it is now, or null
const where = process.env.DATA_DIR ? "DATA_DIR" : "data/";
const note = (text) => console.log(`    note: ${text}`);
const geo = (g) => Array.from({ length: g.length / 2 }, (_, i) => ({ lat: g[2 * i], lon: g[2 * i + 1] }));
const pts = (g) => geo(g).map((p) => [p.lat, p.lon]);
const zoneBox = (id) => ZONES.find((z) => z.id === id).box;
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
  // The middle of each way, as mapped on 2026-12-18: WinSport's own trails, then the pedal trails of Paskapoo Slopes and
  // around Canada Olympic Park next to the hill (the nearest, Tonic, is about 790 m from the park's centre).
  const WINSPORT = [["Pandamonium", 51.07965, -114.22132], ["BBQ Jello", 51.07921, -114.22018], ["Tender Vittles", 51.07932, -114.22065], ["Tender Vittles", 51.07811, -114.22036],
    ["Squirrely Dan", 51.07822, -114.2201], ["Lazer Fade", 51.07924, -114.22258], ["Toad's Salami", 51.07695, -114.22023], ["Muscle Hamster", 51.07882, -114.21991],
    ["Needatowie", 51.07836, -114.22167], ["Haircut Rabbit", 51.08045, -114.22031], ["Dragon Slayer", 51.07878, -114.22153], ["Double Jeopardy", 51.07899, -114.22159], ["Safari", 51.07921, -114.22244]];
  const PEDAL = [["Tonic", 51.07692, -114.21033], ["Down Right", 51.07866, -114.20943], ["Lemon Orchard", 51.07819, -114.20927], ["Gin Ger Lee", 51.07702, -114.20911],
    ["Zues", 51.07995, -114.20793], ["Beaver Fever", 51.0777, -114.20785], ["SFD", 51.07747, -114.20692], ["The Bodhi Tree", 51.07498, -114.2069], ["Hawkeye", 51.07754, -114.20476],
    ["Beaver Fever", 51.07606, -114.20449], ["Mr. T", 51.07817, -114.20281], ["Turtle Soup", 51.07965, -114.20255], ["Ridge Run", 51.07605, -114.20242], ["Jungle Run", 51.07353, -114.20181],
    ["Homestead", 51.07631, -114.19932], ["Gully", 51.0795, -114.19921], ["Low Road", 51.078, -114.19814], ["High Road", 51.07756, -114.19624], ["Bush Party", 51.09357, -114.22141]];
  const p = [], parks = liftParks([], zoneBox("yyc"));
  const isLift = ([name, lat, lon], i) => !!liftPark(parks, { id: i + 1, geometry: [{ lat, lon }] }, { highway: "path", name }, null, {});
  if (!parks.some((k) => k.name === "WinSport Bike Park")) p.push("WinSport Bike Park is not a lift park of the Calgary zone");
  WINSPORT.forEach((x, i) => { if (!isLift(x, i)) p.push(`${x[0]} (WinSport) is not a bike park trail`); });
  PEDAL.forEach((x, i) => { if (isLift(x, i)) p.push(`${x[0]} (a pedal trail) is marked as a bike park trail`); });
  if (liftParks([], zoneBox("wh")).some((k) => k.name === "WinSport Bike Park")) p.push("WinSport is a lift park of the Whistler zone too");
  check(`F1 WinSport's ${new Set(WINSPORT.map((x) => x[0])).size} trails are bike park trails, the pedal trails next to them are not`, p);
  const yyc = today("data/mtb-yyc.json");
  if (!yyc) note(`no mtb-yyc.json in ${where}`);
  else {
    const names = new Set(WINSPORT.map((x) => x[0])), marked = Object.entries(yyc.ways).map(([id, way]) => asBuilt(id, way)).filter(({ w, tags }) => liftPark(parks, w, tags, null, {}));
    const others = [...new Set(marked.map(({ tags }) => tags.name).filter((n) => n && !names.has(n)))];
    note(`on today's Calgary file (${where}) the rule marks ${marked.length} ways${others.length ? `, with other names than the ${names.size} above: ${others.join(", ")}` : ", all unnamed or named as above"}`);
  }
}

// ---------- F2: pedal and climb trails inside a resort area read "Bike park trail · lift access" ----------
// The ways are named here with their tags on the map (2026-12-18) and what else the build knows about them: their line of
// the directions file (dir) or the source of the government trail they run along (off). Each goes through the rule as
// if it sat inside the resort's outline, whatever the built files say about it today.
{
  const WB = "Whistler Blackcomb", SP = "Sun Peaks Resort", RMR = "Revelstoke Mountain Resort";
  const BIKE_PARK = { bicycle: "customers", foot: "private", highway: "path", network: "Whistler Mountain Bike Park", oneway: "yes", surface: "dirt" };
  const PEDAL = [
    [WB, 1304531121, { highway: "path", "mtb:scale:imba": "2", name: "Blackcomb Bench Climb" }],
    [WB, 1304550291, { highway: "path", "mtb:scale:imba": "3", name: "Out of the Dust", surface: "dirt" }, { dir: ["climb", 1, "wh", "Ascent"] }],
    [WB, 1107424878, { highway: "path", name: "Micro Climate Access", surface: "dirt" }, { dir: ["climb", 1, "wh", "Ascent"] }],
    [WB, 1107427583, { highway: "path", "mtb:scale:imba": "2", name: "Blackcomb XCO", surface: "dirt" }],
    [WB, 1430127329, { highway: "path", "mtb:scale:imba": "2", name: "Roam in the Loam", surface: "compacted" }, { off: "wh" }],
    [WB, 1459179682, { alt_name: "Golden Boner", highway: "path", "mtb:scale:imba": "3", name: "Upper Golden Boner", surface: "ground" }],
    [WB, 366900833, { alt_name: "Golden Boner", highway: "path", "mtb:scale:imba": "3", name: "Lower Golden Boner", surface: "compacted" }],
    [WB, 366900839, { highway: "path", name: "Magic Chair Part 2" }],
    [WB, 1107427585, { highway: "path", name: "Magic Chair 3", surface: "dirt" }],
    [WB, 366898811, { bicycle: "designated", highway: "path", "mtb:scale:imba": "4", name: "Ride Don't Slide", network: "Whistler South CRA", oneway: "yes", surface: "dirt" }],
    [WB, 1189011571, { bicycle: "designated", foot: "yes", highway: "path", "mtb:scale:imba": "3", name: "Million Dollar", network: "Whistler South CRA", oneway: "yes", surface: "dirt" }],
    [WB, 1189011728, { highway: "path", "mtb:scale:imba": "3", name: "Four Eyes", network: "Whistler South CRA", oneway: "yes", surface: "dirt" }],
    [WB, 367310019, { highway: "path", "mtb:scale:imba": "3", name: "Quick Exit", surface: "ground" }, { off: "wh" }],
    [SP, 1306033021, { bicycle: "designated", foot: "yes", highway: "path", "mtb:scale:imba": "1", name: "Packhorse Climb", network: "Valley Pedal Access Trails" }],
    [RMR, 645150829, { highway: "path", name: "Bottoms Up Climb" }],
  ];
  // Real bike park trails stay bike park trails (Ride Don't Slide's lower part is in the park's network), also the two
  // the municipality's list has as well (Top of the World, Big Timber), and a downhill of the directions file.
  const PARK = [
    [WB, 366898806, { ...BIKE_PARK, network: undefined, "mtb:scale:imba": "3", name: "Top of the World", operator: "Whistler Blackcomb" }, { off: "wh", dir: ["down", 1, "osm", "down 152 m"] }],
    [WB, 366898813, { highway: "path", "mtb:scale:imba": "2", name: "Big Timber", network: "Whistler Mountain Bike Park", surface: "ground" }, { off: "wh", dir: ["down", -1, "wh", "Descent"] }],
    [WB, 930351620, { ...BIKE_PARK, "mtb:scale:imba": "3", name: "Freight Train" }],
    [WB, 983948961, { ...BIKE_PARK, "mtb:scale:imba": "4", name: "Schleyer" }],
    [WB, 985141183, { ...BIKE_PARK, "mtb:scale:imba": "2", name: "Ninja Cougar" }],
    [WB, 945294355, { ...BIKE_PARK, "mtb:scale:imba": "2", name: "Earth Circus" }],
    [WB, 1415320783, { ...BIKE_PARK, "mtb:scale:imba": "4", name: "Lower Ride Don't Slide" }],
    [WB, 983941562, { ...BIKE_PARK, "mtb:scale:imba": "2", name: "B-Line Connector" }],
    ["Kicking Horse Resort", 176740792, { bicycle: "yes", foot: "yes", highway: "path", "mtb:scale": "2", name: "Buffalo Jump", surface: "dirt", width: "0.5" }],
    [RMR, 645150822, { highway: "path", name: "All Star" }],
    ["Fernie Alpine Resort", 648385855, { highway: "path", name: "Double Creek" }],
  ];
  const everywhere = (name) => ({ name, box: [-90, -180, 90, 180], polys: [[[[-89, -179], [-89, 179], [89, 179], [89, -179]]]] });   // a resort area, everywhere
  const clean = (tags) => Object.fromEntries(Object.entries(tags).filter(([, v]) => v !== undefined));
  // Why the way is a pedal trail of that resort ("": it is a bike park trail), with what the build knows about it.
  const why = ([resort, id, tags, more = {}]) => pedalWay(everywhere(resort), id, clean(tags), more.off ? { src: more.off, name: tags.name } : null, more.dir ? { [id]: more.dir } : {});
  const p = [];
  PEDAL.forEach((x) => {
    if (!why(x)) p.push(`${x[2].name} (${x[0]}) is still a bike park trail`);
    // With no government list at hand the whole rule (liftPark) gives the same answer.
    else if (!(x[3] || {}).off && liftPark([everywhere(x[0])], { id: x[1], geometry: [{ lat: 0, lon: 0 }] }, clean(x[2]), null, (x[3] || {}).dir ? { [x[1]]: x[3].dir } : {})) p.push(`${x[2].name} (${x[0]}) is a pedal trail by pedalWay and a bike park trail by liftPark`);
  });
  PARK.forEach((x) => {
    const reason = why(x);
    if (reason) p.push(`${x[2].name} (a bike park trail of ${x[0]}) is no longer one: ${reason}`);
    else if (!liftPark([everywhere(x[0])], { id: x[1], geometry: [{ lat: 0, lon: 0 }] }, clean(x[2]), null, {})) p.push(`${x[2].name} (a bike park trail of ${x[0]}) is not one by liftPark`);
  });
  check(`F2 climbs and pedal trails inside a resort area are not bike park trails (${PEDAL.length} ways), the park's own stay (${PARK.length})`, p);
  // Today's files: every way by one of these names, whatever its mark, as if inside the resort.
  const dirs = (today("data/directions.json") || {}).ways || {}, zoneOf = { [WB]: "wh", [SP]: "kam", [RMR]: "rev", "Kicking Horse Resort": "gol", "Fernie Alpine Resort": "fer" };
  const differ = [], gone = [];
  let n = 0;
  for (const [list, pedal] of [[PEDAL, true], [PARK, false]]) for (const [resort, , tags] of list) {
    const z = today(`data/mtb-${zoneOf[resort]}.json`), ways = z ? Object.entries(z.ways).filter(([, w]) => w.tags.name === tags.name) : [];
    if (!ways.length) { gone.push(tags.name); continue; }
    const off = offData(z.box);
    ways.forEach(([id, way]) => { const { w, tags: t } = asBuilt(id, way); n++; if (!liftPark([everywhere(resort)], w, t, off, dirs) !== pedal) differ.push(`${tags.name} (way ${id})`); });
  }
  note(`on today's files (${where}): ${n} ways by these names, ${differ.length ? `${differ.length} with another answer than above: ${differ.join(", ")}` : "all with the same answer"}`
    + (gone.length ? `; not in the zone's file: ${[...new Set(gone)].join(", ")}` : ""));
}

// ---------- F7: a Colorado path sat in the Banff, Fernie and Kananaskis lists ----------
// way(r.r) brought in every member of a route relation wherever it lies: way 653740495 (Summit County Recreational
// Pathway, Colorado, its points below) is in no zone now, and a way with a point in the zone's box, or within one of
// its riding areas, stays.
{
  const p = [], COLORADO = pts([39.54104, -106.04204, 39.5408, -106.04206, 39.53985, -106.04233, 39.53961, -106.04254, 39.53953, -106.04258]);
  const kept = ZONES.filter((z) => inZone(COLORADO, z.box, areasOf(z))).map((z) => z.id);
  if (kept.length) p.push(`way 653740495 (Colorado) is kept in ${kept.join(", ")}`);
  if (!inZone([[49.0, -120.0]], [49, -121, 50, -120]) || inZone([[39.54, -106.04]], [49, -121, 50, -120]) || !inZone([[48.99, -120.3]], [49, -121, 50, -120], [{ c: [48.98, -120.3], r: 4000 }])) p.push("inZone: box edge, far away or riding area outside the box");
  // A way from far away that ends inside the box stays (one point is enough).
  if (!inZone([...COLORADO, [49.5, -120.5]], [49, -121, 50, -120])) p.push("a way with one point inside the box is left out");
  ZONES.forEach((z) => areasOf(z).forEach((a) => { if (!inZone([a.c], z.box, areasOf(z))) p.push(`${z.id}: a way at the centre of ${a.name} is left out`); }));
  check("F7 a way with no point in a zone's box or riding areas is left out (the Colorado path, in every zone), one with a point inside stays", p);
  let files = 0, dropped = 0, colorado = 0;
  for (const z of ZONES) {
    const f = today(`data/mtb-${z.id}.json`);
    if (!f || !f.ways) continue;
    files++;
    for (const [id, w] of Object.entries(f.ways)) { const keep = inZone(pts(w.g), z.box, areasOf(z)); if (!keep) dropped++; else if (id === "653740495") colorado++; }
  }
  note(files ? `on today's ${files} zone files (${where}) the rule leaves out ${dropped} ways, and keeps way 653740495 in ${colorado} zones` : `no zone files in ${where}`);
}

// ---------- F8: trail facts that never showed because the map spells the name another way ----------
// Fernie Alpine Resort's "Yellowjacket" is "Yellow Jacket" on the map, "Silk/Manchuria" are "Silk Trail" and "Manchurina
// Trail", Revelstoke's "Fifty Six Twenty" has no Lower, Mid or Upper there. The weekly audit now lists the entries of
// data/trail-info.json that match no trail (a list to look over: the trail may not be mapped).
// The audit reads the zones' built files itself: here it reads this check's own (the map's names and places on
// 2026-12-18: an all-trails list and a name list for Fernie and Revelstoke), so the answer is about
// data/trail-info.json and the rule, not about what was built last night.
const tmp = mkdtempSync(join(tmpdir(), "mtb5-data-"));
{
  const p = [], info = read("data/trail-info.json"), is = (s, n) => (e) => e.s === s && e.n.includes(n), dir = join(tmp, "map");
  const way = ([name, lat, lon]) => ({ tags: { highway: "path", name }, g: [lat - 0.0002, lon, lat, lon, lat + 0.0002, lon] });
  const item = ([name, lat, lon], i) => ({ t: "w", id: i + 1, c: [lat, lon], tags: { highway: "path", name } });
  const MAP = {
    "mtb-fer.json": { v: 1, ways: Object.fromEntries([["Yellow Jacket", 49.4675, -115.09711]].map((x, i) => [i + 1, way(x)])) },
    "names-fer.json": { v: 1, items: [["Manchurina Trail", 49.4421, -115.07706], ["Silk Trail", 49.44295, -115.07799], ["Silk Trail", 49.44862, -115.08494]].map(item) },
    "mtb-rev.json": { v: 1, ways: Object.fromEntries([["Fifty Six Twenty", 50.95585, -118.10424], ["Fifty Six Twenty", 50.95373, -118.14008]].map((x, i) => [i + 1, way(x)])) },
    "names-rev.json": { v: 1, items: [["Fifty Six Twenty", 50.95299, -118.1565]].map(item) },
  };
  mkdirSync(dir);
  Object.entries(MAP).forEach(([f, body]) => writeFileSync(join(dir, f), JSON.stringify(body)));
  const open = withBuilt(dir, () => infoUnmatched(info, ZONES.filter((z) => ["fer", "rev"].includes(z.id))));
  [["fer", "Yellowjacket"], ["fer", "Silk"], ["rev", "Fifty Six Twenty"]].forEach(([s, n]) => {
    if (!info.trails.some(is(s, n))) p.push(`${s}: no entry named ${n} any more: update this test`);
    else if (open.some(is(s, n))) p.push(`${s}: ${n} matches no trail on the map`);
  });
  const fake = { src: { x: { name: "test", c: [49.462, -115.1], r: 3500 } }, trails: [{ s: "x", n: ["Yellow Jacket"] }, { s: "x", n: ["No Trail Of This Name"] }, { s: "x", n: ["Yellow Jacket"], c: [49.47, -115.05], r: 300 }] };
  const got = withBuilt(dir, () => infoUnmatched(fake)).map((e) => e.n[0] + (e.c[0] === 49.47 ? " (far)" : "")).join(", ");
  if (got !== "No Trail Of This Name, Yellow Jacket (far)") p.push(`the list of a made-up file is "${got}" (expected the unknown name and the one too far away)`);
  check("F8 Fernie's and Revelstoke's entries match the map's spelling, and the audit lists an unknown name and one too far away", p);
  // For the weekly audit, printed here too: the entries that match no trail of today's files.
  let now = null;
  try { now = ZONES.some((z) => today(`data/mtb-${z.id}.json`)) ? infoUnmatched(info) : null; } catch {}
  if (!now) note(`no zone files in ${where}: the entries that match no trail are not listed`);
  else {
    note(`on today's files (${where}) ${now.length} entries of data/trail-info.json match no trail:`);
    const by = {}; now.forEach((e) => (by[e.source] = by[e.source] || []).push(e.n[0]));
    Object.entries(by).forEach(([src, names]) => console.log(`      ${src}: ${names.join(", ")}`));
  }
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
  // The map's answer: 14 made-up paths of about 1 km in the zone, all at 2,600 m (the height tile below). The zone's
  // last good list is what the job itself makes of them (so it has today's rules and box, whatever the real file holds).
  const [s0, w0] = zoneBox(Z);
  const els = Array.from({ length: 14 }, (_, i) => ({ type: "way", id: 9100001 + i, tags: { highway: "path", name: `Alpine Test ${i + 1}` },
    geometry: Array.from({ length: 12 }, (_, k) => ({ lat: s0 + 0.2 + i * 0.01 + k * 0.0008, lon: w0 + 0.3 + k * 0.0004 })) }));
  writeFileSync(join(dir, "tile.png"), flatTile(2600));
  writeFileSync(join(dir, "stub.mjs"), `import { readFileSync } from "node:fs";
const els = JSON.parse(readFileSync(${JSON.stringify(join(dir, "els.json"))}, "utf8")), png = readFileSync(${JSON.stringify(join(dir, "tile.png"))});
const real = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => real(f, Math.min(ms, 5), ...a);   // no real waits
globalThis.fetch = async (url) => (/elevation-tiles/.test(String(url))
  ? (process.env.TILES === "down" ? new Response("Service Unavailable", { status: 503 }) : new Response(png, { status: 200 }))
  : new Response(JSON.stringify({ osm3s: { timestamp_osm_base: new Date().toISOString() }, elements: process.env.SHORT ? els.slice(0, 3) : els }), { status: 200 }));`);
  writeFileSync(join(dir, "els.json"), JSON.stringify(els));
  const now = () => { try { return JSON.parse(readFileSync(join(dir, `data/alpine-${Z}.json`), "utf8")); } catch { return { ways: {} }; } };
  const job = (env) => run(join(dir, "scripts/build-alpine.mjs"), dir, join(dir, "stub.mjs"), { ZONES: Z, FORCE: "", ...env });
  let r = job({});
  const last = now(), n = Object.keys(last.ways).length, old = JSON.stringify({ ...last, builtAt: "2026-01-01T00:00:00Z" });
  if (n !== els.length) p.push(`the first list has ${n} of the ${els.length} made-up paths: ${(r.stdout + r.stderr).trim().split("\n").slice(-2).join(" / ").slice(0, 200)}`);
  const alpine = (env) => { writeFileSync(join(dir, `data/alpine-${Z}.json`), old); return job(env); };
  r = alpine({ TILES: "down" });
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
