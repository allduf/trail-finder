// Every riding area lies inside the box of its zone (MTB bug hunt pass 5, 2026-12-18, F3).
// The map loads a zone's trail file (data/mtb-<zone>.json) only when the view touches the zone's box (ZONES in
// index.html, loadAllTrails). Sugarloaf Mountain (Merritt) sat 0.6 km east of Merritt's box: zoomed in on it, the view
// no longer touched the box, the file was not asked for and 13 of its 16 trails vanished from the map.
// Two checks:
//  1. data/riding-areas.json (in git): each area's centre is inside its zone's box, at least EDGE_KM from its edge.
//  2. data/mtb-<zone>.json (built nightly, checked when the files are there): each trail lies at least partly inside
//     its zone's box, or inside the box of another zone whose file holds it too. A trail no zone box would load is
//     listed when it is in a riding area (tf:area) or within NEAR_KM of the box (88 trails sat in a 0.01 degree gap
//     between Vancouver's and the Fraser Valley's boxes).
// A real exception (a long rail trail leaving the region) goes in OUTSIDE_OK below with its reason.
// Run: node scripts/zone-box-check.mjs [site folder]   (exits 1 on a problem)
import { readFileSync, existsSync } from "node:fs";

const root = (process.argv[2] || new URL("..", import.meta.url).pathname).replace(/\/?$/, "/");
const html = readFileSync(root + "index.html", "utf8");
// The same reading of the boxes as scripts/build-mtb.mjs and scripts/build-data.mjs.
const ZONES = [...html.matchAll(/\{ id: "(\w+)", name: "([^"]+)", box: \[([^\]]+)\] \}/g)].map((m) => ({ id: m[1], name: m[2], box: m[3].split(",").map(Number) }));
if (ZONES.length < 20) { console.error(`zone-box-check: only ${ZONES.length} zone boxes read from index.html (the ZONES list changed shape?)`); process.exit(1); }
const zoneOf = new Map(ZONES.map((z) => [z.id, z]));
const EDGE_KM = 1;   // a centre this close to the edge leaves part of the area outside
// Way ids allowed to lie wholly outside their zone's box: "zone:way id": why.
const OUTSIDE_OK = {
  "yyc:1175802270": "a 30 m end of a Glenbow Ranch path, 25 m west of Calgary's box where Bragg Creek's box begins: any view of it touches Calgary's box",
};
const NEAR_KM = 3;   // a trail this close outside the box is a box that is too small; farther off it is a stray piece of a long route

const kmLat = 111.32, kmLon = (lat) => 111.32 * Math.cos((lat * Math.PI) / 180);
// How far inside the box a point is, in km (negative: outside).
const inside = ([lat, lon], [s, w, n, e]) => Math.min((lat - s) * kmLat, (n - lat) * kmLat, (lon - w) * kmLon(lat), (e - lon) * kmLon(lat));
const bad = [];

const areas = JSON.parse(readFileSync(root + "data/riding-areas.json", "utf8")).areas || [];
let checked = 0;
for (const a of areas) {
  const z = zoneOf.get(a.zone);
  if (!z || !Array.isArray(a.c)) continue;   // an area outside the home zones (the Canada map chunks) has no box
  checked++;
  const d = inside(a.c, z.box);
  if (d < EDGE_KM) bad.push(`Riding area "${a.name}" (${a.c.join(", ")}) is ${d < 0 ? `${(-d).toFixed(1)} km outside` : `only ${d.toFixed(1)} km inside`} the box of zone ${z.id} (${z.box.join(", ")})`);
}

// Each zone file's ways once, then: a way wholly outside its own zone's box is fine when the file of a zone whose box
// it touches holds it too (a long route crossing regions is in both). One that no loaded zone would draw is a problem.
const touches = (g, [s, w, n, e]) => { for (let i = 0; i < g.length; i += 2) if (g[i] >= s && g[i] <= n && g[i + 1] >= w && g[i + 1] <= e) return true; return false; };
const filesOf = new Map();
for (const z of ZONES) {
  const f = `${root}data/mtb-${z.id}.json`;
  if (!existsSync(f)) continue;
  try { const j = JSON.parse(readFileSync(f, "utf8")); if (j && j.v === 1 && j.ways) filesOf.set(z.id, j.ways); } catch {}
}
let ways = 0, elsewhere = 0, strays = 0;
for (const z of ZONES) {
  const mine = filesOf.get(z.id);
  if (!mine) continue;
  const out = new Map();   // riding area or way -> way ids no zone box would load
  for (const [id, way] of Object.entries(mine)) {
    const g = way.g || [];
    if (g.length < 4) continue;
    ways++;
    if (touches(g, z.box) || OUTSIDE_OK[`${z.id}:${id}`]) continue;
    if (ZONES.some((o) => o !== z && filesOf.has(o.id) && filesOf.get(o.id)[id] && touches(g, o.box))) { elsewhere++; continue; }
    const t = way.tags || {};
    let away = Infinity;
    for (let i = 0; i < g.length; i += 2) away = Math.min(away, -inside([g[i], g[i + 1]], z.box));
    if (!t["tf:area"] && away > NEAR_KM) { strays++; continue; }
    const key = t["tf:area"] ? `riding area "${t["tf:area"]}"` : "no riding area";
    if (!out.has(key)) out.set(key, []);
    out.get(key).push(id);
  }
  for (const [key, ids] of out) bad.push(`Zone ${z.id}: ${ids.length} trail${ids.length === 1 ? "" : "s"} (${key}) wholly outside the zone's box (${z.box.join(", ")}) and in no other zone's file: way ${ids.slice(0, 6).join(", ")}${ids.length > 6 ? "..." : ""}`);
}
const files = filesOf.size;

if (bad.length) {
  console.error(`zone-box-check: ${bad.length} problem${bad.length === 1 ? "" : "s"}. A trail outside its zone's box vanishes from the map when zoomed in on it:\n  ` + bad.join("\n  "));
  console.error("Widen the zone's box in index.html (ZONES), or list a real exception in OUTSIDE_OK with its reason.");
  process.exit(1);
}
console.log(`zone-box-check: ${checked} riding areas inside their zone's box${files ? `, ${ways} trails of ${files} zone files are drawn by a zone box (${elsewhere} of them by a neighbour's; ${strays} far pieces of long routes not counted)` : " (no data/mtb-*.json here: trails not checked)"}.`);
