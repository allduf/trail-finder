// Winter data jobs, for the site's "Winter" mode: .github/workflows/winter-data.yml every night (ONLY=ski,canada) and
// .github/workflows/avalanche-data.yml every 2 hours (ONLY=avy,groom).
//
// Writes two files:
//  - data/ski.json: backcountry ski routes and huts in the whole region, from every open source found:
//      - osm: OpenStreetMap ski routes (piste:type=skitour, nordic, hike = snowshoe, downhill runs, sled/snowmobile),
//        ski route relations (route=ski / route=piste), ways tagged ski=yes (approach trails), and alpine / wilderness
//        huts. Parking lots and trailheads near the start of a tour go in "parking" (resort and village lots left out).
//      - bc: BC government Recreation Sites and Trails (DataBC layer WHSE_FOREST_TENURE.FTEN_RECREATION_LINES_SVW,
//        Open Government Licence - British Columbia) whose name or description says ski, snowshoe or nordic.
//      - c2c: camptocamp.org ski touring and snowshoe routes (CC BY-SA), from its public API (no key). Mostly the
//        Alps, so only a few here; routes with only a start point (no drawn line) go in "starts" as pins.
//      Off-piste downhill (piste:grooming=backcountry / no) inside a ski resort's boundary (landuse=winter_sports) is
//      in-bounds resort terrain, not a ski tour: type "offpiste". A route drawn as a closed ring is an area (a bowl,
//      glade or zone outline), not a line to follow: "area": 1.
//      Unnamed routes get "near": the named OpenStreetMap peak closest to them (within 3 km).
//  - data/avalanche.json: Avalanche Canada's current avalanche forecasts for the forecast areas that touch the
//    region (Sea to Sky, South Coast, South Coast Inland...), with the area outlines, danger ratings by elevation
//    band for each day and the avalanche problems (aspects, elevations, likelihood, size). From the public
//    Avalanche Canada API (no key). Out of season there are no forecasts and the file says so.
//  - data/avalanche-reports.json: the last 14 days of Avalanche Canada Mountain Information Network reports in the
//    region (riders' own avalanche, snowpack and conditions reports, public on avalanche.ca), for "Avalanches
//    reported nearby" in a ski route's details. Made with the forecasts (ONLY=avy).
//  - data/grooming.json: the latest grooming report of each snowmobile club in data/snowmobile-clubs.json (a hand-kept
//    list) whose report is on a public web page ("auto": true), as plain text with when it last changed. Clubs that
//    post only on Facebook or Instagram are not read (their terms forbid it): the site links to them instead.
// A source that fails keeps its last good data.
//
// Run: node scripts/build-winter.mjs   (Node 18 or newer, no packages; ONLY=ski, avy or groom runs one part; ONLY=avy,groom two)

import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from "node:fs";
import { writeHome } from "./ski-home.mjs";
import { buildJapanAvalanche } from "./japan-avalanche.mjs";
import { buildNisekoAvalanche } from "./niseko-avalanche.mjs";
import { avyMerge } from "./avy-saved-check.mjs";
import { buildCrevasses } from "./crevasse-reports.mjs";
import { createRequire } from "node:module";
// Places taken off the app by hand (hidden-places.js: Tom's Hut) are left out of the data too.
const hiddenPlace = createRequire(import.meta.url)("../hidden-places.js");

const root = new URL("../", import.meta.url);
const html = readFileSync(new URL("index.html", root), "utf8");
const DATA = new URL("data/", root);
const UA = "trail-finder winter data (https://github.com/allduf/trail-finder)";
const OVERPASS = process.env.OVERPASS_URLS ? process.env.OVERPASS_URLS.split(",") : JSON.parse(readFileSync(new URL("./overpass-servers.json", import.meta.url), "utf8")); // the data jobs' own list (the app's backup server had no data, 2026-12-05)
const WFS = "https://openmaps.gov.bc.ca/geo/pub/wfs";
const AVCAN = process.env.AVCAN_API || "https://api.avalanche.ca";
const ZONES = [...html.matchAll(/\{ id: "(\w+)", name: "([^"]+)", box: \[([^\]]+)\] \}/g)].map((m) => ({ id: m[1], name: m[2], box: m[3].split(",").map(Number) }));
if (ZONES.length < 2) throw new Error("Couldn't read the zones from index.html");
// Where to look for ski routes: each zone, a little wider (the ski terrain goes further up the valleys than the riding areas),
// with nearby zones merged into one box. Not one box around everything, so the empty country between isn't asked for.
const ALBERTA = JSON.parse((html.match(/const ALBERTA_ZONES = (\[[^\]]*\]);/) || [])[1] || "null");
if (!ALBERTA) throw new Error("Couldn't find ALBERTA_ZONES in index.html");
const inBC = (z) => !ALBERTA.includes(z.id);
const pad = ([s, w, n, e]) => [s - 0.05, w - 0.1, n + 0.05, e + 0.1];
const area = ([s, w, n, e]) => (n - s) * (e - w);
const union = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
// Two boxes merge when the merged box is at most twice the zone area they cover (so mostly riding areas, not empty land between).
function mergeBoxes(boxes) {
  const list = boxes.map((b) => ({ b, covered: area(b) }));
  for (let merged = true; merged;) {
    merged = false;
    for (let i = 0; i < list.length && !merged; i++) for (let j = i + 1; j < list.length && !merged; j++) {
      const u = union(list[i].b, list[j].b), covered = list[i].covered + list[j].covered;
      if (area(u) <= 2 * covered) { list[i] = { b: u, covered }; list.splice(j, 1); merged = true; }
    }
  }
  return list.map(({ b }) => b.map((v) => +v.toFixed(2)));
}
// Ski country with no riding zone: Rogers Pass (Glacier National Park), between the Revelstoke and Golden zones.
const SKI_ONLY = [[51.05, -117.8, 51.48, -117.3]];
const REGIONS = mergeBoxes([...ZONES.map((z) => pad(z.box)), ...SKI_ONLY]);
const BC_REGIONS = mergeBoxes([...ZONES.filter(inBC).map((z) => pad(z.box)), ...SKI_ONLY]);
const ONLY = (process.env.ONLY || "").split(",").filter(Boolean), runs = (part) => !ONLY.length || ONLY.includes(part);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
const round = (n) => Math.round(n * 1e5) / 1e5;
const readJson = (name) => { try { return JSON.parse(readFileSync(new URL(name, DATA), "utf8")); } catch { return null; } };
const quarters = ([s, w, n, e]) => { const cs = (s + n) / 2, cw = (w + e) / 2; return [[s, w, cs, cw], [s, cw, cs, e], [cs, w, n, cw], [cs, cw, n, e]]; };

// Douglas-Peucker on {lat, lon} points, tol in metres.
function simplify(pts, tol = 8) {
  if (pts.length < 3) return pts;
  const [f, l] = [pts[0], pts[pts.length - 1]];
  if (f.lat === l.lat && f.lon === l.lon) {   // a closed ring: split it at its farthest point
    let m = 1, dm = -1;
    pts.forEach((p, i) => { const d = (p.lat - f.lat) ** 2 + ((p.lon - f.lon) * Math.cos((f.lat * Math.PI) / 180)) ** 2; if (d > dm) { dm = d; m = i; } });
    if (m > 0 && m < pts.length - 1) return [...simplify(pts.slice(0, m + 1), tol), ...simplify(pts.slice(m), tol).slice(1)];
  }
  const k = Math.cos((pts[0].lat * Math.PI) / 180) * 111320, xy = pts.map((p) => [p.lon * k, p.lat * 110540]);
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(); let far = -1, best = tol;
    const [ax, ay] = xy[a], [bx, by] = xy[b], dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs(dy * (xy[i][0] - ax) - dx * (xy[i][1] - ay)) / len; if (d > best) { best = d; far = i; } }
    if (far > 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const flat = (pts, tol) => simplify(pts, tol).flatMap((p) => [round(p.lat), round(p.lon)]);

// ---------- OpenStreetMap (Overpass) ----------
// wait: how long one answer may take (a Canada-wide province query takes minutes); tries: how many times to ask.
async function overpass(query, { wait = 240000, tries = 6 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt < tries; attempt++) {
    const url = OVERPASS[attempt % OVERPASS.length], host = new URL(url).host;
    try {
      const res = await fetch(url, { method: "POST", body: "data=" + encodeURIComponent(query), headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": UA }, signal: AbortSignal.timeout(wait) });
      if (res.ok) {
        const json = await res.json();
        if (json.remark && /error/i.test(json.remark)) throw Object.assign(new Error(`${host}: ${json.remark}`), { heavy: true });
        await sleep(2000);
        return json;
      }
      lastErr = new Error(`${host}: HTTP ${res.status}`);
      if (res.status !== 429 && res.status !== 504) throw lastErr;
    } catch (e) {
      if (e.heavy || (/HTTP 4\d\d/.test(e.message) && !/HTTP 429/.test(e.message))) throw e;
      lastErr = e;
    }
    if (attempt === tries - 1) break;
    const pause = Math.min(30000 * 2 ** Math.floor(attempt / OVERPASS.length), 240000);
    log(`    ${lastErr.message}; trying again in ${Math.round(pause / 1000)} s`);
    await sleep(pause);
  }
  throw lastErr;
}
// Overpass picks the candidates by name; uphillKind() then decides (Overpass regexes are POSIX: "." for é).
const UPHILL_OSM = "skimo|ski.?alpinisme|skin ?(track|trail|route)|uphill|mont.{1,2}es? (de|en|.{1,2}) peaux?|randonn.{1,2}e alpine|rando alpine|ascension";
// Ski lifts, only to tell a ski resort's boundary from a backcountry ski zone's (resortAreas).
const LIFTS_OSM = "^(chair_lift|gondola|cable_car|mixed_lift|t-bar|j-bar|platter|drag_lift|rope_tow|magic_carpet)$";
const skiQuery = ([s, w, n, e]) => `[out:json][timeout:200][bbox:${s},${w},${n},${e}];
(
  way["piste:type"];
  relation["piste:type"];
  relation["route"~"^(ski|piste)$"];
  way["ski"~"^(yes|designated|permissive)$"];
  way["ski:nordic"~"^(yes|designated)$"];
  nwr["tourism"~"^(alpine_hut|wilderness_hut)$"];
  nwr["amenity"="shelter"]["shelter_type"="basic_hut"];
  way["snowmobile"~"^(yes|designated|permissive)$"]["highway"!~"^(motorway|trunk|primary|secondary|tertiary|residential|motorway_link|trunk_link|primary_link|secondary_link)$"];
  relation["route"="snowmobile"];
  wr["landuse"="winter_sports"];
  way["highway"~"^(path|footway|track|bridleway)$"]["name"~"${UPHILL_OSM}",i];
  way["aerialway"~"${LIFTS_OSM}"];
  nwr["amenity"="parking"]["ski"~"^(yes|designated|permissive)$"];
  nwr["highway"="trailhead"];
  nwr["amenity"="parking"]["name"~"trail ?head|backcountry|ski|snowshoe|sno-?park",i];
);
out tags geom qt;`;
async function fetchOsm(box, depth = 0) {
  try { return (await overpass(skiQuery(box))).elements; }
  catch (e) {
    if (!e.heavy || depth >= 2) throw e;
    log("    too heavy, splitting in 4");
    const seen = new Map();
    for (const q of quarters(box)) for (const el of await fetchOsm(q, depth + 1)) seen.set(el.type + el.id, el);
    return [...seen.values()];
  }
}

// What kind of winter route a set of tags is. Backcountry downhill (piste:grooming=backcountry, or freeride with no
// grooming) is ski touring.
// piste:type=sled is a sledding / tubing hill; snowmobile trails are piste:type=snowmobile, route=snowmobile or
// snowmobile=yes|designated|permissive (often a forest road that is a sled trail in winter).
const SNOWMOBILE_OK = /^(yes|designated|permissive)$/;
// Uphill ski routes (skin tracks) that OpenStreetMap has as a plain path with no ski tags, only a name: Mont Sutton's
// "Piste d'Ascension" and "Skimo" (alex 2026-11-03: "that is a backcountry ski route"; "maybe name monter de peau,
// skimo, randonner alpine"). A name that can only mean skiing up counts anywhere; "Ascension" alone (Owl's Head) only
// inside a ski resort's boundary, so a hiking trail called that elsewhere isn't taken for one. "Montée" alone is left
// out: at the hills it is mostly a bike climb ("M32 Montée") or a hiking trail ("Montée du Lac Mohawk").
const UPHILL = /skimo|ski[- ]?alpinisme|skin ?(track|trail|route)|uphill (route|track|trail|ski)|ski uphill|mont[ée]es? (de|en|à|a) peaux?|randonn[ée]e alpine|rando alpine|(piste|sentier|voie|parcours|chemin) d'? ?ascension|skin ?up/i;
const UPHILL_RESORT = /^(l'|la )?ascension\b/i;
const UPHILL_PATH = /^(path|footway|track|bridleway|piste)$/;
const uphillName = (t) => [t.name, t["piste:name"], t.alt_name].filter(Boolean).join(" | ");
// "strong", "resort" (needs a resort boundary around it) or "".
function uphillKind(t) {
  const n = uphillName(t);
  if (!n) return "";
  if (UPHILL.test(n)) return "strong";
  return [t.name, t["piste:name"]].some((v) => v && UPHILL_RESORT.test(v.trim())) ? "resort" : "";
}
function skiType(t) {
  const pt = String(t["piste:type"] || "").split(";")[0];
  const groom = t["piste:grooming"] || "";
  // Freeride downhill with no grooming tag is backcountry too (most Rogers Pass runs are mapped that way).
  if (pt === "skitour" || (pt === "downhill" && (/backcountry|no/.test(groom) || (!groom && t["piste:difficulty"] === "freeride"))) || (t.route === "ski" && !pt)) return "tour";
  // A backcountry sled route mapped as an ungroomed "nordic" piste with snowmobile=designated (the Powder Mountain
  // Snowmobile Club's routes to the Sea of White, 2026-12-15: shown as "Nordic trail", with no glacier line on its card).
  if (pt === "nordic" && /backcountry/.test(groom) && /^designated$/.test(t.snowmobile || "")) return "snowmobile";
  if (pt === "nordic") return "nordic";
  if (pt === "hike") return "snowshoe";
  if (pt === "downhill") return "resort";
  if (pt === "snowmobile" || t.route === "snowmobile") return "snowmobile";
  if (pt === "sled") return "sled";
  if (pt) return "other";
  if (SNOWMOBILE_OK.test(t.snowmobile || "")) return "snowmobile";
  if (t["ski:nordic"]) return "nordic";
  if (t.ski) return "access";
  return "";
}
const OSM_KEEP = ["name", "ref", "piste:name", "piste:difficulty", "piste:grooming", "piste:type", "description", "note", "website", "contact:website", "operator", "access", "ski", "ele", "fee", "charge", "capacity", "reservation", "url", "seasonal", "opening_hours", "snowmobile", "snowmobile:conditional", "highway", "surface", "wikimedia_commons", "image", "wikidata"];
const keepTags = (t) => Object.fromEntries(OSM_KEEP.filter((k) => t[k]).map((k) => [k, String(t[k]).slice(0, 300)]));
// A route's tags as written to ski.json (see where it's written). DataBC's are all office fields.
const slimTags = (r) => r.src === "bc" ? {} : Object.fromEntries(Object.entries(r.tags).filter(([k, v]) =>
  !["piste:difficulty", "piste:type"].includes(k) && !(["name", "piste:name"].includes(k) && v === r.name)));

// Ski resort boundaries (landuse=winter_sports ways and multipolygons): every outer edge as one list of segments,
// [lat1, lon1, lat2, lon2, ...] per resort with its box, for an even-odd point-in-area test.
// Only an area with a ski lift or a groomed run in it is a resort: in the Chic-Chocs, OpenStreetMap maps backcountry
// ski zones the same way (Mont Lyall, Mont Vallières-de-Saint-Réal, the Cuves de la Mine, Mont Porphyre, Mont York;
// alex 2026-11-03: "check in gaspesie region too for all ski route"), and their lines are ski touring, not in-bounds
// off-piste.
function resortAreas(els) {
  const out = [], marks = [];
  for (const el of els) {
    const t = el.tags || {};
    if (!t.aerialway && !(skiType(t) === "resort")) continue;
    for (const p of el.geometry || []) if (p) marks.push(p);
  }
  for (const el of els) {
    if ((el.tags || {}).landuse !== "winter_sports") continue;
    const rings = el.type === "way" ? [el.geometry || []] : (el.members || []).filter((m) => m.type === "way" && m.role !== "inner").map((m) => m.geometry || []);
    const seg = [];
    let s = 90, w = 180, n = -90, e = -180;
    for (const ring of rings) for (let i = 1; i < ring.length; i++) {
      const a = ring[i - 1], b = ring[i];
      if (!a || !b) continue;
      seg.push(a.lat, a.lon, b.lat, b.lon);
      s = Math.min(s, b.lat); n = Math.max(n, b.lat); w = Math.min(w, b.lon); e = Math.max(e, b.lon);
    }
    if (seg.length < 12) continue;
    const area = { seg, box: [s, w, n, e] };
    if (marks.some((p) => inResort([area], p.lat, p.lon))) out.push(area);
  }
  return out;
}
function inResort(resorts, lat, lon) {
  for (const r of resorts) {
    const [s, w, n, e] = r.box;
    if (lat < s || lat > n || lon < w || lon > e) continue;
    let inside = false;
    for (let i = 0; i < r.seg.length; i += 4) {
      const [la1, lo1, la2, lo2] = [r.seg[i], r.seg[i + 1], r.seg[i + 2], r.seg[i + 3]];
      if ((la1 > lat) !== (la2 > lat) && lon < lo1 + ((lat - la1) * (lo2 - lo1)) / (la2 - la1)) inside = !inside;
    }
    if (inside) return true;
  }
  return false;
}
// A walk-on-snow path a resort's skiers use to reach terrain (see resortTerrain): rated advanced or harder, or named so.
const WALK_DIFF = /^(advanced|expert|freeride|extreme)$/;
const WALK_NAME = /travers|taverse|ladder|boot ?-?pack|\baccess\b|\bbowl\b|chute|cirque|summit|\bhike\b|exit/i;
const resortWalk = (r) => WALK_DIFF.test(r.diff || "") || WALK_NAME.test(r.name || "");
// Off-piste downhill mostly (70 %+ of its points) inside a resort boundary is in-bounds resort terrain; closed downhill
// or touring rings are areas (bowls, glades, zones).
function resortTerrain(routes, resorts) {
  let off = 0, areas = 0, walks = 0;
  for (const r of routes) {
    const pt = String(r.tags?.["piste:type"] || "").split(";")[0];
    if (r.type === "tour" && pt === "downhill") {
      let n = 0, inside = 0;
      for (const part of r.g) for (let i = 0; i < part.length; i += 2) { n++; if (inResort(resorts, part[i], part[i + 1])) inside++; }
      if (n && inside / n >= 0.7) { r.type = "offpiste"; off++; }
    }
    // A walk-on-snow path (piste:type=hike, read as a snowshoe trail) inside a resort's boundary that is rated advanced or
    // harder, or is named as a traverse, ladder, boot-pack or access, is the resort's own way to its terrain (Whistler
    // Blackcomb's Spanky's Ladder, Ruby Bowl Traverse, Calvin Traverse; alex 2026-11-19: "why is the purple line in
    // nordic"): it goes with Resorts, not Nordic. Snowshoe trails at resorts (Cypress's Yew Lake, Grouse's Light Walk,
    // the Mount Seymour Trail) aren't rated that way and stay.
    if (r.type === "snowshoe" && r.src === "osm" && resortWalk(r)) {
      let n = 0, inside = 0;
      for (const part of r.g) for (let i = 0; i < part.length; i += 2) { n++; if (inResort(resorts, part[i], part[i + 1])) inside++; }
      if (n && inside / n >= 0.7) { r.type = "resort"; r.walk = 1; walks++; }
    }
    // Only downhill and touring terrain: a nordic, snowshoe or sled loop that closes on itself is still a trail.
    if (/^(tour|offpiste|resort)$/.test(r.type) && r.g.length === 1 && r.g[0].length >= 8) {
      const p = r.g[0], gap = Math.hypot((p[0] - p.at(-2)) * 110540, (p[1] - p.at(-1)) * 71000);
      if (gap < 15) { r.area = 1; areas++; }
    }
  }
  log(`  ${resorts.length} ski resort boundaries; ${off} off-piste runs inside them are resort terrain, not ski tours; ${areas} routes drawn as areas; ${walks} in-resort traverses and boot-packs moved from snowshoe to Resorts`);
}

async function buildOsm() {
  const seen = new Map();
  for (const box of REGIONS) {
    log(`OpenStreetMap ski routes and huts in ${box.join(",")}`);
    for (const el of await fetchOsm(box)) seen.set(el.type + el.id, el);
  }
  return osmRoutes([...seen.values()]);
}
// Parking for ski tours (alex 2026-10-25: "all ski access that i see look like parking lot"): a parking lot or
// trailhead, or a way tagged ski=yes with no path or piste tag drawn as a closed ring (Whistler's Lot 1, Diamond Head's
// lot), is a place to leave the car, not an "access" route. Kept as "parking" points when it is tagged for skiing or is
// within PARK_NEAR_M of the end of a ski tour, snowshoe or approach trail; left out within PARK_RESORT_M of a resort run
// (village and resort lots) and when private.
const PARK_NEAR_M = 1500, PARK_RESORT_M = 800;
const closedRing = (geom) => geom && geom.length >= 4 && Math.hypot((geom[0].lat - geom.at(-1).lat) * 110540, (geom[0].lon - geom.at(-1).lon) * 71000) < 15;
const isParking = (el, t) => t.amenity === "parking" || t.highway === "trailhead"
  || (el.type === "way" && !t.highway && !t["piste:type"] && !!t.ski && closedRing(el.geometry));
const lineM = (g) => { let m = 0; for (let i = 2; i < g.length; i += 2) m += Math.hypot((g[i] - g[i - 2]) * 110540, (g[i + 1] - g[i - 1]) * 71000); return m; };
function parkingSpots(lots, routes) {
  const ends = [], runs = [];
  for (const r of routes) {
    if (/^(tour|access|snowshoe)$/.test(r.type) && !r.area) for (const g of r.g) ends.push([g[0], g[1]], [g.at(-2), g.at(-1)]);
    if (r.type === "resort" || r.type === "offpiste") for (const g of r.g) for (let i = 0; i < g.length; i += 2) runs.push([g[i], g[i + 1]]);
  }
  const within = (pts, lat, lon, m) => { const kx = Math.cos((lat * Math.PI) / 180) * 111320; return pts.some(([a, b]) => Math.hypot((b - lon) * kx, (a - lat) * 110540) < m); };
  const out = [];
  for (const el of lots) {
    const t = el.tags || {};
    if (/^(private|no|customers)$/.test(t.access || "")) continue;
    let lat = el.lat, lon = el.lon;
    const pts = (el.geometry || (el.members || []).flatMap((m) => m.geometry || [])).filter(Boolean);
    if (lat == null && pts.length) { lat = pts.reduce((s, p) => s + p.lat, 0) / pts.length; lon = pts.reduce((s, p) => s + p.lon, 0) / pts.length; }
    if (lat == null) continue;
    if (!/^(yes|designated|permissive)$/.test(t.ski || "") && !within(ends, lat, lon, PARK_NEAR_M)) continue;
    if (within(runs, lat, lon, PARK_RESORT_M)) continue;
    // A trailhead point in a parking lot is the same place: keep one, the named one.
    const twin = out.find((o) => Math.hypot((o.lon - lon) * 71000, (o.lat - lat) * 110540) < 100);
    const kind = t.amenity === "parking" || !t.highway ? "parking" : "trailhead";
    const name = t.name || (t.description || "").slice(0, 80);
    if (twin) { if (!twin.name && name) twin.name = name; continue; }
    out.push({ id: el.type[0] + el.id, src: "osm", kind, name, lat: round(lat), lon: round(lon), tags: keepTags(t) });
  }
  return out;
}
// Parc de la Gaspésie routes OpenStreetMap tags as backcountry nordic that the Sépaq (Données Québec "sentiers
// hivernaux": Randonnée alpine) and camptocamp (Grande Cuve du Mont Albert) give as alpine ski touring.
const ALPINE_REL = { 9318718: "tour" /* Mont Hog's Back (ski) */, 9318730: "tour" /* La Grande Cuve (ski) */ };
// OpenStreetMap elements (ways and relations with their geometry, huts) -> { routes, huts, parking }.
function osmRoutes(els) {
  log(`  ${els.length} elements`);
  const routes = [], huts = [], lots = [], wayIds = new Set(), resorts = resortAreas(els);
  for (const el of els) if (isParking(el, el.tags || {})) lots.push(el);
  // Ways first, so relation members already drawn on their own aren't drawn twice.
  for (const el of els.filter((e) => e.type === "way" && e.geometry)) {
    const t = el.tags || {};
    if (/hut|shelter/.test(t.tourism || t.amenity || "") || t.landuse === "winter_sports" || isParking(el, t)) continue;
    let type = skiType(t);
    const up = (!type || type === "tour") && UPHILL_PATH.test(t.highway || "piste") ? uphillKind(t) : "";
    if (!type && up) {
      const mid = el.geometry[Math.floor(el.geometry.length / 2)];
      if (up === "strong" || (mid && inResort(resorts, mid.lat, mid.lon))) type = "tour";
    }
    if (!type) continue;
    const g = flat(el.geometry.map((p) => ({ lat: p.lat, lon: p.lon })), 6);
    if (g.length < 4) continue;
    // A private way, or a bit of trail under 100 m (a bridge, a mapping slip), isn't an approach trail.
    if (type === "access" && (/^(private|no)$/.test(t.access || "") || lineM(g) < 100)) continue;
    wayIds.add(el.id);
    routes.push({ id: "w" + el.id, src: "osm", type, name: t.name || t["piste:name"] || t.ref || "", diff: t["piste:difficulty"] || "", g: [g], tags: keepTags(t), ...(type === "tour" && up ? { up: 1 } : {}) });
  }
  for (const el of els.filter((e) => e.type === "relation")) {
    const t = el.tags || {};
    if (/hut|shelter/.test(t.tourism || t.amenity || "") || t.landuse === "winter_sports" || isParking(el, t)) continue;
    const type = ALPINE_REL[el.id] || skiType(t) || "tour";
    const name = t.name || t["piste:name"] || t.ref || "";
    const parts = [], memberIds = [];
    for (const m of el.members || []) {
      if (m.type !== "way" || !m.geometry) continue;
      memberIds.push(m.ref);
      if (wayIds.has(m.ref)) {   // already drawn: just give it the route's name
        const r = routes.find((r) => r.id === "w" + m.ref);
        if (r) {
          r.routes = [...new Set([...(r.routes || []), name || "route " + el.id])];
          if (!r.name) r.name = name;
          // A piece tagged only piste:type=yes takes its route's kind (Mont Hog's Back's ski route).
          if (r.type === "other" || (ALPINE_REL[el.id] && r.type !== "tour")) r.type = type;
        }
        continue;
      }
      const g = flat(m.geometry.filter(Boolean).map((p) => ({ lat: p.lat, lon: p.lon })), 6);
      if (g.length >= 4) parts.push(g);
    }
    if (parts.length) routes.push({ id: "r" + el.id, src: "osm", type, name, diff: t["piste:difficulty"] || "", g: parts, tags: keepTags(t) });
  }
  for (const el of els) {
    const t = el.tags || {};
    if (!/alpine_hut|wilderness_hut/.test(t.tourism || "") && t.amenity !== "shelter") continue;
    let lat = el.lat, lon = el.lon;
    const pts = el.geometry || (el.members || []).flatMap((m) => m.geometry || []).filter(Boolean);
    if (lat == null && pts.length) { lat = pts.reduce((s, p) => s + p.lat, 0) / pts.length; lon = pts.reduce((s, p) => s + p.lon, 0) / pts.length; }
    if (lat == null || hiddenPlace({ id: el.type[0] + el.id, name: t.name, lat, lon })) continue;
    huts.push({ id: el.type[0] + el.id, name: t.name || "", kind: t.tourism || "shelter", lat: round(lat), lon: round(lon), tags: keepTags(t) });
  }
  resortTerrain(routes, resorts);
  const parking = parkingSpots(lots, routes);
  const count = (k) => routes.filter((r) => r.type === k).length;
  log(`  uphill ski routes (skin tracks): ${routes.filter((r) => r.up).length}`);
  log(`  routes: ${routes.length} (tour ${count("tour")}, off-piste ${count("offpiste")}, nordic ${count("nordic")}, snowshoe ${count("snowshoe")}, resort ${count("resort")}, sled ${count("sled")}, snowmobile ${count("snowmobile")}, access ${count("access")}, other ${count("other")}); huts: ${huts.length}; trailhead parking: ${parking.length}`);
  return { routes, huts, parking };
}

// Named peaks, so an unnamed route can be called after the peak it goes up or passes ("Ski touring near Ipsoot Mountain").
async function buildPeaks() {
  const peaks = new Map();
  for (const [s, w, n, e] of REGIONS) {
    const json = await overpass(`[out:json][timeout:120][bbox:${s},${w},${n},${e}];node["natural"~"^(peak|volcano)$"]["name"];out;`);
    for (const el of json.elements || []) peaks.set(el.id, { name: el.tags.name, lat: el.lat, lon: el.lon, ele: parseFloat(el.tags.ele) || 0 });
  }
  log(`  ${peaks.size} named peaks`);
  return [...peaks.values()];
}
// The named peak closest to any point of the route, within 3 km.
function nameNearPeaks(routes, peaks) {
  const CELL = 0.05, grid = new Map(), key = (a, b) => a + "," + b;
  for (const p of peaks) { const k = key(Math.floor(p.lat / CELL), Math.floor(p.lon / CELL)); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(p); }
  let n = 0;
  for (const r of routes) {
    if (r.name || !r.g) continue;
    let best = null, bestD = 3000;
    for (const part of r.g) for (let i = 0; i < part.length; i += 2) {
      const lat = part[i], lon = part[i + 1], cy = Math.floor(lat / CELL), cx = Math.floor(lon / CELL), k = Math.cos((lat * Math.PI) / 180);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (const p of grid.get(key(cy + dy, cx + dx)) || []) {
        const d = Math.hypot((p.lat - lat) * 110540, (p.lon - lon) * 111320 * k);
        if (d < bestD) { bestD = d; best = p; }
      }
    }
    if (best) { r.near = best.name; n++; } else delete r.near;
  }
  log(`  ${n} unnamed routes named after a peak within 3 km`);
}

// ---------- BC Recreation Sites and Trails (DataBC WFS) ----------
// The query box is in BC Albers (EPSG:3005), which has no axis-order surprises.
function albers(lat, lon) {
  const a = 6378137, f = 1 / 298.257222101, e2 = 2 * f - f * f, e = Math.sqrt(e2), rad = Math.PI / 180;
  const m = (p) => Math.cos(p) / Math.sqrt(1 - e2 * Math.sin(p) ** 2);
  const q = (p) => { const s = Math.sin(p); return (1 - e2) * (s / (1 - e2 * s * s) - (1 / (2 * e)) * Math.log((1 - e * s) / (1 + e * s))); };
  const p1 = 50 * rad, p2 = 58.5 * rad, p0 = 45 * rad, l0 = -126 * rad;
  const n = (m(p1) ** 2 - m(p2) ** 2) / (q(p2) - q(p1)), C = m(p1) ** 2 + n * q(p1);
  const rho0 = (a * Math.sqrt(C - n * q(p0))) / n, rho = (a * Math.sqrt(C - n * q(lat * rad))) / n, th = n * (lon * rad - l0);
  return [1000000 + rho * Math.sin(th), rho0 - rho * Math.cos(th)];
}
function albersBox([s, w, n, e]) {
  const pts = [];
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) pts.push(albers(s + ((n - s) * i) / 4, w + ((e - w) * j) / 4));
  return [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))].map((v) => v.toFixed(1));
}
const wfsError = (text) => ((text.match(/<ows:ExceptionText>([\s\S]*?)<\/ows:ExceptionText>/) || [])[1] || text).slice(0, 400).replace(/\s+/g, " ");
async function wfsGet(params, timeout = 180000) {
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`${WFS}?${new URLSearchParams(params)}`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(timeout) });
      const text = await res.text();
      if (!res.ok || !text.startsWith("{")) throw new Error(`HTTP ${res.status}: ${wfsError(text)}`);
      return JSON.parse(text);
    } catch (e) {
      lastErr = e; log(`    ${e.message}`);
      if (/HTTP 400/.test(e.message)) break;
      await sleep(10000 * (attempt + 1));
    }
  }
  throw lastErr;
}
async function describe(layer) {
  const fc = await wfsGet({ service: "WFS", version: "2.0.0", request: "DescribeFeatureType", typeName: `pub:${layer}`, outputFormat: "application/json" }, 60000);
  const props = (fc.featureTypes || [])[0]?.properties || [];
  return { geom: (props.find((p) => /^gml:/.test(p.type || "")) || {}).name || "GEOMETRY", fields: props.map((p) => p.name) };
}
async function wfsAll(layer, box, col, depth = 0, seen = new Map()) {
  const fc = await wfsGet({ service: "WFS", version: "2.0.0", request: "GetFeature", typeName: `pub:${layer}`, outputFormat: "application/json",
    srsName: "EPSG:4326", count: "5000", CQL_FILTER: `BBOX(${col}, ${albersBox(box).join(", ")}, 'EPSG:3005')` });
  const feats = fc.features || [];
  if ((fc.numberMatched > feats.length || feats.length >= 5000) && depth < 4) for (const q of quarters(box)) await wfsAll(layer, q, col, depth + 1, seen);
  else feats.forEach((f) => seen.set(f.id || JSON.stringify(f.properties), f));
  return seen;
}
const lines = (geom) => {
  const ls = geom.type === "MultiLineString" ? geom.coordinates : geom.type === "LineString" ? [geom.coordinates] : [];
  return ls.map((l) => { let pts = l.map(([x, y]) => ({ lat: y, lon: x })); if (pts.length && Math.abs(pts[0].lat) > 90) pts = l.map(([x, y]) => ({ lat: x, lon: y })); return pts; });
};
const SLED_WORDS = /\b(snowmobil\w*|snow ?machin\w*|sledd?(er|ers|ing)?|skidoo|ski-doo|motori[sz]ed winter)\b/i;
const WINTER_WORDS = new RegExp(`\\b(ski|skiing|skis|nordic|x-?c|cross[- ]country|snowshoe\\w*|snow ?shoe\\w*|backcountry|touring|winter)\\b|${SLED_WORDS.source}`, "i");
async function buildBc(boxes = BC_REGIONS) {
  const REC = "WHSE_FOREST_TENURE.FTEN_RECREATION_LINES_SVW";
  log(`BC Recreation Sites and Trails (${REC})`);
  const d = await describe(REC);
  log(`  fields: ${d.fields.join(", ")}`);
  const all = new Map();
  for (const box of boxes) for (const [k, f] of await wfsAll(REC, box, d.geom)) all.set(k, f);
  const feats = [...all.values()];
  log(`  ${feats.length} recreation trails in the region`);
  // Optional: a recreation activity table, if DataBC has one, says which sites are for skiing or snowshoeing.
  const skiIds = new Set();
  for (const layer of ["WHSE_FOREST_TENURE.FTEN_REC_ACTIVITY_SVW", "WHSE_FOREST_TENURE.FTEN_RECREATION_ACTIVITY_SVW"]) {
    try {
      const fc = await wfsGet({ service: "WFS", version: "2.0.0", request: "GetFeature", typeName: `pub:${layer}`, outputFormat: "application/json", count: "20000" });
      const rows = fc.features || [];
      log(`  ${layer}: ${rows.length} rows; fields ${Object.keys(rows[0]?.properties || {}).join(", ")}`);
      rows.forEach((r) => { const p = r.properties || {}; if (WINTER_WORDS.test(Object.values(p).filter((v) => typeof v === "string").join(" "))) skiIds.add(p.FOREST_FILE_ID); });
      break;
    } catch (e) { log(`  ${layer}: not available (${e.message.slice(0, 120)})`); }
  }
  const routes = [];
  for (const f of feats) {
    const p = f.properties || {};
    const text = Object.entries(p).filter(([k, v]) => typeof v === "string" && !/GEOMETRY|SHAPE/.test(k)).map(([, v]) => v).join(" ");
    if (!WINTER_WORDS.test(text) && !skiIds.has(p.FOREST_FILE_ID)) continue;
    if (/RETIRED|CANCELLED/i.test(p.LIFE_CYCLE_STATUS_CODE || "")) continue;
    const g = lines(f.geometry || { type: "" }).map((l) => flat(l, 8)).filter((l) => l.length >= 4);
    if (!g.length) continue;
    const name = p.PROJECT_NAME || p.SITE_NAME || p.TRAIL_NAME || "";
    const type = SLED_WORDS.test(text) && !/\b(ski|nordic|snowshoe)/i.test(text.replace(/ski-?doo/gi, "")) ? "snowmobile" : /nordic|x-?c|cross[- ]country/i.test(text) ? "nordic" : /snowshoe|snow ?shoe/i.test(text) && !/\bski/i.test(text) ? "snowshoe" : "tour";
    routes.push({ id: "bc" + (p.FOREST_FILE_ID || f.id), src: "bc", type, name, diff: "", g,
      tags: Object.fromEntries(Object.entries(p).filter(([k, v]) => v != null && v !== "" && typeof v !== "object" && !/GEOMETRY|SHAPE|OBJECTID|SE_ANNO/.test(k)).slice(0, 14).map(([k, v]) => [k, String(v).slice(0, 300)])) });
  }
  log(`  ${routes.length} winter recreation trails kept`);
  return routes;
}

// ---------- camptocamp.org ----------
// The API works in Web Mercator (EPSG:3857). List: /routes?bbox=&act=, then each route's own page for its line.
const C2C = process.env.C2C_API || "https://api.camptocamp.org";
const toMerc = (lat, lon) => [lon * 20037508.34 / 180, Math.log(Math.tan(((90 + lat) * Math.PI) / 360)) * 6378137];
const fromMerc = ([x, y]) => ({ lat: (Math.atan(Math.exp(y / 6378137)) * 360) / Math.PI - 90, lon: (x * 180) / 20037508.34 });
const c2cTitle = (d) => {
  const l = (d.locales || []).find((x) => x.lang === "en") || (d.locales || [])[0] || {};
  return [l.title_prefix, l.title].filter(Boolean).join(" : ");
};
// Each query is "bbox=..." (the home region's boxes) or "a=14236" (camptocamp's area for all of Canada).
const c2cBoxes = () => REGIONS.map((R) => { const [x0, y0] = toMerc(R[0], R[1]), [x1, y1] = toMerc(R[2], R[3]); return "bbox=" + [x0, y0, x1, y1].map((v) => Math.round(v)).join(","); });
async function buildC2c(queries = c2cBoxes()) {
  const docs = [];
  for (const where of queries) {
    log(`camptocamp.org ski touring and snowshoe routes in ${where}`);
    const got = [];
    for (let offset = 0; offset < 2000; offset += 100) {
      const page = await getJson(`${C2C}/routes?${where}&act=skitouring,snowshoeing&limit=100&offset=${offset}&pl=en`);
      const list = page.documents || [];
      if (!offset) log(`  ${page.total} routes; first keys: ${Object.keys(list[0] || {}).join(", ")}`);
      got.push(...list);
      if (list.length < 100 || got.length >= (page.total || 0)) break;
      await sleep(1000);
    }
    got.forEach((d) => { if (!docs.some((x) => x.document_id === d.document_id)) docs.push(d); });   // boxes can overlap
  }
  const routes = [], starts = [];
  for (const d of docs) {
    const id = d.document_id;
    let full;
    try { full = await getJson(`${C2C}/routes/${id}?cook=en`); } catch { continue; }
    await sleep(500);
    let geom = full.geometry?.geom_detail;
    try { if (typeof geom === "string") geom = JSON.parse(geom); } catch { geom = null; }
    const parts = !geom ? [] : geom.type === "LineString" ? [geom.coordinates] : geom.type === "MultiLineString" ? geom.coordinates : [];
    const g = parts.map((l) => flat(l.map(fromMerc), 8)).filter((l) => l.length >= 4);
    const acts = full.activities || d.activities || [];
    const tags = {};
    if (full.ski_rating) tags["ski rating"] = String(full.ski_rating);
    if (full.ski_exposition) tags["ski exposure"] = String(full.ski_exposition);
    if (full.labande_global_rating) tags["overall rating"] = String(full.labande_global_rating);
    if (full.elevation_max) tags["top elevation"] = full.elevation_max + " m";
    if (full.height_diff_up) tags.climb = full.height_diff_up + " m";
    if (full.orientations?.length) tags.aspects = full.orientations.join(", ");
    const type = acts.includes("skitouring") ? "tour" : "snowshoe", name = c2cTitle(full) || c2cTitle(d);
    if (g.length) { routes.push({ id: "c2c" + id, src: "c2c", type, name, diff: full.ski_rating || "", g, tags }); continue; }
    let pt = full.geometry?.geom || d.geometry?.geom;
    try { if (typeof pt === "string") pt = JSON.parse(pt); } catch { pt = null; }
    if (pt?.type !== "Point") continue;
    const { lat, lon } = fromMerc(pt.coordinates);
    starts.push({ id: "c2c" + id, src: "c2c", type, name, diff: full.ski_rating || "", lat: round(lat), lon: round(lon), tags });
  }
  log(`  ${routes.length} routes with a drawn line, ${starts.length} with only a start point (shown as pins)`);
  return { routes, starts };
}

// ---------- All of Canada: backcountry routes only, in map squares (data/ski-canada/) ----------
// data/ski.json has every kind of winter route, but only in the home region. Outside it, the site loads the
// backcountry ones (ski touring, ski access, snowshoe, ungroomed nordic, huts) square by square as the map moves, so
// a phone never loads the whole country: data/ski-canada/index.json lists the squares (3° of latitude by 6° of
// longitude) and data/ski-canada/<lat>_<lon>.json holds each one. Sources:
//  - osm: OpenStreetMap, province by province (Overpass "area" queries), backcountry tags only.
//  - c2c: camptocamp.org routes in its "Canada" area (CC BY-SA).
//  - bc: BC Recreation Sites and Trails for the whole province (ski and snowshoe trails only).
//  - sepaq: Sépaq winter trails (Données Québec "Sentiers hivernaux", CC BY 4.0): the Chic-Chocs and Gaspésie
//    alpine touring zones, snowshoe trails and the ungroomed "ski nordique" trails of every Sépaq park.
//  - pc: Parks Canada trails (open.canada.ca "Trails APCA", Open Government Licence - Canada) marked for skiing or
//    snowshoeing.
// Routes in the home region stay in ski.json (not repeated); a government or Sépaq trail drawn on top of an
// OpenStreetMap one (most of its points within 40 m) is left out, so the same trail isn't drawn twice.
const CANADA_DIR = new URL("ski-canada/", DATA);
const TILE_LAT = 3, TILE_LON = 6;
const PROVINCES = ["BC", "AB", "YT", "NT", "NU", "QC", "NL", "NB", "NS", "PE", "ON", "MB", "SK"];
const BACKCOUNTRY = new Set(["tour", "access", "snowshoe", "nordic"]);
const inHome = (lat, lon) => REGIONS.some(([s, w, n, e]) => lat >= s && lat <= n && lon >= w && lon <= e);
const firstPt = (r) => (r.g ? [r.g[0][0], r.g[0][1]] : [r.lat, r.lon]);
const tileOf = (lat, lon) => `${Math.floor(lat / TILE_LAT) * TILE_LAT}_${Math.floor(lon / TILE_LON) * TILE_LON}`;
// Ungroomed nordic only: a groomed cross-country network isn't backcountry.
const wildNordic = (r) => r.type !== "nordic" || /backcountry|no/.test(r.tags?.["piste:grooming"] || "");
const tourQuery = (iso) => `[out:json][timeout:300];
area["ISO3166-2"="CA-${iso}"]->.p;
(
  way["piste:type"~"^(skitour|hike)$"](area.p);
  relation["piste:type"~"^(skitour|hike)$"](area.p);
  way["piste:type"="downhill"]["piste:grooming"~"backcountry|^no$"](area.p);
  way["piste:type"="downhill"]["piste:difficulty"="freeride"](area.p);
  relation["route"="ski"](area.p);
  way["piste:type"="nordic"]["piste:grooming"~"backcountry|^no$"](area.p);
  nwr["tourism"~"^(alpine_hut|wilderness_hut)$"](area.p);
  nwr["amenity"="shelter"]["shelter_type"="basic_hut"](area.p);
  wr["landuse"="winter_sports"](area.p);
  way["highway"~"^(path|footway|track|bridleway)$"]["name"~"${UPHILL_OSM}",i](area.p);
  relation["piste:type"="nordic"]["piste:grooming"~"backcountry|^no$"](area.p);
  way["aerialway"~"${LIFTS_OSM}"](area.p);
);
out tags geom qt;`;
// Canada-wide Overpass queries are slow (some provinces take many minutes), so the job gives them CANADA_OSM_MIN
// minutes a night: the provinces done longest ago go first, the ones not reached keep their last data and go first
// the next night. Peak names for unnamed routes come out of the same time.
const CANADA_OSM_MIN = Number(process.env.CANADA_OSM_MIN || 30);
const canadaT0 = { t: 0 };
const canadaLate = () => (Date.now() - canadaT0.t) / 60000 > CANADA_OSM_MIN;
async function buildCanadaOsm(old) {
  const routes = [], huts = [], failed = [], skipped = [], osmPv = { ...old.osmPv };
  canadaT0.t = Date.now();
  const keepOld = (pv) => {
    routes.push(...old.routes.filter((r) => r.src === "osm" && r.pv === pv));
    huts.push(...old.huts.filter((h) => h.pv === pv && !hiddenPlace(h)));
  };
  for (const pv of [...PROVINCES].sort((a, b) => (osmPv[a] || "").localeCompare(osmPv[b] || ""))) {
    if (canadaLate()) { skipped.push(pv); keepOld(pv); continue; }
    log(`OpenStreetMap backcountry routes and huts in CA-${pv}`);
    const t = Date.now();
    try {
      const got = osmRoutes((await overpass(tourQuery(pv), { wait: 330000, tries: 2 })).elements || []);
      for (const r of got.routes) if ((BACKCOUNTRY.has(r.type) || r.walk) && wildNordic(r)) routes.push({ ...r, pv });
      for (const h of got.huts) huts.push({ ...h, pv });
      osmPv[pv] = builtAt;
      log(`  CA-${pv} done in ${Math.round((Date.now() - t) / 1000)} s`);
    } catch (e) {
      failed.push(pv);
      log(`  CA-${pv} failed: ${e.message}; keeping its last data`);
      keepOld(pv);
    }
  }
  if (skipped.length) log(`  out of time (${CANADA_OSM_MIN} min): ${skipped.join(", ")} keep their last data and go first next time`);
  if (failed.length + skipped.length === PROVINCES.length) throw new Error("no province done");
  // A route in two provinces comes back twice.
  const uniq = (list) => [...new Map(list.map((x) => [x.id, x])).values()];
  return { routes: uniq(routes), huts: uniq(huts), failed, osmPv };
}

// EPSG:32198 (NAD83 / Quebec Lambert, conformal conic) -> lat, lon. Snyder's inverse formulas.
function quebecLambert(x, y) {
  const a = 6378137, f = 1 / 298.257222101, e2 = 2 * f - f * f, e = Math.sqrt(e2), rad = Math.PI / 180;
  const p1 = 60 * rad, p2 = 46 * rad, p0 = 44 * rad, l0 = -68.5 * rad;
  const m = (p) => Math.cos(p) / Math.sqrt(1 - e2 * Math.sin(p) ** 2);
  const t = (p) => Math.tan(Math.PI / 4 - p / 2) / ((1 - e * Math.sin(p)) / (1 + e * Math.sin(p))) ** (e / 2);
  const n = Math.log(m(p1) / m(p2)) / Math.log(t(p1) / t(p2)), F = m(p1) / (n * t(p1) ** n), rho0 = a * F * t(p0) ** n;
  const rho = Math.sign(n) * Math.hypot(x, rho0 - y), tt = (rho / (a * F)) ** (1 / n), th = Math.atan2(x, rho0 - y);
  let p = Math.PI / 2 - 2 * Math.atan(tt);
  for (let i = 0; i < 8; i++) p = Math.PI / 2 - 2 * Math.atan(tt * ((1 - e * Math.sin(p)) / (1 + e * Math.sin(p))) ** (e / 2));
  return { lat: p / rad, lon: (th / n + l0) / rad };
}
const SEPAQ_URL = "https://www.donneesquebec.ca/recherche/dataset/9bb17648-06de-4581-83c9-c355ab8de1c4/resource/540ad36a-1303-4b1a-b554-64c97d31ed7a/download/sentierhiverl.json";
// Sépaq's trail users -> route type. "Ski nordique" is Sépaq's ungroomed backcountry nordic skiing; groomed classic and
// skate skiing ("Ski classique", "Pas de patin") are left out.
const SEPAQ_TYPE = { "Randonnée alpine": "tour", "Accès ski hors-piste": "access", "Ski nordique": "nordic", "Raquette": "snowshoe", "Pédestre sur neige": "snowshoe" };
const SEPAQ_PARK = { "Parc national": "Parc national", "Réserve faunique": "Réserve faunique", "Établissement touristique": "" };
async function buildSepaq() {
  log("Sépaq winter trails (Données Québec)");
  const fc = await getJson(SEPAQ_URL);
  const groups = new Map();
  for (const f of fc.features || []) {
    const p = f.properties || {}, users = [p.Usager, p.Usager_2, p.Usager_3, p.Usager_4].map((u) => (u || "").trim());
    const type = ["tour", "access", "nordic", "snowshoe"].find((k) => users.some((u) => SEPAQ_TYPE[u] === k));
    if (!type) continue;
    const ls = f.geometry?.type === "MultiLineString" ? f.geometry.coordinates : f.geometry?.type === "LineString" ? [f.geometry.coordinates] : [];
    const g = ls.map((l) => flat(l.map(([x, y]) => quebecLambert(x, y)), 8)).filter((l) => l.length >= 4);
    if (!g.length) continue;
    const park = [SEPAQ_PARK[p.Reseau] ?? "", p.Nom_etab].filter(Boolean).join(" ");
    const top = (p.Toponyme1 || "").trim();
    const name = !top || /^\d+$/.test(top) ? `${p.Nom_etab}${top ? " trail " + top : ""}${p.Secteur?.trim() ? " (" + p.Secteur.trim() + ")" : ""}` : top;
    const key = [p.Code_etab, type, name].join("|");
    const tags = { park, operator: "Sépaq", website: "https://www.sepaq.com" };
    if (p.Niv_diff?.trim()) tags.difficulty = p.Niv_diff.trim();
    if (p.Secteur?.trim()) tags.sector = p.Secteur.trim();
    if (p.No_ident?.trim()) tags.ref = p.No_ident.trim();
    if (type === "nordic") tags["piste:grooming"] = "backcountry";
    tags.use = users.filter(Boolean).join(", ");
    if (!groups.has(key)) groups.set(key, { id: "sq" + key.replace(/[^\w]+/g, "-").toLowerCase().slice(0, 60), src: "sepaq", type, name, diff: "", g: [], tags });
    groups.get(key).g.push(...g);
  }
  const routes = [...groups.values()];
  log(`  ${routes.length} backcountry, nordic and snowshoe trails (${routes.filter((r) => r.type === "tour" || r.type === "access").length} alpine touring)`);
  return routes;
}

const PC_URL = "https://services2.arcgis.com/wCOMu5IS7YdSyPNx/arcgis/rest/services/Trails_Sentiers_APCA_Temporary_Temporaire_APCA_OpenOuvert/FeatureServer/0/query";
// Skiing trails are backcountry ski trails (Skoki, Saddleback, Mosquito Creek) unless groomed (winter type 1) or
// plainly a valley-bottom walk or loop.
const PC_GROOMED = /cross-country|golf|townsite|campground|boardwalk|interpretive|by-?pass|parking|lakeshore|\bloop\b|connector|marsh|hoodoos|bike|horse|access/i;
const pcType = (a) => (a.General_Activity === 1800 ? "snowshoe" : a.General_Activity !== 1600 ? "" : a.Winter_Type_Hiver === 1 || PC_GROOMED.test(a.Name_Official_e || "") ? "nordic" : "tour");
const PC_DIFF = { 1: "Easy", 2: "Moderate", 3: "Difficult", 4: "Most difficult" };
async function buildPc() {
  log("Parks Canada trails for skiing and snowshoeing (open.canada.ca)");
  const feats = [];
  for (let offset = 0; offset < 20000; offset += 1000) {
    const page = await getJson(`${PC_URL}?${new URLSearchParams({ where: "General_Activity IN (1600,1800) AND (Restr_Win_Hiv_Interd IS NULL OR Restr_Win_Hiv_Interd = 0)", outFields: "Name_Official_e,General_Activity,Winter_Type_Hiver,Winter_Classification_Hiver,URL_e", outSR: "4326", f: "json", resultOffset: offset, resultRecordCount: 1000 })}`);
    if (page.error) throw new Error(JSON.stringify(page.error).slice(0, 200));
    feats.push(...(page.features || []));
    if (!page.exceededTransferLimit && (page.features || []).length < 1000) break;
  }
  const groups = new Map();
  for (const f of feats) {
    const a = f.attributes || {}, type = pcType(a), name = (a.Name_Official_e || "").trim();
    const g = (f.geometry?.paths || []).map((l) => flat(l.map(([lon, lat]) => ({ lat, lon })), 8)).filter((l) => l.length >= 4);
    if (!type || !g.length) continue;
    const key = type + "|" + (name || g[0].slice(0, 2).join(","));
    const tags = { operator: "Parks Canada" };
    if (type === "nordic" && a.Winter_Type_Hiver === 1) tags["piste:grooming"] = "groomed";
    if (PC_DIFF[a.Winter_Classification_Hiver]) tags["winter difficulty"] = PC_DIFF[a.Winter_Classification_Hiver];
    if (a.URL_e) tags.website = a.URL_e;
    if (!groups.has(key)) groups.set(key, { id: "pc" + key.replace(/[^\w]+/g, "-").toLowerCase().slice(0, 60), src: "pc", type, name, diff: "", g: [], tags });
    const r = groups.get(key);
    for (const l of g) if (!r.g.some((x) => x.join() === l.join())) r.g.push(l);   // the same line comes once per activity
  }
  const routes = [...groups.values()];
  log(`  ${feats.length} trail pieces -> ${routes.length} ski and snowshoe trails`);
  return routes;
}

// Leaves out the routes from other sources drawn on top of an OpenStreetMap route (75 % of their points within 40 m).
function dropDrawnTwice(extra, osm) {
  const C = 0.0004, grid = new Set(), key = (a, b) => a + "," + b;
  for (const r of osm) for (const part of r.g || []) for (let i = 0; i < part.length; i += 2) {
    // Fill the line between points too, so long straight pieces still count.
    const n = i ? Math.ceil(Math.hypot(part[i] - part[i - 2], part[i + 1] - part[i - 1]) / C) : 0;
    for (let k = 0; k <= n; k++) { const t = n ? k / n : 0, la = i ? part[i - 2] + (part[i] - part[i - 2]) * t : part[i], lo = i ? part[i - 1] + (part[i + 1] - part[i - 1]) * t : part[i + 1]; grid.add(key(Math.round(la / C), Math.round(lo / C))); }
  }
  const near = (la, lo) => { const y = Math.round(la / C), x = Math.round(lo / C); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (grid.has(key(y + dy, x + dx))) return true; return false; };
  return extra.filter((r) => {
    let n = 0, on = 0;
    for (const part of r.g) for (let i = 0; i < part.length; i += 2) { n++; if (near(part[i], part[i + 1])) on++; }
    return !n || on / n < 0.75;
  });
}

// BC recreation trails outside the home region, sorted more strictly than in ski.json (where any winter word will do):
// most "Ski Trails" are cross-country trails, a trail only says "winter" in a place name (Winter Harbour), and a
// trail mapped in many pieces with the same file number is one route.
const BC_WORDS = /\b(ski|skiing|skis|nordic|x-?c|cross[- ]country|snowshoe\w*|snow ?shoe\w*|backcountry|ski ?touring|winter trail)\b/i;
function bcBackcountry(list) {
  const out = new Map();
  for (const r of list) {
    if (r.type === "snowmobile") continue;
    const text = [r.name, r.tags?.PROJECT_NAME, r.tags?.MAP_LABEL].filter(Boolean).join(" ");
    if (!BC_WORDS.test(text)) continue;
    const type = /snowshoe|snow ?shoe/i.test(text) && !/\bski/i.test(text) ? "snowshoe" : /backcountry|touring|ski ?tour|alpine|randonn/i.test(text) ? "tour" : "nordic";
    if (out.has(r.id)) { out.get(r.id).g.push(...r.g); continue; }
    out.set(r.id, { ...r, type, g: [...r.g] });
  }
  return [...out.values()];
}
async function buildCanada(home) {
  const old = { routes: [], huts: [], starts: [], sources: {}, osmPv: {} };
  const idx = (() => { try { return JSON.parse(readFileSync(new URL("index.json", CANADA_DIR), "utf8")); } catch { return null; } })();
  if (idx) {
    old.sources = idx.sources || {};
    old.osmPv = idx.osmPv || {};
    for (const k of Object.keys(idx.tiles || {})) {
      try { const t = JSON.parse(readFileSync(new URL(k + ".json", CANADA_DIR), "utf8")); old.routes.push(...(t.routes || [])); old.huts.push(...(t.huts || [])); old.starts.push(...(t.starts || [])); } catch {}
    }
  }
  const oldOf = (src) => old.routes.filter((r) => r.src === src);
  const sources = {}, got = {};
  const run = async (src, fn) => {
    try { got[src] = await fn(); sources[src] = builtAt; }
    catch (e) { failed++; log(`  ${src} failed: ${e.message}; keeping the last data`); got[src] = null; sources[src] = old.sources[src] || ""; }
  };
  await run("osm", () => buildCanadaOsm(old));
  await run("c2c", () => buildC2c(["a=14236"]));
  await run("bc", () => buildBc([[48.2, -139.1, 60, -114]]));
  await run("sepaq", buildSepaq);
  await run("pc", buildPc);
  const out = (list) => list.filter((x) => { const [la, lo] = firstPt(x); return !inHome(la, lo); });
  const osm = out(got.osm ? got.osm.routes : oldOf("osm"));
  const huts = out(got.osm ? got.osm.huts : old.huts);
  const c2c = out(got.c2c ? got.c2c.routes : oldOf("c2c"));
  const starts = out(got.c2c ? got.c2c.starts : old.starts);
  const bc = out(got.bc ? bcBackcountry(got.bc) : oldOf("bc"));
  // Sépaq and Parks Canada trails can be in the home region too (Banff): there they only add what OpenStreetMap lacks.
  const homeOsm = (home || []).filter((r) => r.src === "osm");
  const others = dropDrawnTwice([...(got.sepaq || oldOf("sepaq")), ...(got.pc || oldOf("pc")), ...bc], [...osm, ...homeOsm]);
  const routes = [...osm, ...c2c, ...others];
  if (got.osm && got.osm.routes.length) {   // unnamed routes: the named peak nearest them, asked for only in squares that need it
    try {
      const boxes = new Map();
      for (const r of routes) if (!r.name && r.g) { const k = tileOf(r.g[0][0], r.g[0][1]); const [la, lo] = k.split("_").map(Number); boxes.set(k, [la, lo, la + TILE_LAT, lo + TILE_LON]); }
      const peaks = [];
      if (canadaLate()) throw new Error("out of time");
      for (const [s, w, n, e] of boxes.values()) {
        if (canadaLate()) throw new Error("out of time");
        const json = await overpass(`[out:json][timeout:180][bbox:${s},${w},${n},${e}];node["natural"~"^(peak|volcano)$"]["name"];out;`, { tries: 2 });
        for (const el of json.elements || []) peaks.push({ name: el.tags.name, lat: el.lat, lon: el.lon });
      }
      log(`  ${peaks.length} named peaks in ${boxes.size} squares`);
      nameNearPeaks(routes, peaks);
    } catch (e) {
      log(`  Peaks failed: ${e.message}; unnamed routes keep their last peak name`);
      const was = new Map(old.routes.filter((r) => r.near).map((r) => [r.id, r.near]));
      for (const r of routes) if (!r.name && !r.near && was.has(r.id)) r.near = was.get(r.id);
    }
  }
  return { routes, huts, starts, sources, osmPv: got.osm ? got.osm.osmPv : old.osmPv };
}
function writeCanada({ routes, huts, starts, sources, osmPv }) {
  const tiles = new Map();
  const add = (kind, x) => {
    const [la, lo] = firstPt(x), k = tileOf(la, lo);
    if (!tiles.has(k)) tiles.set(k, { routes: [], huts: [], starts: [] });
    tiles.get(k)[kind].push(x);
  };
  routes.forEach((r) => add("routes", r)); huts.forEach((h) => add("huts", h)); starts.forEach((s) => add("starts", s));
  // Start clean, so a square that's now empty doesn't stay on the site.
  if (existsSync(CANADA_DIR)) rmSync(CANADA_DIR, { recursive: true });
  mkdirSync(CANADA_DIR, { recursive: true });
  const index = {}, count = {};
  let bytes = 0;
  for (const [k, t] of [...tiles].sort()) {
    const body = JSON.stringify(t);
    writeFileSync(new URL(k + ".json", CANADA_DIR), body);
    bytes += body.length;
    // The real extent of what's in the square (lines can go past its edges), for loading it when the map shows any of it.
    let s = 90, w = 180, n = -90, e = -180;
    const ext = (la, lo) => { s = Math.min(s, la); n = Math.max(n, la); w = Math.min(w, lo); e = Math.max(e, lo); };
    t.routes.forEach((r) => r.g.forEach((part) => { for (let i = 0; i < part.length; i += 2) ext(part[i], part[i + 1]); }));
    [...t.huts, ...t.starts].forEach((h) => ext(h.lat, h.lon));
    index[k] = { r: t.routes.length, h: t.huts.length + t.starts.length, kb: Math.ceil(body.length / 1024), box: [s, w, n, e].map((v) => +v.toFixed(3)) };
    t.routes.forEach((r) => { const c = r.src + "/" + r.type; count[c] = (count[c] || 0) + 1; });
  }
  writeFileSync(new URL("index.json", CANADA_DIR), JSON.stringify({ builtAt, sources, osmPv, home: REGIONS, tile: [TILE_LAT, TILE_LON], tiles: index }));
  log(`data/ski-canada: ${routes.length} routes, ${huts.length} huts, ${starts.length} route starts in ${tiles.size} squares, ${(bytes / 1e6).toFixed(2)} MB`);
  log(`  ${Object.entries(count).sort().map(([k, v]) => `${k} ${v}`).join(", ")}`);
}

// ---------- Avalanche Canada forecasts ----------
async function getJson(url) {
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(60000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) { lastErr = e; log(`    ${url}: ${e.message}`); await sleep(5000 * (attempt + 1)); }
  }
  throw lastErr;
}
const text = (v) => String(v == null ? "" : typeof v === "object" ? v.display || v.value || "" : v)
  .replace(/<(br|\/p|\/li)\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"')
  .replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
const val = (v) => (v == null ? "" : typeof v === "object" ? String(v.value ?? v.display ?? "") : String(v));
// "considerable", "3", "3 - Considerable", {value: "considerable"}... -> 0 (no rating) to 5. Whole words only, so a word
// that only holds one ("below") is never read as a level; a known no-level word ("earlyseason") is never a level.
const LEVELS = { low: 1, moderate: 2, considerable: 3, high: 4, extreme: 5 };
// Avalanche Canada's words for a band with no level, as the kinds the app shows in words (ski-terrain.js noWord: Early
// season, No forecast...); "norating" and any word not known: "No rating". Same as winter.js AC_NO.
const NO_KIND = { norating: "", earlyseason: "early", noforecast: "nofc", spring: "spring", offseason: "off" };
const word = (r) => val(r && typeof r === "object" && r.rating ? r.rating : r).toLowerCase().replace(/[^a-z]/g, "");
function level(r) {
  if (r && typeof r === "object" && r.rating) r = r.rating;
  if (typeof NO_KIND[word(r)] === "string") return 0;
  const s = (val(r) + " " + (r && typeof r === "object" ? r.display || "" : "")).toLowerCase();
  const n = s.match(/\b[1-5]\b/);
  if (n) return +n[0];
  for (const [k, v] of Object.entries(LEVELS)) if (new RegExp(`\\b${k}\\b`).test(s)) return v;
  return 0;
}
// A day's bands with no level, by kind: { no: { tln: "early" } }, or nothing ("No rating" needs none).
const noKinds = (rt) => { const o = {}; for (const b of ["alp", "tln", "btl"]) { const k = NO_KIND[word(rt[b])]; if (typeof k === "string" && k && !level(rt[b])) o[b] = k; } return Object.keys(o).length ? { no: o } : {}; };
// Below treeline first: "btl" also holds "tl", which used to read it as treeline (below-treeline problems were dropped).
const BAND = (s) => { s = val(s).toLowerCase(); return /btl|below/.test(s) ? "btl" : /alp/.test(s) ? "alp" : /tln|treeline|tl/.test(s) ? "tln" : ""; };
const ASPECTS = ["n", "ne", "e", "se", "s", "sw", "w", "nw"];
const ASPECT = (s) => { s = val(s).toLowerCase().replace(/[^a-z]/g, ""); const short = { north: "n", northeast: "ne", east: "e", southeast: "se", south: "s", southwest: "sw", west: "w", northwest: "nw" }[s] || s; return ASPECTS.includes(short) ? short : ""; };

// Out of season Avalanche Canada publishes one bulletin for the whole province, titled with every area's name.
// A forecast that lists many areas in its title: a Parks Canada park's regions (Banff-East Side 93N-Field-Kootenay-...)
// read as the park's name, and Avalanche Canada's early season bulletin (its ratings say "earlyseason") as that. Any
// other title stays whole, however many areas it lists: Avalanche Canada's regrouped BC areas can list 13 (2026-11-26),
// and were read as the early season bulletin. Same as winter.js acName().
const PARKS = { "parks-byk": "Banff, Yoho and Kootenay", "parks-jasper": "Jasper", "parks-glacier": "Glacier", "parks-waterton": "Waterton" };
// The early season bulletin: no level on any day, and its ratings or title say early season (a bulletin that rates some
// bands and says "Early season" for the others isn't it, Banff 2026-11-27). Same as winter.js acEarly().
const isEarlyP = (p) => { const r = p?.report || p || {}, ds = r.dangerRatings || [];
  return !ds.some((d) => ["alp", "tln", "btl"].some((b) => level((d.ratings || d)[b]))) && (ds.some((d) => /early\s*season/i.test(JSON.stringify(d.ratings || d))) || /early\s*season/i.test(text(r.title))); };
const shortTitle = (t, p) => (t.split("-").length <= 8 ? t : PARKS[val(p?.owner?.value)]
  || (isEarlyP(p) && (val(p?.owner?.value) === "avalanche-canada" || !p?.owner) ? "Avalanche Canada early season bulletin" : t));
// Each day's date: Avalanche Canada gives a time in UTC and the day's name. BC's and Parks Canada's bulletins are issued
// at 4 PM Pacific (00:00 UTC), so their UTC date is the next day ("2026-01-16T00:00:00Z", "Thursday" is Thursday
// January 15): the date within a day of it that falls on the named day. Same as winter.js acDay().
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
function dayDate(iso, label) {
  iso = String(iso || "").slice(0, 10);
  const w = String(label || "").trim().toLowerCase().match(/^[a-z]+/), wd = w ? WEEKDAYS.indexOf(w[0]) : -1;
  if (wd < 0 || !/^\d{4}-\d\d-\d\d$/.test(iso)) return iso;
  for (const k of [0, -1, 1]) { const t = new Date(iso + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + k); if (t.getUTCDay() === wd) return t.toISOString().slice(0, 10); }
  return iso;
}
// Where a problem is, pair by pair ("n_alp": aspectElevations), kept as { ae } only when it isn't every aspect at every
// elevation (Skiing bug hunt 2026-12-10, C6). Same as winter.js acPairs().
const pairs = (v, aspects, elevations) => {
  const raw = (Array.isArray(v) ? v : []).map((x) => { const [a, b] = val(x).split("_"); return ASPECT(a) && BAND(b) ? `${ASPECT(a)}_${BAND(b)}` : ""; });
  if (raw.includes("")) return {}; // a pair we can't read: every aspect at every elevation, never fewer
  const ae = [...new Set(raw)];
  return ae.length && (ae.length !== aspects.length * elevations.length || ae.some((x) => !aspects.includes(x.split("_")[0]) || !elevations.includes(x.split("_")[1]))) ? { ae } : {};
};
function normalizeForecast(p) {
  const r = p.report || p;
  const days = (r.dangerRatings || []).map((d) => {
    const rt = d.ratings || d, label = text(d.date?.display || d.date);
    return { date: dayDate(val(d.date).slice(0, 10) || val(d.date?.value).slice(0, 10), label), label, alp: level(rt.alp), tln: level(rt.tln), btl: level(rt.btl), ...noKinds(rt) };
  });
  const problems = (r.problems || []).map((pr) => {
    const d = pr.data || pr;
    const size = d.expectedSize ? [d.expectedSize.min, d.expectedSize.max].filter((x) => x != null).join("-") : "";
    const aspects = [...new Set((d.aspects || []).map(ASPECT).filter(Boolean))], elevations = ((s) => ["alp", "tln", "btl"].filter((b) => s.has(b)))(new Set((d.elevations || []).map(BAND)));
    return {
      type: text(pr.type) || text(pr.name), aspects, elevations, ...pairs(d.aspectElevations, aspects, elevations), likelihood: text(d.likelihood), size,
      comment: text(pr.comment).slice(0, 1200),
    };
  });
  const summaries = Object.fromEntries((r.summaries || []).map((s) => [val(s.type).toLowerCase(), text(s.content).slice(0, 1500)]));
  return {
    id: p.id || r.id || "", title: shortTitle(text(r.title) || text(p.area?.name), p), url: p.url || (p.slug ? `https://avalanche.ca/forecasts/${p.slug}` : "https://avalanche.ca/map"),
    owner: text(p.owner) || "Avalanche Canada", issued: val(r.dateIssued), validUntil: val(r.validUntil), forecaster: text(r.forecaster),
    highlights: text(r.highlights).slice(0, 1500), confidence: text(r.confidence?.rating), summaries,
    advice: (r.terrainAndTravelAdvice || []).map(text).filter(Boolean).slice(0, 8),
    days, problems,
    // Avalanche Canada's early season bulletin: its ratings say "earlyseason" (no danger level), as winter.js acForecast().
    early: isEarlyP(p),
  };
}
// The API sometimes gives an area's id as its name.
const areaName = (v) => { const s = text(v); return /^[0-9a-f]{24,}$/i.test(s) ? "" : s; };
// Area outlines: GeoJSON (Multi)Polygons -> rings of [lat, lon, ...] simplified to ~25 m (~600 m outside the region).
// 25 m since the Skiing bug hunt 2026-12-10 (C4; was 150 m: up to 150 m of ground beside an area line was painted with
// the neighbour's rating). Must stay the same number as winter.js acSimplify(), which says what it costs (the file
// goes from 156 to 182 KB, 47.5 to 55.2 KB as sent; painting is no slower).
function areaRings(geom, tol = 25) {
  const polys = geom?.type === "MultiPolygon" ? geom.coordinates : geom?.type === "Polygon" ? [geom.coordinates] : [];
  return polys.map((poly) => flat(poly[0].map(([x, y]) => ({ lat: y, lon: x })), tol)).filter((r) => r.length >= 8);
}
const touches = (rings) => rings.some((r) => { for (let i = 0; i < r.length; i += 2) if (REGIONS.some((b) => r[i] >= b[0] && r[i] <= b[2] && r[i + 1] >= b[1] && r[i + 1] <= b[3])) return true; return false; });
const boxRing = ([w, s, e, n]) => [s, w, s, e, n, e, n, w, s, w].map(round);

async function buildAvalanche() {
  log("Avalanche Canada forecasts");
  const products = [];
  // Whether the full list was read, and how many areas it forecasts (scripts/avy-saved-check.mjs: without it, only the
  // points below are read, and the file must not be saved with the other areas left nameless and blank).
  const list = { ok: false, ids: new Set() };
  try {
    const all = await getJson(`${AVCAN}/forecasts/en/products`);
    const got = Array.isArray(all) ? all : all.products || all.data;
    if (!Array.isArray(got)) throw new Error(`not a list (${JSON.stringify(all).slice(0, 200)})`);
    log(`  ${got.length} products; first keys: ${Object.keys(got[0] || {}).join(", ")}; report keys: ${Object.keys(got[0]?.report || {}).join(", ")}`);
    products.push(...got);
    list.ok = true;
    // The areas it gives a bulletin with danger days for (the ones that must reach the file).
    for (const p of got) if (p && p.area?.id != null && ((p.report || p).dangerRatings || []).length && /forecast/.test(val(p.type).toLowerCase() || "forecast")) list.ids.add(String(p.area.id));
  } catch (e) { log(`  products list failed: ${e.message}`); }
  // Also ask by point (one per riding zone), which works even if the list format changes.
  for (const z of ZONES) {
    const lat = ((z.box[0] + z.box[2]) / 2).toFixed(3), lon = ((z.box[1] + z.box[3]) / 2).toFixed(3);
    try {
      const p = await getJson(`${AVCAN}/forecasts/en/products/point?lat=${lat}&long=${lon}`);
      if (p && (p.report || p.id)) { products.push(Object.assign(p, { _point: true })); log(`  ${z.name}: ${text(p.report?.title).slice(0, 80) || p.area?.id} (${val(p.type)})`); }
      else log(`  ${z.name}: nothing (${JSON.stringify(p).slice(0, 200)})`);
    } catch (e) { log(`  ${z.name}: point forecast failed (${e.message})`); }
  }
  const sample = products.find((p) => p._point && p.report) || products[0];
  if (sample) log(`  sample (${text(sample.report?.title).slice(0, 80)}): dangerRatings[0] ${JSON.stringify(sample.report?.dangerRatings?.[0] || null).slice(0, 900)}; problems[0] ${JSON.stringify(sample.report?.problems?.[0] || null).slice(0, 900)}; message ${JSON.stringify(sample.report?.message || "").slice(0, 300)}`);

  let areas = [], areasOk = false;
  try {
    const fc = await getJson(`${AVCAN}/forecasts/en/areas`);
    const feats = fc.features || [];
    log(`  ${feats.length} forecast areas; first: id ${feats[0]?.id}, properties ${JSON.stringify(feats[0]?.properties || {}).slice(0, 300)}`);
    // Every area in Canada (the Chic-Chocs, Newfoundland, Jasper...), so Skiing anywhere shows its own forecast, not
    // the nearest home region's; outlines away from the home region are kept coarser to keep the file small.
    areas = feats.map((f) => { const rings = areaRings(f.geometry); return { id: String(f.id ?? f.properties?.id ?? ""), name: text(f.properties?.name), rings: touches(rings) ? rings : areaRings(f.geometry, 600) }; }).filter((a) => a.rings.length);
    areasOk = areas.length > 0;
  } catch (e) { log(`  areas failed: ${e.message}`); }

  // Join forecasts to the area outlines (by area id).
  const byArea = new Map();
  for (const p of products) {
    if (!p || !(p.report || p.dangerRatings)) continue;
    const t = val(p.type).toLowerCase();
    if (t && !/forecast/.test(t)) continue;   // skip special public avalanche warnings etc. as areas
    const aid = String(p.area?.id ?? "");
    if (!byArea.has(aid)) byArea.set(aid, { p, aid });
  }
  const out = [];
  for (const a of areas) {
    const hit = byArea.get(a.id);
    out.push({ id: a.id, name: areaName(a.name) || areaName(hit?.p.area?.name) || shortTitle(text(hit?.p.report?.title), hit?.p), rings: a.rings, forecast: hit ? normalizeForecast(hit.p) : null });
    if (hit) byArea.delete(a.id);
  }
  // Forecasts whose outline we didn't get: use their bounding box.
  for (const { p, aid } of byArea.values()) {
    const bb = p.area?.bbox;
    const rings = Array.isArray(bb) && bb.length === 4 ? [boxRing(bb)] : [];
    if (!rings.length && !p._point && areasOk) continue;   // outlines not read: kept, to go on the last file's outline (avyMerge)
    out.push({ id: aid, name: areaName(p.area?.name) || shortTitle(text(p.report?.title), p), rings, forecast: normalizeForecast(p) });
  }
  for (let i = out.length - 1; i >= 0; i--) if (!out[i].rings.length && !out[i].forecast?.days.length) out.splice(i, 1);   // nothing to draw
  const withForecast = out.filter((a) => a.forecast && a.forecast.days.length);
  log(`  ${out.length} areas in the region, ${withForecast.length} with a forecast:`);
  out.forEach((a) => log(`    ${a.name || a.id}: ${a.rings.length} outline(s); ${a.forecast ? `${a.forecast.days.length} days ${JSON.stringify(a.forecast.days)}, ${a.forecast.problems.length} problems ${JSON.stringify(a.forecast.problems.map((p) => [p.type, p.aspects.join(""), p.elevations.join("")]))}` : "no forecast"}`));
  return { areas: out, products: products.length, list: { ...list, areasOk } };
}

// ---------- snowmobile club grooming reports ----------
const htmlText = (h) => h
  .replace(/<(script|style|noscript|svg|nav|footer|header|form|iframe)\b[\s\S]*?<\/\1>/gi, " ")
  .replace(/<!--[\s\S]*?-->/g, " ")
  .replace(/<(br|\/p|\/li|\/h\d|\/tr|\/div|\/td)\b[^>]*>/gi, "\n").replace(/<li\b[^>]*>/gi, "\n• ").replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#0?39;|&rsquo;|&lsquo;/g, "'").replace(/&quot;|&ldquo;|&rdquo;/g, '"')
  .replace(/&ndash;|&mdash;/g, "-").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
  .replace(/[ \t\r\f\v]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{2,}/g, "\n").trim();
const MONTHS = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const DATE_RE = new RegExp(`\\b(?:(?:${MONTHS})\\.? \\d{1,2}(?:st|nd|rd|th)?,? \\d{4}|\\d{1,2}(?:st|nd|rd|th)? (?:${MONTHS}),? \\d{4}|\\d{4}-\\d{2}-\\d{2}|(?:${MONTHS})\\.? \\d{1,2}(?:st|nd|rd|th)?)\\b`, "i");
// The report part of a page: from the club's "start" words (or the first mention of grooming) to its "end" words.
function reportPart(text, r) {
  let i = -1;
  if (r.start) { const m = new RegExp(r.start, "i").exec(text); if (m) i = m.index; }
  if (i < 0) { const m = /groom|trail (conditions|report)|snow report/i.exec(text); if (m) i = Math.max(0, text.lastIndexOf("\n", m.index)); }
  if (i < 0) return "";
  let part = text.slice(i);
  if (r.end) { const m = new RegExp(r.end, "i").exec(part.slice(20)); if (m) part = part.slice(0, m.index + 20); }
  return part.slice(0, r.max || 1500).trim();
}
// robots.txt: is this path allowed for every robot ("User-agent: *")?
const robotsCache = new Map();
async function robotsOk(url) {
  const u = new URL(url);
  if (!robotsCache.has(u.origin)) {
    let rules = [];
    try {
      const res = await fetch(u.origin + "/robots.txt", { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20000) });
      if (res.ok) {
        let mine = false;
        for (const line of (await res.text()).split(/\r?\n/)) {
          const [k, ...v] = line.replace(/#.*/, "").split(":"), val = v.join(":").trim();
          if (/^user-agent$/i.test(k.trim())) mine = val === "*";
          else if (mine && /^(dis)?allow$/i.test(k.trim()) && val) rules.push({ allow: /^allow$/i.test(k.trim()), path: val });
        }
      }
    } catch {}
    robotsCache.set(u.origin, rules);
  }
  const path = u.pathname + u.search;
  const hit = robotsCache.get(u.origin).filter((r) => path.startsWith(r.path.replace(/\*$/, ""))).sort((a, b) => b.path.length - a.path.length)[0];
  return !hit || hit.allow;
}
// Test runs (PROBE=1): what's on a club's pages, to find a report the job could read.
async function probe(url) {
  try {
    const ok = await robotsOk(url);
    const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(30000) });
    const body = await res.text();
    const hits = [...body.matchAll(/groom|trail (?:conditions|report)|last updated/gi)].slice(0, 4).map((m) => JSON.stringify(body.slice(Math.max(0, m.index - 100), m.index + 160).replace(/\s+/g, " ")));
    const links = [...new Set([...body.matchAll(/href="([^"#]+)"[^>]*>([^<]{0,60})</gi)].filter((m) => /groom|map|trail|condition|report/i.test(m[1] + m[2])).map((m) => `${m[2].trim()} -> ${m[1]}`))].slice(0, 15);
    log(`    probe ${url}: links ${JSON.stringify(links)}`);
    log(`    probe ${url}: HTTP ${res.status}, ${body.length} bytes, robots ${ok ? "ok" : "DISALLOWED"}, ${hits.length ? "mentions: " + hits.join(" | ") : "no grooming mentions"}; text: ${JSON.stringify(htmlText(body).slice(0, 600))}`);
  } catch (e) { log(`    probe ${url}: ${e.message}`); }
}
// A club page laid out by trail (r.layout "zones": Powder Mountain's sledwhistler.com since its new site, 2026-12): the
// club's "Today" line, open trails, km groomed in 24 h, last groomed, and each zone with its trails (distance, status,
// last groomed), as the club gives them (live from its groomers' reports on SledPulse). One line per text piece.
function zonesReport(body) {
  // Each trail row is an <li> (name, distance, status, last groomed): a "\u0001" line marks where one starts and "\u0002" where
  // a list ends, so a row with an empty cell still reads right.
  const L = body.replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, " ").replace(/<li\b[^>]*>/gi, "\n\u0001\n").replace(/<\/ul>/gi, "\n\u0002\n")
    .replace(/<[^>]+>/g, "\n").replace(/&nbsp;/g, " ").replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&")
    .split("\n").map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean);
  const after = (k, n = 1, from = 0) => { const i = L.indexOf(k, from); return i < 0 ? "" : L[i + n] || ""; };
  const num = (x) => (/^-?[\d.]+$/.test(x) ? +x : null);
  const start = L.indexOf("Zone by zone");
  const out = { today: after("Today:"), open: num(after("Open trails")), total: num((after("Open trails", 2).match(/of (\d+)/) || [])[1] || ""),
    groomed24km: num(after("Groomed, 24 h")), last: "", zones: [] };
  // "Last groomed": the top box ("--" when none), else the line under the trail list's title (before any table head).
  for (const v of [after("Last groomed"), start < 0 ? "" : after("Last groomed", 1, start)]) if (v && v !== "--" && v !== "\u0001" && v !== "Trail" && !out.last) out.last = v;
  // Zones: a name, then "<n>", "trail(s)", "·", "<km>", "km", "·", "<a> of <b> open", then the table head and its rows.
  for (let i = Math.max(0, start); i < L.length - 8; i++) {
    if (!/^trails?$/.test(L[i + 2]) || !/^\d+$/.test(L[i + 1])) continue;
    const m = /^(\d+) of (\d+) open$/.exec(L[i + 7] || "");
    if (!m) continue;
    const z = { n: L[i], km: num(L[i + 4]), open: +m[1], total: +m[2], trails: [] };
    let j = i + 8;
    while (j < L.length && L[j] !== "\u0001" && L[j] !== "\u0002") j++;
    while (L[j] === "\u0001") {
      const c = [];
      for (j++; j < L.length && L[j] !== "\u0001" && L[j] !== "\u0002"; j++) c.push(L[j]);
      const k = c.findIndex((x, q) => q > 0 && num(x) != null && c[q + 1] === "km");
      if (c[0]) z.trails.push({ n: c[0], km: k > 0 ? num(c[k]) : null, st: (k > 0 ? c[k + 2] : c[1]) || "", last: (k > 0 ? c[k + 3] : c[2]) || "" });
    }
    out.zones.push(z);
    i = j;
  }
  if (!out.zones.length && out.open == null) return null;
  const lines = [out.today && `Today: ${out.today}`, out.open != null && `Open trails: ${out.open}${out.total != null ? ` of ${out.total}` : ""}`,
    out.groomed24km != null && `Groomed in the last 24 h: ${out.groomed24km} km`, `Last groomed: ${out.last || "not given"}`,
    ...out.zones.map((z) => `${z.n}: ${z.open} of ${z.total} trails open${z.km != null ? ` (${z.km} km)` : ""}`)].filter(Boolean);
  return { z: out, text: lines.join("\n") };
}
async function buildGrooming() {
  const list = readJson("snowmobile-clubs.json")?.clubs || [];
  const old = readJson("grooming.json")?.reports || {};
  log(`Snowmobile club grooming reports (${list.length} clubs)`);
  const reports = {};
  for (const c of list) {
    const r = c.report || {};
    if (!r.auto || !r.url) {
      log(`  ${c.name}: not read automatically (${r.url || "no report link"})`);
      if (process.env.PROBE) for (const u of c.check || []) await probe(u);
      continue;
    }
    const prev = old[c.id] || {};
    if (process.env.PROBE) for (const u of [r.url, ...(c.check || [])].filter(Boolean)) await probe(u);
    try {
      if (!(await robotsOk(r.url))) throw new Error("the page's robots.txt asks robots not to read it");
      const res = await fetch(r.url, { headers: { "User-Agent": UA, Accept: "text/html,application/json,*/*" }, signal: AbortSignal.timeout(60000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = await res.text();
      const zr = r.layout === "zones" ? zonesReport(body) : null;
      if (r.layout === "zones" && !zr) throw new Error(`the club's trail table wasn't found on the page (${body.length} bytes)`);
      const part = zr ? zr.text : reportPart(htmlText(body), r);
      if (!part) throw new Error(`no grooming report found on the page (${body.length} bytes)`);
      const date = zr ? "" : (part.match(DATE_RE) || [])[0] || "";
      reports[c.id] = { url: r.url, fetchedAt: builtAt, text: part, date, changedAt: prev.text === part ? prev.changedAt || builtAt : builtAt, ...(zr ? { z: zr.z } : {}) };
      log(`  ${c.name}: ${part.length} characters${date ? `, dated ${date}` : ""}: ${JSON.stringify(part.slice(0, 200))}`);
    } catch (e) {
      log(`  ${c.name}: ${e.message}${prev.text ? "; keeping the last report" : ""}`);
      if (prev.text) reports[c.id] = { ...prev, error: e.message.slice(0, 200) };
    }
    await sleep(1500);
  }
  return reports;
}

// ---------- Mountain Information Network (Avalanche Canada) ----------
// Riders' own reports of avalanches, snowpack and conditions, public on avalanche.ca. The last 14 days in the region,
// so a ski route's details can list the avalanche activity reported near it. The API isn't documented in detail,
// so the fields are read loosely and the first report's shape is logged. Since the 2026-27 season they're Avalanche
// Canada's trip reports (/min/submissions, see tripAvalanche), which also serves the older reports.
const MIN_APIS = process.env.MIN_API ? [process.env.MIN_API] : ["https://avcan-services-api.prod.avalanche.ca", AVCAN];
const MIN_DAYS = 14;
const num = (v) => (v == null || v === "" ? NaN : +v);
function minLatLon(s) {
  const l = s.latlng || s.location || s.lnglat || s.geometry || s.point || {};
  if (Array.isArray(s.latlng) && s.latlng.length >= 2) return [num(s.latlng[0]), num(s.latlng[1])];
  if (Array.isArray(s.lnglat) && s.lnglat.length >= 2) return [num(s.lnglat[1]), num(s.lnglat[0])];
  if (Array.isArray(l.coordinates)) return [num(l.coordinates[1]), num(l.coordinates[0])];
  const lat = num(l.latitude ?? l.lat ?? s.latitude ?? s.lat), lon = num(l.longitude ?? l.lng ?? l.lon ?? s.longitude ?? s.lng ?? s.lon);
  return [lat, lon];
}
// Each report's observations, as { type: object } (old API: obs: [{ obtype, ob }]; newer: observations: { quick: {...}, ... }).
function minObs(s) {
  const out = {};
  if (Array.isArray(s.obs)) for (const o of s.obs) out[String(o.obtype || o.type || "").toLowerCase()] = o.ob || o;
  const o = s.observations || s.obs;
  if (o && !Array.isArray(o) && typeof o === "object") for (const [k, v] of Object.entries(o)) if (v) out[k.toLowerCase()] = v;
  for (const t of s.obtypes || s.types || []) if (!out[String(t).toLowerCase()]) out[String(t).toLowerCase()] = {};
  return out;
}
// The free-text comments anywhere in a report's observations.
const flatText = (o, depth = 0) => (!o || typeof o !== "object" || depth > 3 ? []
  : Object.entries(o).flatMap(([k, v]) => (typeof v === "string" && /comment|description|narrative|summary/i.test(k) ? [v] : flatText(v, depth + 1))));
function minAvalanche(obs) {
  const a = obs.avalanche, q = obs.quick || {};
  // The submissions list gives only how many of each kind of observation a report has ({ avalanche: 1, quick: 1 }).
  if (typeof a === "number" || typeof obs.incident === "number") {
    if (obs.incident > 0) return { seen: true, what: "avalanche incident" };
    return a > 0 ? { seen: true, what: "avalanche observation" } : null;
  }
  if (a && Object.keys(a).length) {
    const n = val(a.avalancheNumber || a.number), size = val(a.avalancheSize || a.size);
    return { seen: true, what: [n, n === "1" ? "avalanche" : "avalanches", size && `size ${size}`].filter(Boolean).join(" "),
      trigger: val(a.triggerType || a.trigger), aspect: [].concat(a.startZoneAspect || a.aspect || []).map(val).join(" ") };
  }
  if (obs.incident && Object.keys(obs.incident).length) return { seen: true, what: "avalanche incident" };
  const ac = q.avalancheConditions || {};
  const signs = [ac.slab && "recent slab avalanches", ac.sound && "whumpfing or shooting cracks", ac.snow && "30 cm or more of new snow or wind loading", ac.temp && "rapid warming"].filter(Boolean);
  return signs.length ? { seen: !!ac.slab, what: ac.slab ? "recent slab avalanches seen" : "", signs } : null;
}
// Avalanche Canada's trip reports (the Mountain Information Network since the 2026-27 season: /min/submissions, data
// schema 3): { submissionID, date (the trip's day), location, sawAvalanche, caught, avalanches: [{ startedBy, aspect,
// elevation, size }], instability: [...], comments }. The old list (/min/en/submissions) has had none since: on
// 2026-11-27 it gave 0 reports for the last 14 days while this one gave 52, 6 with avalanches, and the app said "None
// near here". The signs in Avalanche Canada's own words (its trip report form).
const TRIP_SIGNS = {   // wording-ok: Avalanche Canada's labels, shown as theirs
  newSnow: "30 cm or more of new snow in past 24 hours", windLoading: "substantial wind loading", whumpfing: "whumpfing",
  shootingCracks: "shooting cracks", warming: "critical warming from sun, warm air temperature, or rain",
};
const TRIP_BANDS = { alpine: "alpine", treeline: "treeline", belowTreeline: "below treeline", btl: "below treeline", tln: "treeline", alp: "alpine" };
// A trip report by its schema: /min/submissions also serves the older reports (data_1.x: observations, datetime).
const isTrip = (s) => !!s && (/^data_[3-9]/.test(s.schemaVersions?.dataSchemaId || "") || (!s.observations && !s.obs && s.sawAvalanche != null));
function tripAvalanche(s) {
  const avs = (Array.isArray(s.avalanches) ? s.avalanches : []).filter((a) => a && typeof a === "object");
  const seen = s.sawAvalanche === "yes" || avs.length > 0;
  const signs = [...new Set((Array.isArray(s.instability) ? s.instability : []).map((k) => TRIP_SIGNS[k]).filter(Boolean))];
  if (!seen && !signs.length) return null;
  const sizes = avs.map((a) => parseFloat(val(a.size))).filter((x) => x > 0), lo = Math.min(...sizes), hi = Math.max(...sizes);
  const uniq = (f) => [...new Set(avs.flatMap((a) => [].concat(a[f] ?? []).map(val)).filter(Boolean))];
  const what = !seen ? "" : `${avs.length ? `${avs.length} ${avs.length === 1 ? "avalanche" : "avalanches"}` : "avalanche seen"}${sizes.length ? ` size ${lo === hi ? hi : `${lo}-${hi}`}` : ""}${s.caught === "yes" ? ", someone caught" : ""}`;
  return { seen, what, signs, trigger: uniq("startedBy").join(", "), aspect: uniq("aspect").map((x) => x.toUpperCase()).filter((x) => /^(N|NE|E|SE|S|SW|W|NW)$/.test(x)).join(" "),
    band: uniq("elevation").map((x) => TRIP_BANDS[x] || "").filter(Boolean).join(", ") };
}
// The day a report is about: a trip report's own day (YYYY-MM-DD) at noon, local time where it's read, so "yesterday"
// and "2 days ago" count from the trip's day, not from midnight UTC.
const tripDate = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(val(s.date)) ? `${val(s.date)}T12:00:00` : val(s.submissionDatetime || s.date));
// The list of reports: the answer itself, or the first array of objects inside it (items, items.data, results...).
function findList(json, depth = 0) {
  if (Array.isArray(json)) return json.length === 0 || typeof json[0] === "object" ? json : null;
  if (!json || typeof json !== "object" || depth > 2) return null;
  for (const k of ["items", "submissions", "data", "results", "features"]) { const l = findList(json[k], depth + 1); if (l) return l; }
  for (const v of Object.values(json)) { const l = findList(v, depth + 1); if (l && l.length) return l; }
  return null;
}
async function buildMin() {
  log("Mountain Information Network reports");
  const to = new Date(), from = new Date(to - MIN_DAYS * 86400e3), d = (x) => x.toISOString().slice(0, 10), span = `fromdate=${d(from)}&todate=${d(to)}`;
  let lastErr;
  // The first list one of these answers with (each API in turn). Logged without the rider's name or account id: the
  // job's log is public.
  const safe = (x) => (x && typeof x === "object" ? Object.fromEntries(Object.entries(x).filter(([k]) => !/^user|email/i.test(k))) : x);
  const firstList = async (paths) => {
    for (const base of MIN_APIS) for (const path of paths) {
      try {
        const json = await getJson(base + path), list = findList(json);
        if (list) { log(`  ${base}${path}: ${list.length} reports; first: ${JSON.stringify(safe(list[0]) || null).slice(0, 1500)}`); return list; }
        log(`  ${base}${path}: no list of reports in the answer; keys ${JSON.stringify(Object.keys(json || {}))}`);
      } catch (e) { lastErr = e; }
    }
    return null;
  };
  // Trip reports and the older reports both come from /min/submissions (the old /min/en/submissions list has the older
  // ones only, so it's not read: it answers an empty list this season, which would wipe the file when this one fails).
  const list = await firstList([`/min/submissions?${span}`]);
  if (!list) throw lastErr || new Error("no answer");
  const out = [], ids = new Set(), t0 = +from - 86400e3, t1 = +to + 86400e3;
  // When a report was sent and the day it's about, for the window (a report sent in March with its day typed as
  // 2026-11-28 isn't one of the last 14 days).
  const when = (x) => Date.parse(String(x || "").replace(/T12:00:00$/, "T12:00:00Z"));
  for (const s of list) {
    const [lat, lon] = minLatLon(s);
    if (!isFinite(lat) || !isFinite(lon) || !REGIONS.some((b) => lat >= b[0] - 0.2 && lat <= b[2] + 0.2 && lon >= b[1] - 0.3 && lon <= b[3] + 0.3)) continue;
    const trip = isTrip(s), obs = trip ? {} : minObs(s), id = String(s.submissionID || s.subid || s.id || s.submissionId || "");
    if (id && ids.has(id)) continue;
    const date = trip ? tripDate(s) : val(s.datetime || s.dateTime || s.date || s.observationDate || s.createdAt || "");
    const sent = when(s.submissionDatetime), at = when(date);
    if ((isFinite(sent) && sent < t0) || (isFinite(at) && (at < t0 || at > t1))) continue;
    if (id) ids.add(id);
    // Trip comments are plain text (a "<30 cm ... >1 m" isn't a tag); the older reports' may hold HTML.
    const comments = (trip ? [String(s.comments || "").replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim()] : [...new Set(flatText(obs).map((t) => text(t)).filter(Boolean))]).join(" ").slice(0, 400);
    out.push({
      id, lat: round(lat), lon: round(lon), date,
      title: text(s.title || s.locationName || s.location?.name || "").slice(0, 120), types: trip ? [].concat(s.activities || []).map(val).filter(Boolean) : Object.keys(obs).filter(Boolean),
      av: trip ? tripAvalanche(s) : minAvalanche(obs), text: comments,
    });
  }
  out.sort((a, b) => (b.date > a.date ? 1 : -1));
  log(`  ${out.length} reports in the region, ${out.filter((r) => r.av?.seen).length} with avalanches seen`);
  return out;
}

// ---------- write ----------
if (!existsSync(DATA)) mkdirSync(DATA);
const builtAt = new Date().toISOString().slice(0, 19) + "Z";
let failed = 0;

if (runs("ski")) {
  const old = readJson("ski.json") || {};
  let osm = null, bc = null, c2c = null;
  try { osm = await buildOsm(); } catch (e) { failed++; log(`  OpenStreetMap failed: ${e.message}; keeping the last data`); }
  try { bc = await buildBc(); } catch (e) { failed++; log(`  DataBC failed: ${e.message}; keeping the last data`); }
  try { c2c = await buildC2c(); } catch (e) { failed++; log(`  camptocamp failed: ${e.message}; keeping the last data`); }
  const oldOf = (src) => (old.routes || []).filter((r) => r.src === src);
  // Routes gone on the ground that OpenStreetMap still has (data/ski-gone.json, hand-kept): never written back.
  const goneIds = new Set(((readJson("ski-gone.json") || {}).routes || []).map((g) => g.id));
  const routes = [...(osm ? osm.routes : oldOf("osm")), ...(bc || oldOf("bc")), ...(c2c ? c2c.routes : oldOf("c2c"))].filter((r) => !goneIds.has(r.id));
  const starts = c2c ? c2c.starts : old.starts || [];
  const huts = osm ? osm.huts : old.huts || [];
  const parking = osm ? osm.parking : old.parking || [];
  // Peaks come from Overpass too: when it just failed for the routes, don't spend the run's time limit on it again.
  let peaksOk = false;
  if (osm) try { nameNearPeaks(routes, await buildPeaks()); peaksOk = true; } catch (e) { log(`  Peaks failed: ${e.message}`); }
  if (!peaksOk) {
    log("  unnamed routes keep their last peak name");
    const was = new Map((old.routes || []).filter((r) => r.near).map((r) => [r.id, r.near]));
    for (const r of routes) if (!r.name && !r.near && was.has(r.id)) r.near = was.get(r.id);
  }
  // Phones download and read all of ski.json when Skiing opens (5.3 MB, 2026-10-30), so a route keeps only the tags
  // its card shows (winter.js tagsHtml): not the difficulty, type and name it already has as its own fields, nor
  // DataBC's office fields (file numbers, map codes...), which no card shows. About a quarter of the file.
  for (const r of routes) if (r.tags) r.tags = slimTags(r);
  if (routes.length || huts.length) {
    writeFileSync(new URL("ski.json", DATA), JSON.stringify({
      builtAt: osm || bc || c2c ? builtAt : old.builtAt, regions: REGIONS,
      sources: { osm: osm ? builtAt : old.sources?.osm || "", bc: bc ? builtAt : old.sources?.bc || "", c2c: c2c ? builtAt : old.sources?.c2c || "" },
      routes, huts, starts, parking,
    }));
    log(`data/ski.json: ${routes.length} routes, ${huts.length} huts, ${parking.length} trailhead parking`);
    // The same routes in squares, which the site loads (scripts/ski-home.mjs).
    const home = writeHome(readJson("ski.json"), new URL("ski-home/", DATA));
    log(`data/ski-home: ${home.routes} routes in ${home.squares} squares, ${home.kb} KB`);
  }
}

// After the home region's ski.json, so a Parks Canada or Sépaq trail OpenStreetMap already has there isn't drawn twice.
if (runs("canada")) {
  try { writeCanada(await buildCanada(readJson("ski.json")?.routes)); }
  catch (e) { failed++; log(`All of Canada failed: ${e.message}; keeping the last data`); }
}

if (runs("avy")) {
  try {
    const { areas, products, list } = await buildAvalanche();
    const old = readJson("avalanche.json");
    // Nothing back at all (API down): keep the last file rather than saying there's no forecast.
    if (!areas.length && !products && old) throw new Error("no answer from Avalanche Canada");
    // Only part of Avalanche Canada read (2026-12-14: its list wasn't read, 15 of 24 areas saved blank): each area it
    // couldn't read keeps the last file's bulletin while that is in date, and its name (scripts/avy-saved-check.mjs).
    const merged = avyMerge(areas, list, old);   // list.areasOk: Avalanche Canada's outlines were read
    if (!list.ok) { failed++; log(`  ::warning::Avalanche Canada's forecast list wasn't read: only the riding zones' points were`); }
    if (merged.kept.length) log(`  ::warning::kept the last saved bulletin (still in date) for ${merged.kept.length} area(s) not read this time: ${merged.kept.join("; ")}`);
    if (merged.problems.length) { failed++; log(`  ::warning::${merged.problems.join("; ")}`); }
    areas.length = 0; areas.push(...merged.areas);
    // Japan (Skiing only; alex 2026-10-30, a winter trip to Hakuba and Hokkaido): the Japan Avalanche Network's bulletins.
    log("Japan Avalanche Network bulletins");
    let jan;
    try { jan = await buildJapanAvalanche({ log }); }
    catch (e) { log(`  Japan failed: ${e.message}`); jan = (old?.areas || []).filter((a) => /^jan-/.test(a.id)).map((a) => ({ ...a, forecast: null, local: undefined })); }
    // Niseko's own daily report (niseko.nadare.info) on the SW Hokkaido area, shown on cards inside its ring (read even
    // when JAN's site didn't answer).
    const sw = jan.find((a) => a.id === "jan-6"), nai = sw && await buildNisekoAvalanche({ log });
    if (nai) sw.local = nai;
    areas.push(...jan);
    writeFileSync(new URL("avalanche.json", DATA), JSON.stringify({
      builtAt, source: "Avalanche Canada (avalanche.ca)",
      season: areas.some((a) => a.forecast && a.forecast.days.length && !(a.forecast.validUntil && Date.parse(a.forecast.validUntil) < Date.now())) ? "on" : "off",
      areas: areas.length ? areas : old?.areas?.map((a) => ({ ...a, forecast: null })) || [],
    }));
    log(`data/avalanche.json written`);
  } catch (e) { failed++; log(`Avalanche forecast failed: ${e.message}; keeping the last data`); }
}
if (runs("avy")) {
  try {
    const reports = await buildMin();
    writeFileSync(new URL("avalanche-reports.json", DATA), JSON.stringify({ builtAt, days: MIN_DAYS, source: "Avalanche Canada Mountain Information Network", reports }));
    log(`data/avalanche-reports.json: ${reports.length} reports`);
  } catch (e) { failed++; log(`Mountain Information Network failed: ${e.message}; keeping the last data`); }
}
if (runs("groom")) {
  try {
    const reports = await buildGrooming();
    writeFileSync(new URL("grooming.json", DATA), JSON.stringify({ builtAt, reports }, null, 1));
    log(`data/grooming.json: ${Object.keys(reports).length} reports`);
  } catch (e) { failed++; log(`Grooming reports failed: ${e.message}; keeping the last data`); }
}
// After the grooming reports, so a slow read never holds them up (at most 6 minutes).
if (runs("avy")) {
  // Reports that mention crevasses, from last season on (scripts/crevasse-reports.mjs, glaciers.js pins).
  try {
    log("Crevasse reports");
    const c = await buildCrevasses({ getJson, findList, log, sleep, minLatLon, isTrip, minObs, flatText, text, val, apis: MIN_APIS }, readJson("crevasse-reports.json"));
    writeFileSync(new URL("crevasse-reports.json", DATA), JSON.stringify({ builtAt, source: "Avalanche Canada Mountain Information Network; ACMG Mountain Conditions Report", ...c }));
    log(`data/crevasse-reports.json: ${c.reports.length} reports`);
  } catch (e) { failed++; log(`Crevasse reports failed: ${e.message}; keeping the last data`); }
}
if (failed && process.env.STRICT) process.exit(1);
