// Daily job (see .github/workflows/all-trails.yml): every MTB trail in the region, any age, with its shape,
// so the site can draw all of them coloured by difficulty ("All trails").
//
// Writes data/mtb-<zone>.json for each zone: ways with an mtb* tag, bike park paths (bicycle=customers)
// and the ways of MTB route relations. Shapes are simplified to about 2 m and rounded to 5 decimals.
// Long-distance bikepacking routes (BC Epic 1000, Great Divide...) are left out: they're mostly roads.
// In riding areas where mappers seldom tag bike trails (fewer than SPARSE MTB-tagged ways within AREA_M of a
// data/riding-areas.json label, e.g. Three Blind Mice, Fox Mountain), the area's named paths are added too,
// marked with the made-up tag tf:area=<area name> so the site can say why it shows them. An area with its own radius r
// (metres, e.g. South Chilcotin) is backcountry where every named path within r counts, however many have bike tags,
// and so does every named path inside the area's park (park: the park's name; REC_ZONES only, where parks are loaded).
// An area marked all also counts its unnamed paths (alex: every path around Roberts Creek is a bike trail).
// An area with an official reason marks its named paths tf:official=<reason> (not ones named like roads), and in the
// OFFICIAL_ZONES (Williams Lake) every trail of the list is marked so.
// In the REC_ZONES (Gold Bridge & South Chilcotin; Revelstoke, bike trails only), the BC government's Recreation Sites and
// Trails BC trails fill the gaps (see recData below): paths along them count too, and park trails say so.
// Across every zone, a path that runs among MTB trails (within NET_M of two or more differently named ones, like the site's
// own "MTB trail network" rule) is added too, marked tf:net=<two of those names>, so the networks' untagged trails show:
// Azrael and Trial and Error at Emerald (Whistler), Berminator on Golden's Mount 7, the bicycle=designated trails of Ellison.
// And in every zone, a path along a government trail open to bikes (data/official/, built by scripts/build-official.mjs:
// Whistler's and the Columbia Shuswap's own trail lists, Recreation Sites and Trails BC trails listing mountain biking,
// Parks Canada...) is added, marked tf:offmtb=<who lists it> and tf:official, so official trails without bike tags show on
// the map too (alex 2026-10-20: Cheakamus Lake Trail, Rainbow-Sproatt Flank, Semaphore, Three Blind Mice weren't drawn).
// A zone whose riding areas change is rebuilt on the next run.
// Lists refreshed in the last FRESH_HOURS are skipped; a zone that fails keeps its last good file.
//
// Run: node scripts/build-mtb.mjs   (Node 18 or newer, no packages needed; FORCE=1 refreshes every zone)

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { keepName } from "./keep-names.mjs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
// The name as the app shows it (clean-names.js: no emoji grade marks), so the app and the data match the same hand entries.
const shownName = createRequire(import.meta.url)("../clean-names.js").name;

const root = new URL("../", import.meta.url);
const html = readFileSync(new URL("index.html", root), "utf8");
const DATA = new URL("data/", root);
const UA = "trail-finder all-trails data (https://github.com/allduf/trail-finder)";
const OVERPASS = process.env.OVERPASS_URLS ? process.env.OVERPASS_URLS.split(",") : JSON.parse(readFileSync(new URL("./overpass-servers.json", import.meta.url), "utf8")); // the data jobs' own list (the app's backup server had no data, 2026-12-05)
export const ZONES = [...html.matchAll(/\{ id: "(\w+)", name: "([^"]+)", box: \[([^\]]+)\] \}/g)].map((m) => ({ id: m[1], name: m[2], box: m[3].split(",").map(Number) }));
if (ZONES.length < 2) throw new Error("Couldn't read the zones from index.html");
const FRESH_HOURS = process.env.FORCE ? 0 : 20, MINUTES = +process.env.MTB_MINUTES || 25;
const started = Date.now(), outOfTime = () => Date.now() - started > MINUTES * 60e3;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
// Run as a job, or loaded by a test (scripts/mtb5/data.test.mjs) for its rules: then nothing is fetched or written.
const MAIN = !!process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

const RULES = 7;                      // files built with older rules are rebuilt, however fresh
const LONG_ROUTE = 150;               // MTB route relations with more ways than this are long-distance routes
const AREA_M = 3000, SPARSE = 20, NET_M = 400;
const AREAS = (readJsonAt(new URL("data/riding-areas.json", root)) || { areas: [] }).areas;
function readJsonAt(url) { try { return JSON.parse(readFileSync(url, "utf8")); } catch { return null; } }

const radius = (a) => a.r || AREA_M;
// Trails a rider (alex) listed in ratings.js HAND are MTB trails even with no bike tags, so the lists keep them too
// (the app draws only what's in a list). Read from ratings.js, the one place they're kept.
// alex's own unofficial trails are listed by nh = nameHash(lower-case name) (the same as ratings.js), not by name.
const nameHash = (s) => { let h = 0x811c9dc5; for (const ch of s) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };
const HAND = (() => {
  const m = readFileSync(new URL("ratings.js", root), "utf8").match(/const HAND = (\[[\s\S]*?\n  \]);/);
  try { return m ? Function(`return ${m[1]}`)() : []; } catch { return []; }
})();
if (MAIN) HAND.filter((h) => !Array.isArray(h.c)).forEach((h) => console.log(`::warning::ratings.js HAND entry ${h.name || h.nh || (h.ids || []).slice(0, 3).join(",")} has no c: it matches by way id only and rebuilds no zone when edited`));

// Zones where the Recreation Sites and Trails BC trails (DataBC layer WHSE_FOREST_TENURE.FTEN_RECREATION_LINES_SVW, Open
// Government Licence - British Columbia) count as MTB trails.
//   "all":   every one of their trails, in the Gold Bridge & South Chilcotin backcountry, where alex says the trails are bike trails.
//   "bikes": only their trails for bikes: the ones that list Mountain Biking among their uses, or list no uses at all. Around
//            Revelstoke that's the Revelstoke Cycling Association's Mount Macpherson and Boulder Mountain trails, Sunnyside,
//            Ultimate Frisby, Frisby Ridge, Mount Cartier and Martha Creek, not the Nordic ski, snowshoe, snowmobile, dirt bike
//            or hiking trails (alex asked about the Mount Macpherson paths that had no bike tags on the map).
// A path or bridleway (or a footway open to bikes, like Frisby Ridge) with REC_SHARE of its length within REC_M of one gets
// tf:rec=<trail name> and tf:rec-id=<REC file id> and is official (tf:official). In "all" zones it's named after the trail when
// OpenStreetMap has no name (tf:name); "bikes" trails are whole networks, so their name isn't the path's. Its uses, description
// and closure come along when DataBC's trail details layer (FTEN_REC_TRAILS_SVW) has them (tf:rec-use, tf:rec-about, tf:rec-closed).
// Every trail of the zone inside a provincial park or protected area (WHSE_TANTALIS.TA_PARK_ECORES_PA_SVW, same licence)
// gets tf:park=<park name>. If DataBC can't be reached, the zone keeps its last good list.
const REC_ZONES = { chil: "all", rev: "bikes" };
// Zones where every trail in the list is official (alex: "make all mtb tagged trail in williams lake official trail"):
// each way gets tf:official=<reason>, unless it already has a reason or is named like a road.
const OFFICIAL_ZONES = { wl: "an established Williams Lake mountain bike trail (Fox Mountain, Desous Mountain and around town)" };
const REC_M = 60, REC_SHARE = 0.6;
// The government lists (as official.js matches them on the site): who each source is, and the town lists that name each
// trail (a line there with another trail's name is a different trail on the same spot).
const OFF_WHO = { on: "Ontario Trails", qc: "Sépaq", bc: "Recreation Sites and Trails BC", ab: "Alberta designated trails", pc: "Parks Canada",
  ott: "the City of Ottawa", wh: "the Resort Municipality of Whistler", csrd: "the Columbia Shuswap Regional District", csrd2: "the Columbia Shuswap Regional District" };
const OFF_NAMED = /^(wh|csrd)$/;
const WFS = "https://openmaps.gov.bc.ca/geo/pub/wfs";
const WINTER = /\b(winter|snowmobile|sled|ski|snowshoe|nordic)\b/i;

// Every mtb* key counts (ownMtb), but a key-prefix regex is very slow on Overpass, so the keys mappers use on their own
// are listed. Two trails on Brohm Ridge (Squamish) have only mtb:scale:uphill.
function mtbQuery([s, w, n, e], areas = []) {
  const bb = [s, w, n, e].map((x) => x.toFixed(5)).join(",");
  const named = areas.map((a) => `  way["highway"~"^(path|bridleway)$"]["name"](around:${radius(a)},${a.c[0]},${a.c[1]});\n`).join("");
  return `[out:json][timeout:180];
(
  way["highway"]["mtb:scale"](${bb});
  way["highway"]["mtb:scale:imba"](${bb});
  way["highway"]["mtb"](${bb});
  way["highway"]["mtb:type"](${bb});
  way["highway"]["mtb:scale:uphill"](${bb});
  way["highway"]["mtb:name"](${bb});
  way["highway"]["mtb:description"](${bb});
  way["highway"="path"]["bicycle"="customers"](${bb});
${named}  way["highway"~"^(path|bridleway)$"](${bb});
  way["highway"="footway"]["bicycle"~"^(yes|designated|permissive)$"](${bb});
)->.w;
relation["route"="mtb"](${bb})->.r;
way(r.r)["highway"]->.rw;
(.w; .rw;);
out geom qt;
.r out body qt;
(way["landuse"="winter_sports"](${bb}); relation["landuse"="winter_sports"](${bb}); way["aerialway"](${bb}););
out geom qt;`;
}

// Overpass, politely: one query at a time, long waits when a server is busy.
async function overpass(query) {
  let lastErr;
  for (let attempt = 0; attempt < 6 && !outOfTime(); attempt++) {
    const url = OVERPASS[attempt % OVERPASS.length], host = new URL(url).host;
    try {
      const res = await fetch(url, { method: "POST", body: "data=" + encodeURIComponent(query), headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": UA }, signal: AbortSignal.timeout(240000) });
      if (res.ok) {
        const json = await res.json();
        if (json.remark && /error/i.test(json.remark)) throw Object.assign(new Error(`${host}: ${json.remark}`), { heavy: true });
        // A mirror can lag months behind (2026-10-18: Vancouver's list came back without every trail mapped since June).
        const base = Date.parse((json.osm3s || {}).timestamp_osm_base);
        if (base && Date.now() - base > 2 * 864e5) throw new Error(`${host}: map data from ${json.osm3s.timestamp_osm_base}, too old`);
        await sleep(2000);
        return json;
      }
      lastErr = new Error(`${host}: HTTP ${res.status}`);
      if (res.status !== 429 && res.status !== 504) throw lastErr;
    } catch (e) {
      if (e.heavy || /HTTP 4\d\d/.test(e.message) && !/HTTP 429/.test(e.message)) throw e;
      lastErr = e;
    }
    const wait = Math.min(30000 * 2 ** Math.floor(attempt / OVERPASS.length), 240000) * (process.env.FAST_RETRY ? 0.001 : 1);
    log(`    ${lastErr.message}; trying again in ${Math.round(wait / 1000)} s`);
    await sleep(wait);
  }
  throw lastErr || new Error("out of time");
}
// A zone too heavy for the server is fetched as 4 smaller boxes (2 levels at most).
const quarters = ([s, w, n, e]) => { const cs = (s + n) / 2, cw = (w + e) / 2; return [[s, w, cs, cw], [s, cw, cs, e], [cs, w, n, cw], [cs, cw, n, e]]; };
async function fetchBox(box, areas, depth = 0) {
  try { return (await overpass(mtbQuery(box, areas))).elements; }
  catch (e) {
    if (!e.heavy || depth >= 2) throw e;
    log(`    too heavy, splitting in 4`);
    const seen = new Map();
    for (const q of quarters(box)) for (const el of await fetchBox(q, areas, depth + 1)) seen.set(el.type + el.id, el);
    return [...seen.values()];
  }
}

// Douglas-Peucker on a local flat projection, keeping points more than tol metres off the line.
function simplify(pts, tol = 2) {
  if (pts.length < 3) return pts;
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
const round = (n) => Math.round(n * 1e5) / 1e5;
const readJson = (name) => { try { return JSON.parse(readFileSync(new URL(name, DATA), "utf8")); } catch { return null; } };
if (!existsSync(DATA)) mkdirSync(DATA);

const builtAt = new Date().toISOString().slice(0, 19) + "Z";
const lastBuilt = (z) => Date.parse((readJson(`mtb-${z.id}.json`) || {}).builtAt) || 0;
export const areasOf = (z) => AREAS.filter((a) => a.zone === z.id && !a.label);   // label: names the map only (data/riding-areas.json)
export const inBox = (c, [s, w, n, e]) => Array.isArray(c) && c[0] >= s && c[0] <= n && c[1] >= w && c[1] <= e;   // a hand entry with no c (by way ids only) must not stop every zone (2026-12-12)
const handNames = (z) => HAND.filter((h) => inBox(h.c, z.box)).map((h) => (h.name || h.nh || h.ids.join(",")) + (h.named ? "=" + h.named : ""));   // editing the list rebuilds the zone
const zoneRules = (z) => (REC_ZONES[z.id] ? [["rec", REC_M, REC_SHARE].concat(REC_ZONES[z.id] === "all" ? [] : [REC_ZONES[z.id]])] : []).concat(OFFICIAL_ZONES[z.id] ? [["official", OFFICIAL_ZONES[z.id]]] : [])
  .concat(handNames(z).length ? [["hand"].concat(handNames(z))] : []);
const areasKey = (z) => JSON.stringify(areasOf(z).map((a) => [a.name, a.c, radius(a), a.official || ""].concat(a.summer ? ["summer"] : []).concat(a.all ? ["all"] : []).concat(a.park ? [a.park] : [])).concat(zoneRules(z)));
// A list made for a different box (or before boxes were saved), older rules or other riding areas is out of date, however fresh.
// Files from before areas were saved count as up to date unless the zone has a backcountry area (radius r) or a zone rule.
const sameAreas = (z, f) => (f.areas === undefined ? !areasOf(z).some((a) => a.r) && !zoneRules(z).length : f.areas === areasKey(z));
const sameBox = (z) => { const f = readJson(`mtb-${z.id}.json`) || {}; return String(f.box) === String(z.box) && f.rules === RULES && sameAreas(z, f); };
const metres = (a, b) => Math.hypot((a[0] - b[0]) * 110540, (a[1] - b[1]) * 111320 * Math.cos((a[0] * Math.PI) / 180));
// A way of the zone has a point in its box (plus EDGE degrees, about 500 m) or within one of its riding areas (their own
// around: query reaches past the box). way(r.r) brings in every member of an MTB route relation wherever it lies: a paved
// path in Colorado sat in the Banff, Fernie and Kananaskis lists, and 46 ways in more than one zone's (MTB bug hunt pass 5,
// 2026-12-18). pts: [[lat, lon], ...].
const EDGE = 0.005;
export const inZone = (pts, [s, w, n, e], areas = []) => pts.some((p) => inBox(p, [s - EDGE, w - EDGE, n + EDGE, e + EDGE]))
  || areas.some((a) => pts.some((p) => metres(p, a.c) <= radius(a)));
// A list that lost more than half its trails since the last one, with the same box, rules and riding areas, is a short
// answer from the map server, not the map: the zone keeps its last good file (FORCE=1 writes it anyway).
export const shrunk = (before, now) => before >= 40 && now < before / 2;
const ownMtb = (t) => Object.keys(t).some((k) => /^mtb(:|$)/.test(k) && !(k === "mtb" && t.mtb === "no")) || t.bicycle === "customers";

// ---------- Recreation Sites and Trails BC trails and parks, from DataBC (REC_ZONES only) ----------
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
async function wfsGet(params) {
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`${WFS}?${new URLSearchParams(params)}`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(120000) });
      const text = await res.text();
      if (!res.ok || !text.startsWith("{")) throw new Error(`DataBC HTTP ${res.status}: ${text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160)}`);
      return JSON.parse(text);
    } catch (e) {
      lastErr = e;
      if (/HTTP 400/.test(e.message)) break;
      await sleep(10000 * (attempt + 1) * (process.env.FAST_RETRY ? 0.001 : 1));
    }
  }
  throw lastErr;
}
async function bcLayer(layer, box) {
  const d = await wfsGet({ service: "WFS", version: "2.0.0", request: "DescribeFeatureType", typeName: `pub:${layer}`, outputFormat: "application/json" });
  const props = (d.featureTypes || [])[0]?.properties || [];
  const geom = (props.find((p) => /^gml:/.test(p.type || "")) || {}).name || "GEOMETRY";
  const fc = await wfsGet({ service: "WFS", version: "2.0.0", request: "GetFeature", typeName: `pub:${layer}`, outputFormat: "application/json",
    srsName: "EPSG:4326", count: "5000", CQL_FILTER: `BBOX(${geom}, ${albersBox(box).join(", ")}, 'EPSG:3005')` });
  return fc.features || [];
}
// [lat, lon], whichever axis order the server used (in BC, longitudes are beyond ±90).
const latLon = ([x, y]) => (Math.abs(x) > 90 ? [y, x] : [x, y]);
const geoLines = (g) => (g.type === "MultiLineString" ? g.coordinates : g.type === "LineString" ? [g.coordinates] : []).map((l) => l.map(latLon));
const geoPolys = (g) => (g.type === "MultiPolygon" ? g.coordinates : g.type === "Polygon" ? [g.coordinates] : []).map((p) => p.map((r) => r.map(latLon)));
// "MCGILLIVRAY PASS RECREATION TRAIL" -> "McGillivray Pass Recreation Trail"; "Taylor Creek" -> "Taylor Creek Trail".
const titleCase = (s) => (/[a-z]/.test(s) ? s : s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\bMc(\w)/g, (_, c) => "Mc" + c.toUpperCase())
  .replace(/(?<=.)\b(And|Of|To|The)\b/g, (w) => w.toLowerCase())).trim();
// A network named for bikes gets "trails": "Mt. MacPherson MTB" -> "Mt. MacPherson MTB trails".
const trailTitle = (s) => { const t = titleCase(s); return /\b(trails?|route|loop|path)\b/i.test(t) ? t : /\b(mtb|bike|freeride)$/i.test(t) ? t + " trails" : t + " Trail"; };
// Notices (road closures, hauling, logging, fire bans...) go stale, so they're left out of a description: blocks that start like
// a notice or are marked with asterisks. A closure comes from the trail's closure field instead.
const NOTICE = /^\W*(notice|caution|attention|warning|alert|update)\b|\*\*/i;
const plain = (s) => String(s || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

async function recData(box, mode) {
  const feats = (await bcLayer("WHSE_FOREST_TENURE.FTEN_RECREATION_LINES_SVW", box)).filter((f) => {
    const p = f.properties || {};
    return /trail/i.test(p.PROJECT_TYPE || "") && (p.LIFE_CYCLE_STATUS_CODE || "ACTIVE") === "ACTIVE" && !WINTER.test(p.PROJECT_NAME || "");
  });
  // Uses and description, for the trails the Recreation Sites and Trails BC website describes. Optional.
  const info = new Map();
  try {
    for (const f of await bcLayer("WHSE_FOREST_TENURE.FTEN_REC_TRAILS_SVW", box)) {
      const p = f.properties || {};
      const use = Array.from({ length: 10 }, (_, i) => p[`ACTIVITY_DESC${i + 1}`]).filter(Boolean).join(", ");
      const about = (p.PROJECT_DESCRIPTION || "").split(/\r?\n\s*\r?\n|(?:<br\s*\/?>\s*){2,}/i).map(plain).filter((x) => x && !NOTICE.test(x)).join(" ");
      info.set(p.FOREST_FILE_ID, { use, about: about.length > 300 ? about.slice(0, 297).replace(/\s+\S*$/, "") + "…" : about, closed: plain(p.CLOSURE_DESCRIPTION).slice(0, 200) });
    }
  } catch (e) {
    // Without the uses there's no telling the bike trails from the others.
    if (mode === "bikes") throw new Error(`Recreation Sites and Trails BC trail details not available (${e.message.slice(0, 120)})`);
    log(`    Recreation Sites and Trails BC trail details not available (${e.message.slice(0, 120)})`);
  }
  const byId = new Map();
  for (const f of feats) {
    const p = f.properties, id = p.FOREST_FILE_ID || String(f.id);
    if (!byId.has(id)) byId.set(id, { id, name: trailTitle(p.PROJECT_NAME || p.MAP_LABEL || id), ...(info.get(id) || {}), lines: [] });
    byId.get(id).lines.push(...geoLines(f.geometry || {}));
  }
  const trails = [...byId.values()].filter((t) => mode !== "bikes" || !t.use || /\bmountain biking\b/i.test(t.use));
  // Points every 20 m along the trails, in cells of about 100 m, to find the paths that run along them.
  const index = new Map();
  for (const t of trails) for (const l of t.lines) for (let i = 1; i < l.length; i++) {
    const n = Math.max(1, Math.ceil(metres(l[i - 1], l[i]) / 20));
    for (let k = 0; k <= n; k++) {
      const p = [l[i - 1][0] + ((l[i][0] - l[i - 1][0]) * k) / n, l[i - 1][1] + ((l[i][1] - l[i - 1][1]) * k) / n], key = cellOf(p).join(",");
      if (!index.has(key)) index.set(key, []);
      index.get(key).push([p, t]);
    }
  }
  const parks = (await bcLayer("WHSE_TANTALIS.TA_PARK_ECORES_PA_SVW", box)).map((f) => {
    const polys = geoPolys(f.geometry || {}), pts = polys.flat(2);
    return { name: titleCase(f.properties.PROTECTED_LANDS_NAME || ""), polys,
      box: [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))] };
  }).filter((p) => p.name && p.polys.length);
  log(`  ${trails.length} Recreation Sites and Trails BC trails${mode === "bikes" ? " for bikes" : ""} (${info.size} with details), ${parks.length} parks`);
  return { trails, index, parks };
}
const cellOf = ([lat, lon]) => [Math.floor(lat * 1100), Math.floor(lon * 700)];
// The Recreation Sites and Trails BC trail a way runs along (REC_SHARE of its points within REC_M of it), or null.
function recMatch(geometry, index) {
  const pts = [];
  for (let i = 1; i < geometry.length; i++) {
    const a = [geometry[i - 1].lat, geometry[i - 1].lon], b = [geometry[i].lat, geometry[i].lon], n = Math.max(1, Math.ceil(metres(a, b) / 25));
    for (let k = 0; k < n; k++) pts.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  pts.push([geometry[geometry.length - 1].lat, geometry[geometry.length - 1].lon]);
  const hits = new Map();
  for (const p of pts) {
    const [i, j] = cellOf(p);
    let best = null, bestM = REC_M;
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (const [q, t] of index.get(`${i + di},${j + dj}`) || []) {
      const d = metres(p, q);
      if (d <= bestM) { bestM = d; best = t; }
    }
    if (best) hits.set(best, (hits.get(best) || 0) + 1);
  }
  const [t, n] = [...hits].sort((a, b) => b[1] - a[1])[0] || [];
  return t && n / pts.length >= REC_SHARE ? t : null;
}
// ---------- Government trails open to bikes (data/official/), every zone ----------
// The zone's lines with bikes allowed (s 1), indexed by cell like the Recreation Sites and Trails BC ones.
export function offData([s, w, n, e]) {
  const index = new Map(), sq = (v) => Math.floor(v * 2) / 2;
  let lines = 0;
  for (let la = sq(s); la < n; la += 0.5) for (let lo = sq(w); lo < e; lo += 0.5) {
    const f = readJsonAt(new URL(`data/official/${la}_${lo}.json`, root));
    if (!f || f.v !== 2) continue;
    for (const [st, src, name, note, d] of f.lines) {
      if (st !== 1) continue;
      const g = [];   // 1e-5 degree differences (see scripts/build-official.mjs)
      for (let k = 0, a = 0, o = 0; k < d.length; k += 2) { a += d[k]; o += d[k + 1]; g.push([a / 1e5, o / 1e5]); }
      const t = { src, name: name || "", key: `${src}|${name}` };
      lines++;
      for (let k = 1; k < g.length; k++) {   // points about every 15 m
        const nn = Math.max(1, Math.ceil(metres(g[k - 1], g[k]) / 15));
        for (let j = 0; j < nn; j++) {
          const q = [g[k - 1][0] + ((g[k][0] - g[k - 1][0]) * j) / nn, g[k - 1][1] + ((g[k][1] - g[k - 1][1]) * j) / nn], c = cellOf(q).join(",");
          if (!index.has(c)) index.set(c, []);
          index.get(c).push([q, t]);
        }
      }
      if (g.length === 1) { const c = cellOf(g[0]).join(","); if (!index.has(c)) index.set(c, []); index.get(c).push([g[0], t]); }
    }
  }
  return lines ? index : null;
}
const offWords = (s) => new Set((s || "").toLowerCase().match(/[a-z0-9]{3,}/g) || []);
const offSameName = (a, b) => { const A = offWords(a), B = offWords(b); return !A.size || !B.size || [...A].some((w) => B.has(w)); };
// The government trail a way runs along (REC_SHARE of its points within REC_M of the same trail), or null.
function offMatch(geometry, name, index) {
  const pts = [];
  for (let i = 1; i < geometry.length; i++) {
    const a = [geometry[i - 1].lat, geometry[i - 1].lon], b = [geometry[i].lat, geometry[i].lon], n = Math.max(1, Math.ceil(metres(a, b) / 25));
    for (let k = 0; k < n; k++) pts.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  pts.push([geometry[geometry.length - 1].lat, geometry[geometry.length - 1].lon]);
  const hits = new Map();   // trail key -> [trail, points near it]
  for (const p of pts) {
    const [i, j] = cellOf(p), seen = new Set();
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (const [q, t] of index.get(`${i + di},${j + dj}`) || []) {
      if (seen.has(t.key) || metres(p, q) > REC_M || name && OFF_NAMED.test(t.src) && !offSameName(name, t.name)) continue;
      seen.add(t.key);
      const h = hits.get(t.key) || [t, 0]; h[1]++; hits.set(t.key, h);
    }
  }
  // A town's own list beats the province's, then the closer fit.
  const [t, n] = [...hits.values()].sort((a, b) => b[1] - a[1] || (OFF_NAMED.test(b[0].src) ? 1 : 0) - (OFF_NAMED.test(a[0].src) ? 1 : 0))[0] || [];
  return t && n / pts.length >= REC_SHARE ? t : null;
}
function inPark([lat, lon], park) {
  if (park.r) return metres([lat, lon], park.c) <= park.r;   // a hill with no outline on the map: centre and radius (data/lift-parks.json)
  const [s, w, n, e] = park.box;
  if (lat < s || lat > n || lon < w || lon > e) return false;
  return park.polys.some((rings) => {
    let inside = false;   // even-odd over all rings, so holes count as outside
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [yi, xi] = r[i], [yj, xj] = r[j];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  });
}
// ---------- Lift-served bike parks ----------
// Ski hills that carry bikes up in summer: the resort area (landuse=winter_sports) holds a lift tagged for bikes
// (aerialway:bicycle=yes|summer, like Kicking Horse's Golden Eagle Express), or is one of LIFT_PARKS, resorts known to run a
// summer bike park whose lifts aren't tagged yet. Every path inside one is a bike park trail (tf:lift=<resort>), unless it's
// closed to bikes, graded beyond easy hiking (Terminator Ridge, The Blood) or open to motors. Bike park lines are often
// left unnamed and untagged (Kicking Horse: 5 of 54 paths had bike tags).
// One list with the Bike parks layer (bikeparks.js): data/lift-parks.json (Fable MTB review upgrade, 2026-12-04).
const KNOWN_PARKS = JSON.parse(readFileSync(new URL("../data/lift-parks.json", import.meta.url), "utf8")).parks || [];
const LIFT_WHY = "runs a lift-served bike park in summer";
const LIFT_PARKS = Object.fromEntries(KNOWN_PARKS.flatMap((p) => (p.osm || [p.name]).map((n) => [n, LIFT_WHY])));
const BIKE_LIFT = /\b(yes|summer|designated|permissive)\b/;
// A resort's own hiking trails are not bike park trails, even with bikes on the lifts: the Whistler Blackcomb summer 2026
// trail map (cdn.whistler.com/s3/pdf/maps/whistler-blackcomb-hiking-trail-map-2026.pdf) lists these as hiking trails and
// its bike park map doesn't have them (nor the Raven's Eye platform at the top of the Cloudraker Skybridge). On Whistler
// Blackcomb a numbered path graded for hiking (sac_scale and a ref, as the hiking map numbers them) is one too (Paleface Trail).
const LIFT_HIKING = {
  "Whistler Blackcomb": { names: /^(cloudraker (loop|skybridge)|peak express traverse|spearhead loop|harmony (lake (loop|trail)|meadows)|high note trail|half note trail|musical bumps trail|whistler summit trail|alpine (loop|walk)|fitzsimmons lookout|overlord trail|marmot trail|lakeside loop|decker loop|kids'? adventure trail|(little|big|heart) burn|raven'?s eye( viewing platform)?)$/i, numbered: true },
};
// Pedal trails inside a resort area are not bike park trails either (MTB bug hunt pass 5, 2026-12-18: the climbs of
// Blackcomb, Sun Peaks and Revelstoke read "Bike park trail · lift access" and were left out of loops and Plan a route):
//  - a climb: its name or description says so, it is mapped one-way uphill, or the directions file (data/directions.json,
//    scripts/build-directions.mjs, read from the last run) has it as a climb (Whistler's own data lists Out of the Dust
//    and Micro Climate Access as "Ascent"; Sun Peaks' Packhorse Climb, Revelstoke's Bottoms Up Climb);
//  - a trail with a network tag that isn't a bike park's ("Whistler South CRA", Sun Peaks' "Valley Pedal Access Trails");
//  - per resort (LIFT_PEDAL), a named trail of the town's own trail list (off: sources of data/official/, matched by shape
//    and name as elsewhere) or one named here. Whistler Blackcomb covers Blackcomb, which has no bike park: the Whistler
//    Mountain Bike Park's four zones (Fitzsimmons, Garbanzo, Creekside, Peak) are all on Whistler Mountain
//    (blog.whistlerblackcomb.com/2023/06/whistler-mountain-pike-park-zone-maps-2023/). The Resort Municipality of
//    Whistler's "Multi-Use Trails" layer (source wh, OGL-RMOW) lists Blackcomb's Golden Boner, Out of the Dust, Quick Exit,
//    Micro Climate, Roam in the Loam and Magic: the map's "Upper" and "Lower Golden Boner" and "Magic Chair Part 2" and "3"
//    are those, named here where the shapes don't line up. Blackcomb XCO is Blackcomb's race loop, on no bike park map.
// A trail the map puts in the bike park (its network tag, or bicycle=customers) stays one whatever the town lists: the
// municipality's list also has Top of the World and Big Timber, which run out of the park.
const CLIMB = /\b(climb|ascent|up ?track|uphill)\b/i, CLIMB_NOTE = /\b(climb(ing)? trail|up ?track|uphill (only|trail)|climb only)\b/i;
const LIFT_PEDAL = {
  "Whistler Blackcomb": { off: /^wh$/, names: /^(blackcomb xco|(upper |lower )?golden boner|magic chair( part)? [23])$/i },
};
const DIRS = (readJsonAt(new URL("data/directions.json", root)) || {}).ways || {};
// Why a way inside a lift park is a pedal trail, or "". off: the government trail it runs along (offMatch), if any.
export function pedalWay(park, id, t, off, dirs = DIRS) {
  const p = LIFT_PEDAL[park.name];
  if (CLIMB.test(t.name || "") || CLIMB.test(t["mtb:name"] || "") || [t.description, t.note].some((v) => v && CLIMB_NOTE.test(v))) return "named or described as a climb";
  if (/^up/.test(t.incline || "") && (t.oneway === "yes" || t["oneway:bicycle"] === "yes")) return "mapped one-way uphill";
  if ((dirs[id] || [])[0] === "climb") return "a climb in the directions file";
  if (t.bicycle === "customers" || /bike ?park/i.test(t.network || "")) return "";
  if (t.network) return `in the ${t.network} network`;
  if (p && p.names && p.names.test(shownName(t.name || "").trim())) return "not on the resort's bike park map";
  if (p && p.off && t.name && off && p.off.test(off.src)) return `listed by ${OFF_WHO[off.src] || off.src}`;
  return "";
}
// The lift park a way is a bike park trail of (its middle is inside, and it isn't a hiking or pedal trail there), or undefined.
export function liftPark(parks, w, tags, offIndex, dirs) {
  const mid = w.geometry[w.geometry.length >> 1];
  let off;   // looked up once, and only for a way inside a park with a town list
  // A park known by centre and radius is drawn tight round its own trails: its climb is the park's too (WinSport's Needatowie).
  return parks.find((p) => inPark([mid.lat, mid.lon], p) && !liftHiking(p, tags)
    && (p.r || !pedalWay(p, w.id, tags, (LIFT_PEDAL[p.name] || {}).off && offIndex ? (off === undefined ? (off = offMatch(w.geometry, tags.name, offIndex)) : off) : null, dirs)));
}
const liftHiking = (park, t) => {
  const h = LIFT_HIKING[park.name];
  return !!h && (h.names.test((t.name || "").trim()) || (h.numbered && !!t.sac_scale && /^\d+[a-z]?$/i.test(t.ref || "")));
};
function rings(el) {
  if (el.type === "way") return el.geometry && el.geometry.length > 3 ? [el.geometry.map((p) => [p.lat, p.lon])] : [];
  // A relation's outer ways, joined end to end into rings.
  const parts = (el.members || []).filter((m) => m.type === "way" && m.role !== "inner" && m.geometry).map((m) => m.geometry.map((p) => [p.lat, p.lon]));
  const out = [], same = (a, b) => a[0] === b[0] && a[1] === b[1];
  while (parts.length) {
    let r = parts.shift();
    for (let grew = true; grew && !same(r[0], r[r.length - 1]);) {
      grew = false;
      for (let i = 0; i < parts.length; i++) {
        const q = parts[i], end = r[r.length - 1];
        if (same(end, q[0])) r = r.concat(q.slice(1));
        else if (same(end, q[q.length - 1])) r = r.concat(q.slice(0, -1).reverse());
        else continue;
        parts.splice(i, 1); grew = true; break;
      }
    }
    if (r.length > 3) out.push(r);
  }
  return out;
}
// box: the zone's, for the parks known by centre and radius only.
export function liftParks(els, box) {
  const lifts = els.filter((e) => e.type === "way" && e.tags && e.tags.aerialway && e.geometry && !/^(zip_line|station|pylon|magic_carpet)$/.test(e.tags.aerialway));
  return els.filter((e) => e.tags && e.tags.landuse === "winter_sports" && e.tags.name).map((e) => {
    const rs = rings(e), pts = rs.flat();
    if (!pts.length) return null;
    const park = { name: e.tags.name, polys: [rs], box: [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))] };
    const bikeLifts = lifts.filter((l) => BIKE_LIFT.test(l.tags["aerialway:bicycle"] || l.tags.bicycle || "") && l.geometry.some((p) => inPark([p.lat, p.lon], park)));
    park.why = bikeLifts.length ? `${bikeLifts.map((l) => l.tags.name || "a lift").slice(0, 2).join(" and ")} carr${bikeLifts.length > 1 ? "y" : "ies"} bikes in summer` : LIFT_PARKS[e.tags.name];
    return park.why ? park : null;
  }).filter(Boolean)
    // A known park with no named resort area on the map (WinSport, Calgary: its lift-parks.json entry never took effect and
    // loops at Canada Olympic Park used its lift-served trails, MTB bug hunt pass 5, 2026-12-18): every path whose middle is
    // within r metres of c.
    .concat(KNOWN_PARKS.filter((k) => k.r && box && inBox(k.c, box) && !els.some((e) => e.tags && e.tags.landuse === "winter_sports" && (k.osm || [k.name]).includes(e.tags.name)))
      .map((k) => ({ name: k.name, c: k.c, r: k.r, why: LIFT_WHY })));
}

// ---------- MTB trail networks ----------
// A path open to bikes: not closed to them or to everyone (The Blood and CPR Ridge at Kicking Horse are bicycle=no), not a
// snowmobile trail (Boulder Mountain), not a ski or snowshoe trail unless bikes are allowed on it too (Silver Star's Nordic trails).
const bikeOk = (t) => !/^(no|private)$/.test(t.access || "") && !/^(no|dismount|use_sidepath)$/.test(t.bicycle || "") && t.snowmobile !== "designated"
  && !(t["piste:type"] && !/^(yes|designated|permissive|customers)$/.test(t.bicycle || ""));
// Open to motors or wide like a quad trail (as in classifyTrail() in index.html), unless signed for bikes.
const MOTO_OK = /^(yes|designated|permissive|destination)$/;
const motor = (t) => !/^(designated|customers)$/.test(t.bicycle || "") && (parseFloat(t.width) >= 2 || ["motorcycle", "motor_vehicle", "atv", "ohv", "orv"].some((k) => MOTO_OK.test(t[k] || "")));
// The same exclusions as netOk() in index.html: graded for hiking, signed for walkers (unless signed for bikes too), golf or
// park paths, smooth gravel or pavement, or named or noted as something else.
const NOT_BIKE_NAME = /\b(pedestrian|boardwalk|interpretive|nature walk|stairs?|steps|suspension bridge|crag|snowshoe|skin track|hiking trail|beach access)\b/i;
const NOT_BIKE_NOTE = /\b(hik(e|ing)|walk(ing)?|climbing|motorcycles?|dirt ?bikes?|atvs?|quads?|logging road)\b/i;
const SMOOTH = /^(gravel|fine_gravel|compacted|pebblestone|wood|paved|asphalt|concrete|paving_stones|sett|metal)$/;   // not "unpaved" (Whistler's dirt trails)
const netOk = (t) => !t.sac_scale && !t.golf && (t.foot !== "designated" || t.bicycle === "designated") && t.lit !== "yes"
  && !t.wikipedia && !t.wikidata && !SMOOTH.test(t.surface || "") && !NOT_BIKE_NAME.test(t.name || "")
  && ![t.description, t.note].some((v) => v && NOT_BIKE_NOTE.test(v));
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
// Adds the paths of `rest` ({ w: way, park }) that run among two or more differently named trails of `ways` (within NET_M of points along them,
// not counting a trail of their own name) as tf:net=<two of the names>. One pass: a path added here doesn't count for others.
function addNetwork(rest, ways) {
  const grid = new Map(), cell = (lat, lon) => `${Math.floor(lat / 0.005)}:${Math.floor(lon / 0.007)}`;
  for (const w of Object.values(ways)) {
    const name = w.tags.name || w.tags["mtb:name"] || w.tags["tf:name"];
    if (!name || w.tags.highway === "track" || !/^(path|bridleway|footway|cycleway)$/.test(w.tags.highway || "")) continue;
    for (let i = 0; i < w.g.length; i += 2) {
      const k = cell(w.g[i], w.g[i + 1]);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push([w.g[i], w.g[i + 1], norm(name), name]);
    }
  }
  let n = 0;
  for (const { w, park } of rest) {
    const tags = { ...(w.tags || {}) };
    if (!netOk(tags) || motor(tags)) continue;
    const pts = w.geometry, step = Math.max(1, Math.floor(pts.length / 12)), self = norm(tags.name), found = new Map();
    const idx = [];
    for (let i = 0; i < pts.length; i += step) idx.push(i);
    idx.push(pts.length - 1);
    for (const i of idx) {
      if (found.size >= 2) break;
      const r = Math.floor(pts[i].lat / 0.005), c = Math.floor(pts[i].lon / 0.007);
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) for (const [lat, lon, key, name] of grid.get(`${r + dr}:${c + dc}`) || [])
        if (key !== self && !found.has(key) && metres([pts[i].lat, pts[i].lon], [lat, lon]) <= NET_M) found.set(key, name);
    }
    if (found.size < 2) continue;
    tags["tf:net"] = [...found.values()].slice(0, 2).join("|");
    if (park) tags["tf:park"] = park.name;
    ways[w.id] = { tags, g: simplify(w.geometry).flatMap((p) => [round(p.lat), round(p.lon)]) };
    n++;
  }
  return n;
}
const order = MAIN ? [...ZONES].sort((a, b) => lastBuilt(a) - lastBuilt(b)) : [];   // oldest lists first
let updated = 0, failed = 0;
for (const z of order) {
  if (sameBox(z) && Date.now() - lastBuilt(z) < FRESH_HOURS * 3600e3) { log(`${z.name}: fresh, skipped`); continue; }
  if (outOfTime()) { log(`${z.name}: out of time, keeping last good data`); continue; }
  try {
    const areas = areasOf(z);
    const mode = REC_ZONES[z.id], rec = mode ? await recData(z.box, mode) : null;
    const offIndex = offData(z.box);
    const els = await fetchBox(z.box, areas);
    const all = new Map(els.filter((e) => e.type === "way" && e.tags && e.tags.highway && e.geometry && e.geometry.length > 1
      && inZone(e.geometry.map((p) => [p.lat, p.lon]), z.box, areas)).map((w) => [w.id, w]));
    const rels = els.filter((e) => e.type === "relation" && e.tags && e.tags.route === "mtb");
    const parks = liftParks(els, z.box);
    const longRoutes = rels.filter((r) => (r.members || []).filter((m) => m.type === "way").length > LONG_ROUTE);
    const routeWays = new Set(rels.filter((r) => !longRoutes.includes(r)).flatMap((r) => (r.members || []).filter((m) => m.type === "way").map((m) => m.ref)));
    // Riding areas with few MTB-tagged ways around them, and backcountry areas (own radius): their named paths count too.
    const tagged = [...all.values()].filter((w) => ownMtb(w.tags || {}) || routeWays.has(w.id));
    const sparse = areas.filter((a) => a.r || tagged.filter((w) => w.geometry.some((p) => metres([p.lat, p.lon], a.c) <= AREA_M)).length < SPARSE);
    const ways = {}, routes = {}, rest = [];
    let fromAreas = 0, fromRec = 0, fromLift = 0, fromHand = 0, fromOff = 0;
    const lastWays = (readJson(`mtb-${z.id}.json`) || {}).ways || {};
    for (const w of all.values()) {
      const tags = { ...(w.tags || {}) };
      keepName(w.id, (lastWays[w.id] || {}).tags, tags, root);   // a name removed on the map stays, an old one stays searchable (keep-names.mjs)
      const mid = w.geometry[w.geometry.length >> 1];
      const bikeWay = /^(path|bridleway)$/.test(tags.highway || "") || tags.highway === "footway" && /^(yes|designated|permissive)$/.test(tags.bicycle || "");
      const t = rec && bikeWay && !/^(no|private)$/.test(tags.access || "") ? recMatch(w.geometry, rec.index) : null;
      const park = rec && rec.parks.find((p) => inPark([mid.lat, mid.lon], p));
      const hand = HAND.find((h) => h.ids && h.ids.includes(w.id))   // unnamed trails, by way id
        || tags.name && HAND.find((h) => (h.name ? h.name.toLowerCase() === shownName(tags.name).toLowerCase() : h.nh === nameHash(shownName(tags.name).toLowerCase())) && metres([mid.lat, mid.lon], h.c) <= h.r);
      if (hand) { tags["tf:hand"] = hand.who || hand.src; if (hand.named && !tags.name) tags["tf:name"] = hand.named; fromHand++; }
      else if (!ownMtb(tags) && !routeWays.has(w.id) && !t) {
        // A ski trail network that riders use in summer (summer on its label, e.g. China Ridge, Princeton): its ski trails count too.
        const summerSki = tags["piste:type"] && bikeOk({ ...tags, "piste:type": undefined })
          && sparse.some((a) => a.summer && metres([mid.lat, mid.lon], a.c) <= radius(a));
        if (!bikeWay || !(bikeOk(tags) || summerSki)) continue;
        // An area marked all (a rider says every path in it is a bike trail, e.g. Roberts Creek) counts its unnamed paths too.
        const a = !NOT_BIKE_NAME.test(tags.name || "") && sparse.find((a) => (tags.name || a.all && !motor(tags))
          && (metres([mid.lat, mid.lon], a.c) <= radius(a) || (a.park && park && park.name === a.park)));
        const lp = /^(path|bridleway)$/.test(tags.highway) && !motor(tags) && /^(hiking)?$/.test(tags.sac_scale || "") && !NOT_BIKE_NAME.test(tags.name || "")
          && liftPark(parks, w, tags, offIndex);
        const om = !lp && !a && offIndex && !motor(tags) && !NOT_BIKE_NAME.test(tags.name || "") ? offMatch(w.geometry, tags.name, offIndex) : null;
        if (lp) { tags["tf:lift"] = lp.name; tags["tf:lift-why"] = lp.why; fromLift++; }
        else if (om) {
          tags["tf:offmtb"] = OFF_WHO[om.src] || om.src; fromOff++;
          if (!tags["tf:official"]) tags["tf:official"] = `listed by ${OFF_WHO[om.src] || om.src}${om.name ? ` as “${om.name}”` : ""}, with bikes allowed`;
        }
        else if (!a) { rest.push({ w, park }); continue; }   // maybe in an MTB trail network (below)
        else { tags["tf:area"] = a.name; fromAreas++; }
        if (a && a.official && !/\b(road|rd)\b/i.test(tags.name)) tags["tf:official"] = a.official;
      }
      if (t) {
        tags["tf:rec"] = t.name; tags["tf:rec-id"] = t.id; fromRec++;
        tags["tf:official"] = `part of the ${t.name}, listed by Recreation Sites and Trails BC`;
        if (!tags.name && mode === "all") tags["tf:name"] = t.name;
        if (t.use) tags["tf:rec-use"] = t.use;
        if (t.about) tags["tf:rec-about"] = t.about;
        if (t.closed) tags["tf:rec-closed"] = t.closed;
      }
      // A path with its own MTB tags inside a lift park is a bike park trail too (the 2026-12-04 review found Silver Star's
      // Rockstar, Panorama's Let It Ride and Fernie's Megasaurus in pedal loops): the lifts serve it whatever its tags say.
      if (!tags["tf:lift"] && !hand && bikeWay && !motor(tags) && /^(hiking)?$/.test(tags.sac_scale || "") && !NOT_BIKE_NAME.test(tags.name || "")) {
        const lp2 = liftPark(parks, w, tags, offIndex);
        if (lp2) { tags["tf:lift"] = lp2.name; tags["tf:lift-why"] = lp2.why; fromLift++; }
      }
      if (park) tags["tf:park"] = park.name;
      if (OFFICIAL_ZONES[z.id] && !tags["tf:official"] && !/\b(road|rd)\b/i.test(tags.name || "")) tags["tf:official"] = OFFICIAL_ZONES[z.id];
      ways[w.id] = { tags, g: simplify(w.geometry).flatMap((p) => [round(p.lat), round(p.lon)]) };
    }
    const fromNet = addNetwork(rest, ways);
    rels.filter((r) => !longRoutes.includes(r)).forEach((r) => {
      const ids = (r.members || []).filter((m) => m.type === "way" && ways[m.ref]).map((m) => m.ref);
      if (ids.length) routes[r.id] = { name: (r.tags && (r.tags.name || r.tags.ref)) || "unnamed", ways: ids };
    });
    if (!process.env.FORCE && sameBox(z) && shrunk(Object.keys(lastWays).length, Object.keys(ways).length)) throw new Error(`only ${Object.keys(ways).length} trails where the last list had ${Object.keys(lastWays).length}`);
    writeFileSync(new URL(`mtb-${z.id}.json`, DATA), JSON.stringify({ v: 1, rules: RULES, areas: areasKey(z), builtAt, box: z.box, ways, routes }));
    updated++;
    log(`${z.name}: ${Object.keys(ways).length} trails, ${Object.keys(routes).length} MTB routes` +
      (longRoutes.length ? `; left out long-distance routes ${longRoutes.map((r) => (r.tags && r.tags.name) || r.id).join(", ")}` : "") +
      (sparse.length ? `; ${fromAreas} named paths added in ${sparse.map((a) => a.name).join(", ")} (few bike tags there)` : "") +
      (fromHand ? `; ${fromHand} paths a rider listed (ratings.js)` : "") + (rec ? `; ${fromRec} paths along Recreation Sites and Trails BC trails` : "") + `; ${fromOff} paths along government trails open to bikes` + `; ${fromNet} paths in MTB trail networks` +
      (parks.length ? `; ${fromLift} paths in lift-served bike parks (${parks.map((p) => p.name).join(", ")})` : ""));
  } catch (e) {
    failed++;
    log(`${z.name}: failed (${e.message}), keeping last good data`);
  }
}
if (MAIN) log(`Done in ${Math.round((Date.now() - started) / 60e3)} min: ${updated} updated, ${failed} failed.`);
if (failed && !updated) process.exit(1);
