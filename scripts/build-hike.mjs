// Weekly job (see .github/workflows/hike-trails.yml): the hiking trails of each home zone, for Hiking (hike.js).
// alex (2026-11-02, after Hiking went live): "where are the hiking trail?" Asked live, OpenStreetMap's trail server
// (Overpass) often takes minutes or refuses a phone's dozens of squares, so the panel sat on "Finding the hiking
// trails here…". The 31 home zones (Vancouver to Calgary) now come ready-made; the rest of Canada comes from the nightly
// Canada job (scripts/build-canada-hike.mjs -> ca/h/, the same rules), and hike.js asks Overpass only where neither loads.
//
// Writes data/hike-<zone>.json in hike.js's own format: { v: 1, builtAt, box, at, w: [{ id, t, g }], r: [{ id, n, t, m }] }
//  - w: hiking trails: named paths, footways and bridleways, named tracks called a trail ("Sentier…", "…Trail"), any
//    path or track with a hiking grade (sac_scale), and the
//    paths of hiking routes (route=hiking or foot). Paved, lit and sidewalk paths, foot=no and bike-park lines are left
//    out here already (the same rules as hike.js keepWay), t keeps a few tags, g the shape ([lat, lon], 5 decimals).
//  - r: the hiking routes, with their trail ids (m).
//  - bk: 1 on a trail the MTB map's data for the zone has as a bike trail (Call B, see markBikes below).
//  And data/hike-places-<zone>.json: { v: 1, builtAt, p: [[id, kind, lat, lon, name, extra]] }, the places a hiker
//  looks for: trailheads, parking, huts and shelters, campsites, viewpoints, peaks, waterfalls, drinking water and
//  toilets, and climbing crags (Hiking's own layers, alex 2026-11-02: "i want hiking to be as good as all the other sports"). Parking,
//  water, toilets and unnamed campsites only within 400 m of a hiking trail (not every lot in town); extra keeps a few
//  tags (ele, fee, capacity, operator, website, shelter type...).
//  The parks each trail is in (Hiking review upgrade 5, 2026-12-01): pk, the zone's parks ([name, operator] from
//  OpenStreetMap's park outlines, the same ones hike.js asks Overpass about live), and on each trail k, the indexes of the
//  parks its middle point is in ([] = in none). So a hike card's "Park and pass" needs no live map-server question, and
//  works with no signal. A zone whose parks couldn't be fetched has no pk: the card asks live, as before.
// Zones refreshed in the last FRESH_HOURS are skipped; a zone that fails keeps its last good file.
//
// Run: node scripts/build-hike.mjs   (Node 18 or newer, no packages; FORCE=1 refreshes every zone, ZONES=wh,sqm some)

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
// Places taken off the app by hand (hidden-places.js: Tom's Hut) are left out of the data too.
const hiddenPlace = createRequire(import.meta.url)("../hidden-places.js");

const root = new URL("../", import.meta.url);
const html = readFileSync(new URL("index.html", root), "utf8");
const DATA = new URL("data/", root);
const UA = "trail-finder hiking data (https://github.com/allduf/trail-finder)";
const OVERPASS = process.env.OVERPASS_URLS ? process.env.OVERPASS_URLS.split(",") : JSON.parse(readFileSync(new URL("./overpass-servers.json", import.meta.url), "utf8")); // the data jobs' own list (the app's backup server had no data, 2026-12-05)
const ZONES = [...html.matchAll(/\{ id: "(\w+)", name: "([^"]+)", box: \[([^\]]+)\] \}/g)].map((m) => ({ id: m[1], name: m[2], box: m[3].split(",").map(Number) }));
if (ZONES.length < 2) throw new Error("Couldn't read the zones from index.html");
const FRESH_HOURS = process.env.FORCE ? 0 : 6 * 24, MINUTES = +process.env.HIKE_MINUTES || 80;
const ONLY = process.env.ZONES ? process.env.ZONES.split(",") : null;
const started = Date.now(), outOfTime = () => Date.now() - started > MINUTES * 60e3;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
const readJson = (name) => { try { return JSON.parse(readFileSync(new URL(name, DATA), "utf8")); } catch { return null; } };

const RULES = 8;   // files built with older rules are rebuilt, however fresh (3: named tracks called a trail, as Quebec maps many hiking trails; 4: parks; 5: bike trails; 6: parks a whole zone lies in; 7: parks drawn as relations; 8: bk 2 on lift-served bike park trails)
const KEEP = ["name", "highway", "hiking", "sac_scale", "surface", "trail_visibility", "foot", "access", "bicycle", "mtb:scale", "mtb:scale:imba", "mtb:type", "footway", "lit", "operator", "website", "description", "incline", "ref", "seasonal", "informal", "wikimedia_commons", "image", "wikidata"];
const FOOT_OK = /^(yes|designated|permissive)$/;
// The same as keepWay in hike.js: what isn't a hike.
function keepWay(t, inRel) {
  if (/^(no|private)$/.test(t.foot || "")) return false;
  if (/^(no|private)$/.test(t.access || "") && !FOOT_OK.test(t.foot || "")) return false;
  if (/^(sidewalk|crossing|access_aisle|traffic_island)$/.test(t.footway || "")) return false;
  if (inRel || t.sac_scale) return true;
  if (/^(asphalt|concrete|paving_stones|paved|sett|concrete:plates|metal|unhewn_cobblestone|cobblestone)$/.test(t.surface || "")) return false;
  if (t.lit === "yes") return false;
  const bikeHeavy = +t["mtb:scale"] >= 3 || +t["mtb:scale:imba"] >= 3 || /downhill|freeride|bike ?park/i.test(t["mtb:type"] || "");
  if (bikeHeavy && !FOOT_OK.test(t.foot || "")) return false;
  return true;
}

// ---------- Overpass ----------
function query([s, w, n, e]) {
  const bb = [s, w, n, e].map((x) => x.toFixed(5)).join(",");
  return `[out:json][timeout:180];
(
  way["highway"~"^(path|footway|bridleway)$"]["name"](${bb});
  way["highway"~"^(path|footway|bridleway|track)$"]["sac_scale"](${bb});
  way["highway"="track"]["name"~"(^|[^a-z])(sentier|trail|portage)([^a-z]|$)",i](${bb});
)->.a;
rel["route"~"^(hiking|foot)$"](${bb})->.r;
way(r.r)["highway"](${bb})->.b;
(.a; .b;);
out tags geom qt;
.r out body qt;`;
}
async function overpass(q) {
  let lastErr;
  for (let attempt = 0; attempt < 6 && !outOfTime(); attempt++) {
    const url = OVERPASS[attempt % OVERPASS.length], host = new URL(url).host;
    try {
      const res = await fetch(url, { method: "POST", body: "data=" + encodeURIComponent(q), headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": UA }, signal: AbortSignal.timeout(240000) });
      if (res.ok) {
        const json = await res.json();
        if (json.remark && /error/i.test(json.remark)) throw Object.assign(new Error(`${host}: ${json.remark}`), { heavy: true });
        await sleep(2000);
        return json;
      }
      lastErr = new Error(`${host}: HTTP ${res.status}`);
      if (res.status !== 429 && res.status !== 504) throw lastErr;
    } catch (e) {
      if (e.heavy || /HTTP 4\d\d/.test(e.message) && !/HTTP 429/.test(e.message)) throw e;
      lastErr = e;
    }
    const wait = Math.min(30000 * 2 ** Math.floor(attempt / OVERPASS.length), 240000);
    log(`    ${lastErr.message}; trying again in ${Math.round(wait / 1000)} s`);
    await sleep(wait);
  }
  throw lastErr || new Error("out of time");
}
const quarters = ([s, w, n, e]) => { const cs = (s + n) / 2, cw = (w + e) / 2; return [[s, w, cs, cw], [s, cw, cs, e], [cs, w, n, cw], [cs, cw, n, e]]; };
async function fetchBox(box, depth = 0) {
  try { return (await overpass(query(box))).elements || []; }
  catch (e) {
    if (!e.heavy || depth >= 2) throw e;
    log(`    too heavy, splitting in 4`);
    const out = [];
    for (const q of quarters(box)) out.push(...(await fetchBox(q, depth + 1)));
    return out;
  }
}

// ---------- bike trails ----------
// Call B of the Hiking review (alex 2026-12-01): trails built mainly for bikes stay off the hiking map (hike.js bikeOf).
// The MTB map's own data for the zone (data/mtb-<zone>.json, built by the trail job) knows them: a trail in it is marked
// bk when it belongs to a bike network or a lift-served bike park, has a bike difficulty or type, or isn't named like a
// hiking trail. A trail in it with a hiking name ("... Trail", a lake, falls, a loop) and nothing bike-only stays a hike.
const HIKE_NAME = /\b(trail|sentier|lake|lac|loop|boucle|falls|walk|riverside|pond|forest|lookout|viewpoint|meadows?|cedars)\b/i;
const bikeTags = (t) => +t["mtb:scale"] >= 2 || +t["mtb:scale:imba"] >= 2 || t["mtb:type"] != null || /mountain bik|\bbike\b|\bmtb\b/i.test(`${t.name || ""} ${t.description || ""}`);   // wording-ok
function markBikes(f, zoneId) {
  const mtb = readJson(`mtb-${zoneId}.json`), ways = mtb && mtb.ways;
  if (!ways) { log("  bike trails: no MTB data for this zone"); return; }
  let n = 0;
  for (const w of f.w) {
    const m = ways[w.id];
    if (!m) continue;
    const t = m.tags || {};
    // bk 2: lift-served (a bike park trail), which stays off the hiking map even when walkers may use it (hike.js footOk).
    if (t["tf:lift"] != null) { w.bk = 2; n++; }
    else if (t["tf:net"] != null || bikeTags(t) || !HIKE_NAME.test(w.t.name || "")) { w.bk = 1; n++; }
  }
  log(`  bike trails: ${n} of ${f.w.length} trails`);
}

// ---------- parks ----------
// The same parks hike.js's live question finds (is_in on national parks, protected areas, nature reserves, and parks with
// an operator), with their outlines, to find which ones each trail's middle point is in.
function parkQuery([s, w, n, e]) {
  const bb = [s, w, n, e].map((x) => x.toFixed(5)).join(",");
  // The box alone finds parks whose border crosses it, not a park the whole zone lies in (Banff, Fernie, Revelstoke:
  // the first run of 2026-12-02 saved "in no park" for every trail there). The parks the zone's middle and corners are
  // in are added.
  const pts = [[(s + n) / 2, (w + e) / 2], [s, w], [s, e], [n, w], [n, e]].map(([a, b]) => `is_in(${a.toFixed(5)},${b.toFixed(5)});`).join(" ");
  return `[out:json][timeout:180];
(${pts})->.i;
(
  wr["boundary"~"^(national_park|protected_area)$"]["name"](${bb});
  wr["leisure"="nature_reserve"]["name"](${bb});
  wr["leisure"="park"]["operator"]["name"](${bb});
  way(pivot.i);
  rel(pivot.i);
)->.c;
(
  way.c["boundary"~"^(national_park|protected_area)$"]["name"];
  rel.c["boundary"~"^(national_park|protected_area)$"]["name"];
  way.c["leisure"="nature_reserve"]["name"];
  rel.c["leisure"="nature_reserve"]["name"];
  way.c["leisure"="park"]["operator"]["name"];
  rel.c["leisure"="park"]["operator"]["name"];
);
out body geom qt;`;   // body, not tags: "tags" leaves out a relation's members, so big parks drawn as relations (Garibaldi, Banff) came with no outline
}
// Each park as its border's segments (outer and inner rings alike) and a box. A point is inside when a line from it
// crosses the border an odd number of times: that holds for parks drawn in several pieces and for holes, without
// joining the pieces into rings first.
function parkShapes(els) {
  const out = [];
  for (const e of els) {
    const t = e.tags || {};
    if (!t.name) continue;
    const lines = e.type === "way" ? [e.geometry || []] : (e.members || []).filter((m) => m.type === "way" && m.geometry).map((m) => m.geometry);
    if (e.type === "way") { const g = lines[0]; if (g.length < 4 || g[0].lat !== g[g.length - 1].lat || g[0].lon !== g[g.length - 1].lon) continue; }
    const seg = [];
    let s = 90, w = 180, n = -90, ea = -180;
    for (const g of lines) for (let i = 1; i < g.length; i++) {
      const a = g[i - 1], b = g[i]; if (!a || !b) continue;
      seg.push(a.lat, a.lon, b.lat, b.lon);
      s = Math.min(s, a.lat, b.lat); n = Math.max(n, a.lat, b.lat); w = Math.min(w, a.lon, b.lon); ea = Math.max(ea, a.lon, b.lon);
    }
    if (seg.length >= 12) out.push({ name: t.name, op: t.operator || "", box: [s, w, n, ea], seg });
  }
  return out;
}
function inPark(p, lat, lon) {
  if (lat < p.box[0] || lat > p.box[2] || lon < p.box[1] || lon > p.box[3]) return false;
  let inside = false;
  const g = p.seg;
  for (let i = 0; i < g.length; i += 4) {
    const y1 = g[i], x1 = g[i + 1], y2 = g[i + 2], x2 = g[i + 3];
    if ((y1 > lat) !== (y2 > lat) && lon < x1 + ((lat - y1) * (x2 - x1)) / (y2 - y1)) inside = !inside;
  }
  return inside;
}
// Adds pk to a zone's file and k to each trail. Returns false when the parks couldn't be fetched (the file keeps none).
async function addParks(f, box) {
  let els;
  try { els = (await overpass(parkQuery(box))).elements || []; }
  catch (e) { log(`  parks: failed (${e.message}); the card asks live`); return false; }
  const parks = parkShapes(els), seen = new Map(), pk = [];
  for (const w of f.w) {
    const m = w.g[Math.floor(w.g.length / 2)];
    w.k = [];
    parks.forEach((p) => {
      if (!inPark(p, m[0], m[1])) return;
      const key = p.name + "|" + p.op;
      if (!seen.has(key)) { seen.set(key, pk.length); pk.push([p.name, p.op]); }
      if (!w.k.includes(seen.get(key))) w.k.push(seen.get(key));
    });
  }
  f.pk = pk;
  log(`  parks: ${pk.length}, ${f.w.filter((w) => w.k.length).length} of ${f.w.length} trails in one`);
  return true;
}

// ---------- places ----------
function placeQuery([s, w, n, e]) {
  const bb = [s, w, n, e].map((x) => x.toFixed(5)).join(",");
  return `[out:json][timeout:180];
(
  nwr["highway"="trailhead"](${bb});
  nwr["tourism"~"^(alpine_hut|wilderness_hut|viewpoint|camp_site)$"](${bb});
  nwr["amenity"="shelter"]["shelter_type"~"^(basic_hut|lean_to|weather_shelter|rock_shelter)$"](${bb});
  node["natural"~"^(peak|volcano)$"]["name"](${bb});
  node["waterway"="waterfall"](${bb});
  nwr["amenity"="parking"]["access"!~"^(private|no|customers|permit|delivery)$"](${bb});
  node["amenity"~"^(drinking_water|toilets)$"](${bb});
  nwr["sport"="climbing"]["climbing"!~"^route"](${bb});
  nwr["climbing"~"^(crag|area|boulder|sector)$"](${bb});
);
out center tags qt;`;
}
async function fetchPlaces(box, depth = 0) {
  try { return (await overpass(placeQuery(box))).elements || []; }
  catch (e) {
    if (!e.heavy || depth >= 2) throw e;
    const out = [];
    for (const q of quarters(box)) out.push(...(await fetchPlaces(q, depth + 1)));
    return out;
  }
}
const PLACE_EXTRA = ["ele", "fee", "charge", "capacity", "operator", "website", "contact:website", "url", "reservation:website", "reservation", "shelter_type", "backcountry", "drinking_water", "opening_hours", "seasonal", "description", "height",
  "image", "wikimedia_commons", "wikidata", "official_name", "loc_name", "alt_name",
  "climbing", "climbing:sport", "climbing:trad", "climbing:toprope", "climbing:boulder", "climbing:ice", "climbing:multipitch", "climbing:routes", "climbing:rock", "climbing:orientation"];
// One place kind per element (the same as hike.js placeKind).
// A crag or bouldering area outdoors (not a climbing gym, not a single route), as hike.js isClimb (alex 2026-12-01).
const isClimb = (t) => (t.sport === "climbing" || /^(crag|area|boulder|sector)$/.test(t.climbing || ""))
  && !/^(route|route_bottom|route_top)$/.test(t.climbing || "") && t.indoor !== "yes" && !t.building && !t.shop && !t.club && !t.office && !t.amenity
  && !/^(sports_centre|fitness_centre|sports_hall|pitch)$/.test(t.leisure || "");
function placeKind(t) {
  if (t.highway === "trailhead") return "th";
  if (t.amenity === "parking") return "park";
  if (/^(alpine_hut|wilderness_hut)$/.test(t.tourism) || t.amenity === "shelter") return "hut";
  if (t.tourism === "camp_site") return "camp";
  if (t.tourism === "viewpoint") return "view";
  if (/^(peak|volcano)$/.test(t.natural)) return "peak";
  if (t.waterway === "waterfall") return "fall";
  if (isClimb(t)) return "climb";
  if (t.amenity === "drinking_water") return "water";
  if (t.amenity === "toilets") return "wc";
  return null;
}
const NEAR_TRAIL = new Set(["park", "water", "wc"]);
function buildPlaces(els, trailWays) {
  // A 0.004° grid (about 400 m) of the trails' points: "near a trail" is the place's cell or one next to it.
  const C = 0.004, cells = new Set(), cell = (a, b) => `${Math.floor(a / C)},${Math.floor(b / C)}`;
  for (const w of trailWays) for (const p of w.g) cells.add(cell(p[0], p[1]));
  const near = (lat, lon) => { const y = Math.floor(lat / C), x = Math.floor(lon / C); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (cells.has(`${y + i},${x + j}`)) return true; return false; };
  const out = [], seen = new Set();
  for (const e of els) {
    const t = e.tags || {}, k = placeKind(t), lat = e.lat != null ? e.lat : e.center && e.center.lat, lon = e.lon != null ? e.lon : e.center && e.center.lon;
    if (!k || lat == null) continue;
    const id = e.type[0] + e.id;
    if (seen.has(id) || hiddenPlace({ id, name: t.name, lat, lon })) continue;
    if ((NEAR_TRAIL.has(k) || (k === "camp" && !t.name)) && !near(lat, lon)) continue;
    if (t.access && /^(private|no)$/.test(t.access)) continue;
    seen.add(id);
    const x = {}; PLACE_EXTRA.forEach((key) => { if (t[key] != null) x[key] = String(t[key]).slice(0, 200); });
    out.push([id, k, +lat.toFixed(5), +lon.toFixed(5), t.name || "", x]);
  }
  return { v: 1, builtAt: new Date().toISOString(), at: Date.now(), p: out };
}

// ---------- one zone ----------
function build(els, box) {
  const rels = new Map(), ways = new Map();
  for (const e of els) {
    if (e.type === "relation") {
      const t = e.tags || {}, m = (e.members || []).filter((x) => x.type === "way").map((x) => x.ref);
      const old = rels.get(e.id);
      if (old) { old.m = [...new Set([...old.m, ...m])]; continue; }
      rels.set(e.id, { id: e.id, n: t.name || t.ref || "", t: Object.fromEntries(["network", "operator", "website", "description", "distance", "roundtrip", "wikimedia_commons", "image", "wikidata"].filter((k) => t[k] != null).map((k) => [k, t[k]])), m });
    } else if (e.type === "way" && e.geometry && e.geometry.length > 1 && !ways.has(e.id)) {
      const t = {}; KEEP.forEach((k) => { if (e.tags && e.tags[k] != null) t[k] = e.tags[k]; });
      ways.set(e.id, { id: e.id, t, g: e.geometry.filter(Boolean).map((p) => [+p.lat.toFixed(5), +p.lon.toFixed(5)]) });
    }
  }
  const inRel = new Set(); rels.forEach((r) => r.m.forEach((id) => inRel.add(id)));
  const w = [...ways.values()].filter((x) => keepWay(x.t, inRel.has(x.id)) && (x.t.name || x.t.sac_scale || inRel.has(x.id)));
  const kept = new Set(w.map((x) => x.id));
  const r = [...rels.values()].map((x) => ({ ...x, m: x.m.filter((id) => kept.has(id)) })).filter((x) => x.m.length);
  return { v: 1, rules: RULES, builtAt: new Date().toISOString(), at: Date.now(), box, w, r };
}

mkdirSync(DATA, { recursive: true });
const stale = (old) => !old || Date.now() - Date.parse(old.builtAt) > FRESH_HOURS * 3600e3;
// A file whose parks couldn't be fetched when it was built is asked again on every run, parks only (Fable bug hunt
// 2026-12-10: Whistler, Squamish, the Sunshine Coast and Princeton had no parks for a week after one failed answer, so
// every hike card there waited on a live lookup).
const noParks = (old) => !!old && (!Array.isArray(old.pk) || !!old.pkOld);   // pkOld: parks carried over from the file before
const parksOnly = (old) => noParks(old) && !stale(old) && old.rules === RULES;
const todo = ZONES.filter((z) => !ONLY || ONLY.includes(z.id)).map((z) => ({ z, old: readJson(`hike-${z.id}.json`), oldP: readJson(`hike-places-${z.id}.json`) }))
  .filter(({ old, oldP }) => stale(old) || old.rules !== RULES || stale(oldP) || noParks(old))
  // The files that only lack their parks first (one small question each), then the oldest.
  .sort((a, b) => (parksOnly(b.old) ? 1 : 0) - (parksOnly(a.old) ? 1 : 0) || (a.old ? Date.parse(a.old.builtAt) : 0) - (b.old ? Date.parse(b.old.builtAt) : 0));
log(`${todo.length} of ${ZONES.length} zones to build`);
let built = 0, failed = 0;
for (const { z, old, oldP } of todo) {
  if (outOfTime()) { log("Out of time: the rest next run."); break; }
  log(`${z.id} (${z.name})`);
  let trails = old;
  try {
    if (stale(old) || old.rules !== RULES) {
      const f = build(await fetchBox(z.box), z.box);
      if (!f.w.length) throw new Error("no trails at all (OpenStreetMap answered empty)");
      markBikes(f, z.id);
      // No answer for the parks: the last file's, by trail, so a card doesn't lose its park for a week.
      if (!(await addParks(f, z.box)) && old && Array.isArray(old.pk)) {
        const was = new Map(old.w.map((w) => [w.id, w.k]));
        f.pk = old.pk; f.pkOld = true; f.w.forEach((w) => { w.k = was.get(w.id) || []; });
        log("  parks: kept the last file's");
      }
      writeFileSync(new URL(`hike-${z.id}.json`, DATA), JSON.stringify(f));
      log(`  ${f.w.length} trails, ${f.r.length} hiking routes, ${Math.round(JSON.stringify(f).length / 1024)} KB`);
      trails = f;
    } else if (noParks(old) && (await addParks(old, z.box))) {
      delete old.pkOld;
      writeFileSync(new URL(`hike-${z.id}.json`, DATA), JSON.stringify(old));
    }
    if (trails && (stale(oldP) || trails !== old) && !outOfTime()) {
      const p = buildPlaces(await fetchPlaces(z.box), trails.w);
      writeFileSync(new URL(`hike-places-${z.id}.json`, DATA), JSON.stringify(p));
      const n = {}; p.p.forEach((x) => (n[x[1]] = (n[x[1]] || 0) + 1));
      log(`  places: ${Object.entries(n).map(([k, c]) => `${c} ${k}`).join(", ")}`);
    }
    built++;
  } catch (e) { log(`  failed: ${e.message} (keeping the last file)`); failed++; }
}
log(`Built ${built}, failed ${failed}.`);
if (!built && failed) process.exit(1);
