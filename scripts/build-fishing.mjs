// Monthly job (see .github/workflows/fishing-data.yml): the data files for Fishing, the fourth sport in the sport menu.
//
// Writes these files in data/fishing/, all from free official open data:
//  - stocked.json: lakes, ponds and rivers stocked with fish in the last 3 years, with each release (date or year,
//    species, number, size). BC: the Freshwater Fisheries Society of BC's stocking report (gofishbc.com), placed on the
//    BC Freshwater Atlas lake with the same waterbody id (DataBC FWA_LAKES_POLY) or the fish records for that id
//    (FISS_FISH_OBSRVTN_PNT_SP); each BC water also gets FFSBC's lake facts (f: elevation, size, road, launch,
//    dock, wheelchair access, campsite, washroom, hike-in) from their "where to fish" map pins. Alberta: the yearly fish
//    stocking reports (PDF since 2022, read with pdftotext; the spreadsheets before that give each place's position) and
//    this year's planned trout stocking until the year's final report (open.alberta.ca), with each lake's size from
//    Alberta's fisheries map (FWMIS). Ontario: Fish Stocking Data for Recreational Purposes (Ontario GeoHub), with each
//    lake's size, depth and thermal regime from Ontario's Aquatic Resource Area inventory (LIO). Saskatchewan: the
//    yearly Stocked Waters Guide (PDF), each water placed on the official place name near the guide's location (CGNDB).
//    Manitoba: Manitoba Waterbody Stocking Records, with size, average depth and boat launch from Manitoba's Lake
//    Information for Anglers. New Brunswick: the province's fish stocking map (yearly totals, lake size and deepest
//    point). Nova Scotia: Nova Scotia Fish Hatchery Stocking Records, with size and depth from the Nova Scotia Lake
//    Survey. Quebec, PEI and Newfoundland and Labrador publish no list of stocked waters with numbers.
//  - zones.json: the areas fishing rules are written for, as simplified outlines: BC's fishing regions (DataBC
//    EADM_WLAP_REGION_BND_AREA_SVW), BC's tidal Pacific Fishery Management Areas (DFO_PFMA_STAT_AREA_BDRY_SP),
//    Alberta's Fish Management Zones (fisheries/fisheries_regulations), Ontario's Fisheries Management Zones (LIO) and
//    Quebec's fishing zones with their latest news (peche.faune.gouv.qc.ca).
//  - gauges.json: every active real-time river and lake gauge in Canada (Environment and Climate Change Canada's
//    hydrometric network, api.weather.gc.ca) with its usual flow and water level for each month: the middle of all the
//    monthly means on record, so the app can say if a river is low, normal or high for the time of year.
//  - tides.json: every Canadian Hydrographic Service station with high and low tide predictions (IWLS API).
//  - spots.json: every known public fishing spot in Canada (alex: "add a layer with all the fishing spots"): OpenStreetMap's
//    fishing spots, fishing piers and boat launches (leisure=fishing, fishing=yes/designated, leisure=slipway, read with
//    Overpass for all of Canada) and Ontario's fishing access points (LIO). [lat, lon, kind (0 spot, 1 pier or dock,
//    2 launch), name, facts]. Anglers' own catches and spots are never in it.
//  - walkin.json: stocked lakes in BC and Ontario with no road within 1 km of the shore (see buildWalkin), for the
//    Hidden spots layer.
//  - tidal.json: what you may keep in each BC tidal Pacific Fishery Management Area, read every night from Fisheries and
//    Oceans Canada's area pages (see buildTidal).
//  - eat.json: how many meals a month of each fish are safe, by size, for each lake and river in the provinces' fish
//    eating guides: Ontario's Guide to Eating Ontario Fish (data.ontario.ca, for everyone and for the sensitive
//    population: children under 15 and people who are or may become pregnant or are breastfeeding) and Quebec's Guide
//    de consommation du poisson de pêche sportive en eau douce (donneesquebec.ca, CC-BY 4.0).
// DataBC: Open Government Licence - British Columbia. Alberta: Open Government Licence - Alberta. Ontario: Open
// Government Licence - Ontario. Quebec and DFO: Open Government Licence - Canada / Quebec. Saskatchewan: the guide is a public
// document; CGNDB: Open Government Licence - Canada. Manitoba: OpenMB Information and Data Use Licence. Nova Scotia: Open
// Government Licence - Nova Scotia. New Brunswick: the province's public stocking map, credited in the app. FFSBC stocking report: public
// report, credited in the app. A source that fails keeps its last good data.
//
// Run: node scripts/build-fishing.mjs   (Node 18 or newer, no packages needed; ONLY=stocked|zones|tides|gauges|eat|spots|walkin|boating|tidal|fishlist|qcrules|onrules for one file; the nightly ONLY=stocked also does tidal)

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";

const OUT = new URL("../data/fishing/", import.meta.url);
const UA = "trail-finder fishing data (https://github.com/allduf/trail-finder)";
const WFS = "https://openmaps.gov.bc.ca/geo/pub/wfs";
const ONLY = process.env.ONLY || "";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });
const encode = (g) => g.map((r) => { const out = []; let pa = 0, po = 0; for (let i = 0; i < r.length; i += 2) { const a = Math.round(r[i] * 1e4), o = Math.round(r[i + 1] * 1e4); out.push(a - pa, o - po); pa = a; po = o; } return out; });
const readOld = (name) => { try { return JSON.parse(readFileSync(new URL(name, OUT), "utf8")); } catch { return null; } };
const save = (name, j) => { const s = JSON.stringify(j); writeFileSync(new URL(name, OUT), s); log(`  ${name}: ${(s.length / 1024).toFixed(0)} KB`); };

async function get(url, { json = true, tries = 4, body } = {}) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA, Accept: json ? "application/json" : "*/*" }, signal: AbortSignal.timeout(240000), ...(body ? { method: "POST", body } : {}) });
      if (!json) { if (!res.ok) throw new Error(`HTTP ${res.status}`); return Buffer.from(await res.arrayBuffer()); }
      const text = await res.text();
      if (!res.ok || !/^\s*[[{]/.test(text)) throw new Error(`HTTP ${res.status}: ${text.slice(0, 200).replace(/\s+/g, " ")}`);
      return JSON.parse(text);
    } catch (e) {
      lastErr = e; log(`    ${String(e.message).slice(0, 120)}; trying again`);
      if (/HTTP 4\d\d/.test(e.message)) break;
      await sleep(6000 * (i + 1));
    }
  }
  throw lastErr;
}
async function databc(layer, props, where = "") {
  const out = [];
  for (let start = 0; ; start += 2000) {
    const p = new URLSearchParams({ service: "WFS", version: "2.0.0", request: "GetFeature", typeName: `pub:${layer}`, outputFormat: "application/json",
      srsName: "EPSG:4326", count: "2000", startIndex: String(start), sortBy: "OBJECTID" });
    if (props) p.set("propertyName", props);
    if (where) p.set("CQL_FILTER", where);
    const fc = await get(`${WFS}?${p}`);
    out.push(...(fc.features || []));
    if (!fc.features || fc.features.length < 2000) break;
  }
  return out;
}
async function arcgis(layer, fields, where = "1=1", offset = 0.002, oid = null) {
  const out = [];
  for (let start = 0; ; start += 500) {
    const p = new URLSearchParams({ where, outFields: fields.join(","), outSR: "4326", f: "geojson", resultOffset: String(start), resultRecordCount: "500", returnGeometry: "true" });
    if (oid != null) { p.delete("where"); p.delete("resultOffset"); p.delete("resultRecordCount"); p.set("objectIds", String(oid)); }
    if (offset) { p.set("maxAllowableOffset", String(offset)); p.set("geometryPrecision", "4"); }
    const fc = await get(`${layer}/query?${p}`);
    out.push(...(fc.features || []));
    if (oid != null || !fc.features || fc.features.length < 500) break;
  }
  return out;
}

// ---------- geometry ----------
function simplify(pts, tol) {
  if (pts.length < 5) return pts;
  const k = Math.cos((pts[0][1] * Math.PI) / 180), keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const ax = pts[a][0] * k, ay = pts[a][1], bx = pts[b][0] * k, by = pts[b][1], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    let best = -1, bi = -1;
    for (let i = a + 1; i < b; i++) {
      const px = pts[i][0] * k, py = pts[i][1];
      let t = L2 ? ((px - ax) * dx + (py - ay) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(px - ax - t * dx, py - ay - t * dy);
      if (d > best) { best = d; bi = i; }
    }
    if (best > tol) { keep[bi] = 1; stack.push([a, bi], [bi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
// Join polygons that share borders into one outline (Nova Scotia's counties into its fishing areas): every edge two of
// them share, either way round, is an inside border and goes; the edges left are joined end to end into rings. Rings
// that don't close, or that come in matching pairs (an enclave drawn both as a hole and as its own piece, with slightly
// different points), and slivers, are inside borders too.
function dissolve(polys) {
  const key = (p) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`, edges = new Map(), from = new Map(), out = [];
  for (const poly of polys) for (const r of poly) for (let i = 0; i + 1 < r.length; i++) {
    const a = key(r[i]), b = key(r[i + 1]);
    if (a === b) continue;
    if (edges.has(b + "|" + a)) edges.delete(b + "|" + a); else edges.set(a + "|" + b, [r[i], r[i + 1]]);
  }
  for (const [k, e] of edges) { const a = k.split("|")[0]; if (!from.has(a)) from.set(a, []); from.get(a).push(e); }
  for (const [start, list] of from) while (list.length) {
    const ring = [list[0][0]];
    for (let e = list.shift(); e;) {
      ring.push(e[1]);
      const k = key(e[1]);
      if (k === start) break;
      e = (from.get(k) || []).shift();
    }
    if (ring.length > 3 && key(ring[0]) === key(ring[ring.length - 1])) out.push(ring);
  }
  const area = (r) => { let a = 0; for (let i = 0; i + 1 < r.length; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return Math.abs(a / 2); };
  const len = (r) => { let l = 0; for (let i = 0; i + 1 < r.length; i++) l += Math.hypot(r[i + 1][0] - r[i][0], r[i + 1][1] - r[i][1]); return l; };
  // tiny rings and thin slivers between two borders that almost match (a real island is far rounder)
  const sized = out.map((r) => [r, area(r)]).filter(([r, a]) => a > 1e-5 && 4 * Math.PI * a / len(r) ** 2 > 0.002);
  return { type: "Polygon", coordinates: sized.filter(([, a], i) => !sized.some(([, b], j) => j !== i && Math.abs(a - b) < a * 0.01)).map(([r]) => r) };
}
const r4 = (n) => Math.round(n * 1e4) / 1e4;
function rings(geom, tol, minArea = 0) {
  if (!geom) return [];
  const polys = geom.type === "MultiPolygon" ? geom.coordinates : geom.type === "Polygon" ? [geom.coordinates] : [];
  return polys.flatMap((poly) => poly.map((ring) => {
    const pts = simplify(ring, tol);
    if (pts.length < 4) return null;
    if (minArea) { let a = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1]); if (Math.abs(a / 2) < minArea) return null; }
    const flat = [];
    for (const [x, y] of pts) flat.push(r4(y), r4(x));
    return flat;
  }).filter(Boolean));
}
function bbox(g) {
  let s = 90, w = 180, n = -90, e = -180;
  for (const r of g) for (let i = 0; i < r.length; i += 2) { s = Math.min(s, r[i]); n = Math.max(n, r[i]); w = Math.min(w, r[i + 1]); e = Math.max(e, r[i + 1]); }
  return [s, w, n, e].map(r4);
}
// A label point well inside a polygon's biggest ring: its vertices' middle, or the ring's first point.
function centre(geom) {
  const polys = geom.type === "MultiPolygon" ? geom.coordinates : geom.type === "Polygon" ? [geom.coordinates] : [];
  let best = null, bestN = 0;
  for (const p of polys) if (p[0] && p[0].length > bestN) { best = p[0]; bestN = p[0].length; }
  if (!best) return null;
  let x = 0, y = 0; for (const [a, b] of best) { x += a; y += b; }
  return [r4(y / best.length), r4(x / best.length)];
}

const now = new Date(), since = new Date(now.getFullYear() - 3, now.getMonth(), 1);
const iso = (d) => d.toISOString().slice(0, 10);
const title = (s) => String(s || "").toLowerCase().replace(/(^|[\s\-'(/])([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(Of|The|And|De|Du|La|Le|Des)\b/g, (w) => w.toLowerCase()).replace(/^./, (c) => c.toUpperCase()).replace(/'S\b/g, "'s");

// ---------- stocking ----------
const SPN = [], STN = [];   // species and size names; each release names them by their place in these lists
const SAME = { "Westslope Cutthroat": "Westslope Cutthroat Trout", "Eastern Brook Trout": "Brook Trout", "Coastal Cutthroat (Anadromous)": "Coastal Cutthroat Trout (sea-run)" };
const stCode = (s) => { s = String(s || "").trim(); let i = STN.indexOf(s); if (i < 0) { i = STN.length; STN.push(s); } return i; };
function spCode(name) {
  let n = title(name).replace(/\s+/g, " ").trim();
  n = SAME[n] || n;
  let i = SPN.indexOf(n);
  if (i < 0) { i = SPN.length; SPN.push(n); }
  return i;
}

let bcPinsOk = false;   // the FFSBC map pins came back this run (stockBC)
async function stockBC() {
  const url = `https://www.gofishbc.com/wp-json/ffsbc-stocking/v1/releases?start=${iso(since)}&end=${iso(now)}&sort=date&dir=desc&page=1&per_page=all`;
  const j = await get(url);
  const rows = j.rows || [];
  log(`  BC releases: ${rows.length}`);
  const by = new Map();
  for (const r of rows) {
    if (!r.wbid) continue;
    const w = by.get(r.wbid) || by.set(r.wbid, { name: title(r.water), town: title(r.town), rel: [] }).get(r.wbid);
    w.rel.push([r.date, spCode(r.species), r.qty || 0, [r.stage, r.strain, r.ploidy].filter(Boolean).join(", ")]);
  }
  // Where each one is: the Freshwater Atlas lake with that id, else the middle of the fish records for it.
  const ids = [...by.keys()], at = new Map();
  for (let i = 0; i < ids.length; i += 60) {
    const list = ids.slice(i, i + 60).map((s) => `'${s.replace(/'/g, "''")}'`).join(",");
    try {
      const lakes = await databc("WHSE_BASEMAPPING.FWA_LAKES_POLY", "WATERBODY_KEY_GROUP_CODE_50K,GNIS_NAME_1,AREA_HA,GEOMETRY", `WATERBODY_KEY_GROUP_CODE_50K IN (${list})`);
      for (const f of lakes) {
        const k = f.properties.WATERBODY_KEY_GROUP_CODE_50K, c = f.geometry && centre(f.geometry), a = f.properties.AREA_HA || 0;
        if (c && (!at.has(k) || at.get(k).a < a)) at.set(k, { c, a, n: f.properties.GNIS_NAME_1 });
      }
    } catch (e) { log(`    lakes: ${e.message}`); }
  }
  // A river stocked under a whole watershed group's id (00000SQAM: the Squamish group) is the named stream in that group,
  // at its lowest point (its mouth, or where it leaves the group): the middle of all the group's fish records put the
  // Seymour River north of Squamish, 45 km off (Fishing review B1, 2026-12-10). Elevation is each point's third number.
  for (const k of ids.filter((x) => !at.has(x) && /^00000[A-Z]{4}$/.test(x))) {
    const nm = by.get(k).name;
    if (!/\b(river|creek)\b/i.test(nm)) continue;
    try {
      const segs = await databc("WHSE_BASEMAPPING.FWA_STREAM_NETWORKS_SP", "GNIS_NAME,GEOMETRY", `strToUpperCase(GNIS_NAME)='${nm.toUpperCase().replace(/'/g, "''")}' AND WATERSHED_GROUP_CODE='${k.slice(5)}'`);
      const pts = segs.flatMap((f) => (f.geometry && f.geometry.type === "LineString" ? f.geometry.coordinates : f.geometry && f.geometry.type === "MultiLineString" ? f.geometry.coordinates.flat() : []));
      const low = pts.filter((c) => Number.isFinite(c[2])).reduce((a, c) => (!a || c[2] < a[2] ? c : a), null);
      if (low) at.set(k, { c: [r4(low[1]), r4(low[0])] }); else log(`    stream ${nm} (${k}): not found in the Freshwater Atlas, placed by its fish records`);
    } catch (e) { log(`    stream ${nm}: ${e.message}`); }
  }
  const missing = ids.filter((k) => !at.has(k));
  for (let i = 0; i < missing.length; i += 40) {
    const list = missing.slice(i, i + 40).map((s) => `'${s.replace(/'/g, "''")}'`).join(",");
    try {
      const pts = await databc("WHSE_FISH.FISS_FISH_OBSRVTN_PNT_SP", "WATERBODY_IDENTIFIER,GEOMETRY", `WATERBODY_IDENTIFIER IN (${list})`);
      const g = new Map();
      for (const f of pts) { const k = f.properties.WATERBODY_IDENTIFIER, c = f.geometry?.coordinates; if (!c) continue; (g.get(k) || g.set(k, []).get(k)).push(c); }
      for (const [k, cs] of g) { cs.sort((a, b) => a[0] - b[0]); const x = cs[cs.length >> 1][0]; cs.sort((a, b) => a[1] - b[1]); const y = cs[cs.length >> 1][1]; at.set(k, { c: [r4(y), r4(x)] }); }
    } catch (e) { log(`    fish records: ${e.message}`); }
  }
  // The FFSBC "where to fish" map pins: lake facts (elevation, size, road, launch, dock...) by the stocking report id
  // each pin links to, else by name; and, last resort, where a water is.
  let pins = [];
  try { pins = await get("https://www.gofishbc.com/wp-json/wpgmza/v1/markers"); } catch (e) { log(`    map pins: ${e.message}`); }
  bcPinsOk = Array.isArray(pins) && pins.length > 100;
  const key = (n) => String(n).toUpperCase().replace(/ (LAKE|POND)$/, "").trim();
  const factsById = new Map(), pinsByName = new Map();
  for (const p of Array.isArray(pins) ? pins : []) {
    const cf = Object.fromEntries((p.custom_field_data || []).map((f) => [f.name, String(f.value || "").trim()]));
    const wbid = (/wbid=([A-Z0-9]+)/.exec(cf["Stocking Report Link"] || "") || [])[1];
    const num = (v) => { const n = parseFloat(String(v || "").replace(/,/g, "")); return Number.isFinite(n) && n > 0 ? n : 0; };
    const yes = (n) => /^yes/i.test(cf[n] || "");
    // [elevation m, area ha, road 2 or 4 (WD), flags: b boat launch, d fishing dock, a wheelchair access, c campsite, w washroom, h hike-in]
    const f = [Math.round(num(cf.Elevation)), num(cf["Surface Area"]), /4WD/i.test(cf["Road Access"]) ? 4 : /2WD/i.test(cf["Road Access"]) ? 2 : 0,
      [["Boat Launch", "b"], ["Fishing Dock", "d"], ["Wheelchair Access", "a"], ["Campsite", "c"], ["Washroom", "w"], ["Hike-in Required", "h"]].filter(([n]) => yes(n)).map(([, k]) => k).join("")];
    const ll = [r4(+p.lat), r4(+p.lng)];
    if (wbid && !factsById.has(wbid)) factsById.set(wbid, f);
    (pinsByName.get(key(p.title)) || pinsByName.set(key(p.title), []).get(key(p.title))).push({ ll, f });
  }
  log(`    map pins: ${pins.length || 0}, with a stocking id: ${factsById.size}`);
  const pinNear = (name, c) => (pinsByName.get(key(name)) || []).find((x) => !c || Math.abs(x.ll[0] - c[0]) < 0.03 && Math.abs(x.ll[1] - c[1]) < 0.045);
  // By name only when one pin has that name: two "Twin" lakes can't tell where this one is.
  const unplaced = ids.filter((x) => !at.has(x));
  for (const k of unplaced) { const pn = pinsByName.get(key(by.get(k).name)); if (pn && pn.length === 1) at.set(k, { c: pn[0].ll }); }
  if (unplaced.length) log(`    placed by a map pin's name: ${unplaced.filter((k) => at.has(k)).length} of ${unplaced.length}`);
  const out = [];
  for (const [k, w] of by) {
    const p = at.get(k); if (!p) continue;
    const name = /\b(lake|pond|river|creek|reservoir|slough|marsh)\b|^lac\b/i.test(w.name) ? w.name : `${w.name} Lake`;
    const f = factsById.get(k) || pinNear(w.name, p.c)?.f;
    out.push({ n: name, p: "bc", c: p.c, id: k, t: w.town, r: w.rel, ...(f && (f[0] || f[1] || f[2] || f[3]) ? { f } : {}) });
  }
  log(`  BC lake facts: ${out.filter((w) => w.f).length}`);
  log(`  BC waters: ${out.length} of ${by.size} placed`);
  return out;
}

// A small .zip reader (no packages): every file in it, by name.
async function unzip(buf) {
  const { inflateRawSync } = await import("node:zlib");
  const files = {};
  for (let i = buf.length - 22; i >= 0; i--) if (buf.readUInt32LE(i) === 0x06054b50) {
    let p = buf.readUInt32LE(i + 16); const n = buf.readUInt16LE(i + 10);
    for (let k = 0; k < n; k++) {
      const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), el = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
      const name = buf.slice(p + 46, p + 46 + nl).toString();
      const lnl = buf.readUInt16LE(off + 26), lel = buf.readUInt16LE(off + 28), data = buf.slice(off + 30 + lnl + lel, off + 30 + lnl + lel + csize);
      files[name] = method === 8 ? inflateRawSync(data) : data;
      p += 46 + nl + el + cl;
    }
    break;
  }
  return files;
}
// A small .xlsx reader: the first sheet's rows as arrays of cell values.
async function xlsxRows(buf) {
  const files = await unzip(buf);
  const xml = (n) => (files[n] ? files[n].toString("utf8") : "");
  const unx = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
  const shared = [...xml("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => unx([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join("")));
  const sheet = xml("xl/worksheets/sheet1.xml");
  const col = (ref) => { let c = 0; for (const ch of ref.replace(/\d+/g, "")) c = c * 26 + ch.charCodeAt(0) - 64; return c - 1; };
  return [...sheet.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map((m) => {
    const row = [];
    for (const c of m[1].matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const v = (c[3] || "").match(/<v>([\s\S]*?)<\/v>/), is = (c[3] || "").match(/<t[^>]*>([\s\S]*?)<\/t>/);
      row[col(c[1])] = /t="s"/.test(c[2]) && v ? shared[+v[1]] : /t="inlineStr"/.test(c[2]) && is ? unx(is[1]) : v ? (isNaN(+v[1]) ? unx(v[1]) : +v[1]) : null;
    }
    return row;
  });
}
const excelDay = (n) => (typeof n === "number" ? iso(new Date(Date.UTC(1899, 11, 30) + n * 864e5)) : String(n || "").slice(0, 10));

// Alberta's fish stocking report for each year (open.alberta.ca "fish-stocking-list"): a PDF only since 2022, one row
// per release: waterbody (official name, and from 2025 back a common name), its legal land location (ATS quarter
// section), species, strain, genotype, average length, number and date. Read with pdftotext -layout (poppler-utils): a
// long name wraps onto the next lines in its own column, an ATS can wrap its meridian ("SW15-106-12-" then "W5").
const AB_MON = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };
const AB_GENO = { "2N": "Diploid", "3N": "Triploid", AF2N: "All Female Diploid", AF3N: "All Female Triploid" };
function parseAbReport(txt) {
  const segs = (s) => [...s.matchAll(/\S+(?: \S+)*/g)].map((m) => ({ at: m.index, t: m[0] }));
  const ROW = /^(\s+\S.*?)\s{2,}((?:[NS][EW]|L\d{1,2}-)?\d{1,2}-\d{1,3}-\d{1,2}-(?:W[4-6])?)\s+([A-Z]{4})\s+(.*?)\s+((?:AF)?[23]N)\s+([\d.]+)\s+([\d,]+)\s+(\d{1,2})-([A-Z][a-z]{2})-(\d{2})\s*$/;
  const rows = [];
  let bad = 0, last = null;
  for (const line of txt.split(/\r?\n/)) {
    const m = ROW.exec(line);
    if (m) {
      last = { names: segs(m[1]), atsAt: line.indexOf(m[2], m[1].length), ats: m[2], sp: m[3], geno: m[5], len: +m[6], n: +m[7].replace(/,/g, ""), date: `20${m[10]}-${String(AB_MON[m[9]] || 0).padStart(2, "0")}-${m[8].padStart(2, "0")}` };
      rows.push(last);
      continue;
    }
    if (/\d{1,2}-[A-Z][a-z]{2}-\d{2}\s*$/.test(line)) { bad++; last = null; continue; }   // a release line the pattern missed
    if (/for more information|©|classification:|fish stocking report|^\s*total\b.*\bstocked\b|stocked to date/i.test(line)) { last = null; continue; }   // the page's footer, the report's totals
    if (!last) continue;
    const ss = segs(line);
    if (!ss.length) { last = null; continue; }
    for (const x of ss) {
      const nm = last.names.find((y) => Math.abs(y.at - x.at) <= 2);
      if (nm) nm.t += " " + x.t;
      else if (/^W[4-6]$/.test(x.t) && /-$/.test(last.ats) && Math.abs(x.at - last.atsAt) < 12) last.ats += x.t;
    }
  }
  return {
    bad,
    rows: rows.filter((r) => /W[4-6]$/.test(r.ats) && !/-00-/.test(r.date)).map(({ names, atsAt, ...r }) => {
      const [off, com] = names.map((x) => x.t.replace(/\s+/g, " ").trim());
      return { ...r, name: com && !/^unnamed$/i.test(com) ? com : off };
    }),
  };
}
const AB_SP = { RNTR: "Rainbow Trout", WSCT: "Westslope Cutthroat Trout", BKTR: "Brook Trout", BNTR: "Brown Trout", TGTR: "Tiger Trout", CTTR: "Cutthroat Trout", LKTR: "Lake Trout", ARGR: "Arctic Grayling", GOLD: "Golden Trout", BLTR: "Bull Trout", WALL: "Walleye", GDTR: "Golden Trout", BRTR: "Brook Trout" };
// The middle of an ATS quarter section ("NE29-8-4-W4"), from Alberta's township system map (base/alberta_township_system).
async function atsCentres(list) {
  const ATS = "https://geospatial.alberta.ca/titan/rest/services/base/alberta_township_system/MapServer/4/query";
  const out = new Map();
  const parts = list.map((a) => [a, /^([NS][EW])(\d+)-(\d+)-(\d+)-W(\d)$/.exec(a)]).filter(([, m]) => m);
  for (let i = 0; i < parts.length; i += 25) {
    const where = parts.slice(i, i + 25).map(([, m]) => `(M=${+m[5]} AND RGE=${+m[4]} AND TWP=${+m[3]} AND SEC=${+m[2]} AND QS='${m[1]}')`).join(" OR ");
    try {
      const j = await get(`${ATS}?${new URLSearchParams({ where, outFields: "M,RGE,TWP,SEC,QS,DESCRIPTOR", returnGeometry: "true", outSR: "4326", maxAllowableOffset: "0.0005", f: "json" })}`);
      for (const f of j.features || []) {
        const a = f.attributes; if (/^RA\b/.test(a.DESCRIPTOR || "")) continue;   // the road allowance strip, not the quarter
        const xs = (f.geometry?.rings || []).flat(); if (!xs.length) continue;
        const lat = (Math.min(...xs.map((p) => p[1])) + Math.max(...xs.map((p) => p[1]))) / 2, lon = (Math.min(...xs.map((p) => p[0])) + Math.max(...xs.map((p) => p[0]))) / 2;
        out.set(`${a.QS}${a.SEC}-${a.TWP}-${a.RGE}-W${a.M}`, [r4(lat), r4(lon)]);
      }
    } catch (e) { log(`    ATS map: ${e.message}`); }
  }
  return out;
}
const abKey = (n) => String(n || "").toLowerCase().replace(/\(.*?\)/g, "").replace(/\b(lake|pond|reservoir|the)\b/g, "").replace(/[^a-z0-9]+/g, "");
let abFacts = false;   // Alberta lake sizes came back this run
async function stockAB() {
  const ckan = (id) => get(`https://open.alberta.ca/api/3/action/package_show?id=${id}`).then((j) => j.result.resources);
  const waters = [];
  const km2 = (a, b) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos((a[0] * Math.PI) / 180)) * 111;
  // The same water: the same legal land location ("Slawuta Lake" is "Bonnyville Town Pond (Slawuta Lake)" another year)
  // unless the names tell two lakes apart (Lower and Upper Champion Lake, Md Peace Pond #1 and #2 share a quarter
  // section), or the same name within 3 km.
  const side = (n) => (String(n || "").replace(/^.*\((.+)\).*$/, "$1").toLowerCase().match(/\b(lower|upper|middle|north|south|east|west|\d+)\b/g) || []).sort().join(",");
  const find = (name, c, ats) => waters.find((w) => side(w.n) === side(name) && ((ats && w.ats === ats) || (abKey(w.n) === abKey(name) && km2(w.c, c) < 3)));
  const add = (name, c, rel, ats, wb) => {
    if (!c || !isFinite(c[0]) || !isFinite(c[1]) || !name) return;
    let w = find(name, c, ats);
    if (!w) waters.push(w = { n: /[a-z]/.test(name) ? String(name).trim().replace(/(?!^)\b(Of|The|And)\b/g, (x) => x.toLowerCase()) : title(name), p: "ab", c: [r4(c[0]), r4(c[1])], r: [] });   // the PDFs' names are already written in capitals and small letters
    if (ats && !w.ats) w.ats = ats;
    if (wb && !w.wb) w.wb = wb;
    w.r.push(rel);
  };
  // Where each legal land location is, from the spreadsheet reports (they have latitude and longitude, the PDFs don't).
  const atsAt = new Map();
  const old = [];
  try {
    const res = (await ckan("fish-stocking-report")).filter((r) => /xlsx|csv/i.test(r.format)).sort((a, b) => String(b.name).localeCompare(String(a.name)));
    const recent = res.filter((r) => { const y = +(String(r.name).match(/20\d\d/) || [0])[0]; return y >= now.getFullYear() - 6; }).slice(0, 2);
    for (const r of recent) {
      const buf = await get(r.url, { json: false });
      let rows;
      if (/xlsx/i.test(r.format)) rows = await xlsxRows(buf);
      else rows = buf.toString("utf8").split(/\r?\n/).map((l) => l.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map((c) => c.replace(/,$/, "").replace(/^"|"$/g, "").replace(/""/g, '"')));
      const head = rows.findIndex((x) => x && x.some((c) => /latitude/i.test(String(c))));
      if (head < 0) continue;
      const h = rows[head].map((c) => String(c || "").toLowerCase());
      const ix = (re) => h.findIndex((c) => re.test(c));
      const iD = ix(/stocking date|^date/), iN = ix(/official name/), iC = ix(/common name/), iLa = ix(/latitude/), iLo = ix(/longitude/), iS = ix(/species common/), iQ = ix(/^number/), iL = ix(/average length/), iG = ix(/genotype/), iA = ix(/ats/), iW = ix(/waterbody id/);
      let n = 0;
      for (const row of rows.slice(head + 1)) {
        if (!row || row[iLa] == null) continue;
        const c = [+row[iLa], +row[iLo]];
        if (iA >= 0 && row[iA] && isFinite(c[0])) atsAt.set(String(row[iA]).trim(), c);
        const sp = row[iS]; if (!sp) continue;
        old.push([row[iC] || row[iN], c, [excelDay(row[iD]), spCode(sp), +row[iQ] || 0, [row[iL] ? `${row[iL]} cm` : "", AB_GENO[String(row[iG] || "").trim()] || row[iG] || ""].filter(Boolean).join(", ")], iA >= 0 ? String(row[iA] || "").trim() : "", iW >= 0 ? +row[iW] || 0 : 0]);
        n++;
      }
      log(`  Alberta ${r.name}: ${n} releases`);
    }
  } catch (e) { log(`  Alberta report: ${e.message}`); }
  // The PDF reports: every release since the start of the 3-year window.
  const final = new Set();
  let pdfRows = 0;
  try {
    const { execFileSync } = await import("node:child_process");
    const { tmpdir } = await import("node:os");
    const res = (await ckan("fish-stocking-list")).filter((r) => /pdf/i.test(r.format)).map((r) => ({ ...r, y: +(String(r.name).match(/20\d\d/) || [0])[0] })).filter((r) => r.y >= since.getFullYear());
    const tmp = `${tmpdir()}/ab-stocking.pdf`;
    const rel = [];
    for (const r of res) {
      try {   // one year's report failing keeps the other years
        writeFileSync(tmp, await get(r.url, { json: false }));
        const txt = execFileSync("pdftotext", ["-layout", tmp, "-"], { maxBuffer: 64 << 20 }).toString();
        if (/stocking report\s*-\s*final/i.test(txt.slice(0, 600))) final.add(String(r.y));
        const { rows, bad } = parseAbReport(txt);
        log(`  Alberta ${r.y} report (PDF): ${rows.length} releases${bad ? `, ${bad} lines not read` : ""}${final.has(String(r.y)) ? ", final" : ""}`);
        rel.push(...rows.filter((x) => x.date >= iso(since)));
      } catch (e) { log(`  Alberta ${r.y} report (PDF): ${e.message}`); }
    }
    const need = [...new Set(rel.map((x) => x.ats))].filter((a) => !atsAt.has(a));
    const qs = await atsCentres(need);
    log(`  Alberta places from the ATS map: ${qs.size} of ${need.length}`);
    for (const x of rel) {
      const c = atsAt.get(x.ats) || qs.get(x.ats); if (!c) continue;
      add(x.name, c, [x.date, spCode(AB_SP[x.sp] || x.sp), x.n, [x.len ? `${Math.round(x.len * 10) / 10} cm` : "", AB_GENO[x.geno] || ""].filter(Boolean).join(", ")], x.ats);
      pdfRows++;
    }
  } catch (e) { log(`  Alberta PDF reports: ${e.message}`); }
  // No PDF read (pdftotext missing, every report failing): last time's Alberta data stays (buildStocked).
  if (!pdfRows) throw new Error("no stocking report PDF could be read");
  // The spreadsheet releases inside the 3-year window (none once the window passes 2021).
  for (const [name, c, rel, ats, wb] of old) if (rel[0] >= iso(since)) add(name, c, rel, ats, wb);
  // This year's planned trout stocking (lake, species, size, number and the planned week), until that year's final report.
  try {
    const res = (await ckan("planned-trout-stocking")).filter((r) => /xlsx/i.test(r.format)).sort((a, b) => String(b.name).localeCompare(String(a.name)));
    const r = res[0];
    if (r) {
      const year = (String(r.name).match(/20\d\d/) || [now.getFullYear()])[0];
      if (final.has(String(year))) log(`  Alberta planned ${year}: the final report is out, planned dates left out`);
      else {
        const rows = await xlsxRows(await get(r.url, { json: false }));
        const head = rows.findIndex((x) => x && x.some((c) => /latitude/i.test(String(c))));
        let n = 0;
        for (const row of rows.slice(head + 1)) {
          if (!row || row[2] == null || !row[1]) continue;
          const sp = AB_SP[String(row[4]).trim()] || String(row[4] || "").trim();
          add(row[1], [+row[2], +row[3]], [`${year} planned${row[7] ? ": " + String(row[7]).trim() : ""}`, spCode(sp), +row[6] || 0, String(row[5] || "").trim()]);
          n++;
        }
        log(`  Alberta planned ${year}: ${n}`);
      }
    }
  } catch (e) { log(`  Alberta planned: ${e.message}`); }
  // Lake size from Alberta's fisheries map (FWMIS hydrography, fisheries/fwmis_hydrography): the waterbody with the
  // report's waterbody id, else the one at the spot whose name matches.
  const FW = "https://geospatial.alberta.ca/titan/rest/services/fisheries/fwmis_hydrography/MapServer/1/query";
  // A big lake or reservoir can be drawn in a few parts with the same WB_ID (McGregor Lake): its size is all of them.
  let nf = 0, fwFailed = 0;
  const fwQuery = (p) => get(`${FW}?${new URLSearchParams({ ...p, outFields: "WB_ID,OFFICIAL_NM,COMMON_NM,Feature_Type,Shape.STArea()", returnGeometry: "false", f: "json" })}`, { tries: 2 })
    .then((j) => (j.features || []).map((f) => f.attributes).filter((a) => /^(LAKE|RESERVOIR|POND)/i.test(a.Feature_Type || "LAKE") && a["Shape.STArea()"] > 0));
  await pool(waters, 6, async (w) => {
    try {
      const fs = await fwQuery(w.wb ? { where: `WB_ID=${w.wb}` } : { where: "1=1", geometry: `${w.c[1]},${w.c[0]}`, geometryType: "esriGeometryPoint", inSR: "4326", spatialRel: "esriSpatialRelIntersects", distance: "500", units: "esriSRUnit_Meter" });
      const same = (a) => [a.OFFICIAL_NM, a.COMMON_NM].some((n) => n && abKey(n) && abKey(n) === abKey(w.n));
      const ids = [...new Set((w.wb ? fs : fs.filter(same)).map((a) => a.WB_ID))];
      if (ids.length !== 1) return;
      const parts = w.wb ? fs : await fwQuery({ where: `WB_ID=${+ids[0]}` });
      const ha = parts.filter((a) => a.WB_ID === ids[0]).reduce((s, a) => s + a["Shape.STArea()"], 0) / 1e4;
      if (ha > 0) { w.f = [0, ha >= 10 ? Math.round(ha) : Math.round(ha * 10) / 10, 0, ""]; nf++; }
    } catch { fwFailed++; }
  });
  abFacts = nf > 20 && !fwFailed;   // any lookup that failed: those lakes keep last time's size
  log(`  Alberta lake sizes: ${nf} of ${waters.length}`);
  return waters.map(({ ats, wb, ...w }) => w);
}

let onFacts = false;   // Ontario lake facts came back this run
async function stockON() {
  const S = "https://services1.arcgis.com/TJH5KDher0W13Kgo/arcgis/rest/services/FishStockingDataForRecreationalPurposes/FeatureServer/0";
  const rows = [];
  for (let start = 0; ; start += 1000) {
    const p = new URLSearchParams({ where: `Stocking_Year>=${since.getFullYear()}`, outFields: "Stocking_Year,Species,Official_Waterbody_Name,Unoffcial_Waterbody_Name,Waterbody_Location_Identifier,Developmental_Stage,Number_of_Fish_Stocked,Latitude,Longitude,Geographic_Township", f: "json", resultOffset: String(start), resultRecordCount: "1000", returnGeometry: "false", orderByFields: "ObjectId" });
    const j = await get(`${S}/query?${p}`);
    rows.push(...(j.features || []).map((f) => f.attributes));
    if (!j.features || !j.features.length || (!j.exceededTransferLimit && j.features.length < 1000)) break;
  }
  log(`  Ontario releases: ${rows.length}`);
  const by = new Map();
  for (const a of rows) {
    if (a.Latitude == null || a.Longitude == null) continue;
    const name = a.Official_Waterbody_Name || a.Unoffcial_Waterbody_Name || "Unnamed water";
    const k = `${name}|${(+a.Latitude).toFixed(3)}|${(+a.Longitude).toFixed(3)}`;
    const w = by.get(k) || by.set(k, { n: name, p: "on", c: [r4(+a.Latitude), r4(+a.Longitude)], t: title(a.Geographic_Township || ""), r: [] }).get(k);
    if (!w.id && a.Waterbody_Location_Identifier) w.id = String(a.Waterbody_Location_Identifier).trim();
    w.r.push([String(a.Stocking_Year), spCode(a.Species), a.Number_of_Fish_Stocked || 0, a.Developmental_Stage || ""]);
  }
  const out = [...by.values()];
  // Lake facts from Ontario's Aquatic Resource Area inventory (LIO Open07/2, the lake facts Fish ON-Line shows), by the
  // waterbody id the stocking data gives: surface area, deepest and average depth, and thermal regime (cold, cool or
  // warm water). A lake split into parts with different numbers gets none: better nothing than the wrong part's.
  // f = [0, ha, 0, "", deepest m, average m, thermal c/o/w]
  const ARA = "https://ws.lioservices.lrc.gov.on.ca/arcgis2/rest/services/LIO_OPEN_DATA/LIO_Open07/MapServer/2/query";
  const ids = [...new Set(out.map((w) => w.id).filter((x) => /^[\w-]+$/.test(x || "")))];
  const facts = new Map();
  let asked = 0;
  for (let i = 0; i < ids.length; i += 100) {
    const where = `WATERBODY_TYPE='Lake or Pond' AND WATERBODY_LID IN (${ids.slice(i, i + 100).map((x) => `'${x}'`).join(",")})`;
    try {
      const j = await get(ARA, { tries: 3, body: new URLSearchParams({ where, outFields: "WATERBODY_LID,SURFACE_AREA,MAXIMUM_DEPTH,MEAN_DEPTH,THERMAL_REGIME", returnGeometry: "false", f: "json" }) });   // POST: a long id list
      asked++;
      const seg = new Map();
      for (const f of j.features || []) { const a = f.attributes; (seg.get(a.WATERBODY_LID) || seg.set(a.WATERBODY_LID, []).get(a.WATERBODY_LID)).push(a); }
      for (const [id, list] of seg) {
        const kinds = new Set(list.map((a) => [a.SURFACE_AREA || 0, a.MAXIMUM_DEPTH || 0, a.MEAN_DEPTH || 0, a.THERMAL_REGIME || ""].join("|")));
        if (kinds.size !== 1) continue;
        const a = list[0], ha = a.SURFACE_AREA > 0 ? a.SURFACE_AREA : 0, mx = a.MAXIMUM_DEPTH > 0 ? a.MAXIMUM_DEPTH : 0;
        const mean = a.MEAN_DEPTH > 0 && a.MEAN_DEPTH <= mx ? a.MEAN_DEPTH : 0;
        const th = { Cold: "c", Cool: "o", Warm: "w" }[a.THERMAL_REGIME] || "";
        if (ha || mx || th) facts.set(id, [0, ha >= 10 ? Math.round(ha) : Math.round(ha * 10) / 10, 0, "", Math.round(mx * 10) / 10, Math.round(mean * 10) / 10, th]);
      }
    } catch (e) { log(`    lake facts: ${e.message}`); }
  }
  onFacts = asked === Math.ceil(ids.length / 100) && facts.size > 50;   // a batch that failed: those lakes keep last time's facts
  for (const w of out) if (facts.has(w.id)) w.f = facts.get(w.id);
  log(`  Ontario lake facts: ${out.filter((w) => w.f).length} of ${out.length} waters`);
  return out;
}

// Manitoba Waterbody Stocking Records (Manitoba's GeoPortal, OpenMB licence): each release with its date, species,
// size and number, placed where the hatchery put the fish in (else the lake's own point). Lake facts from the same
// government's Lake Information for Anglers (Manitoba_Waterbody_Data, by WATERBODY_ID): surface area (km² there),
// average depth and whether it lists a boat launch. f = [0, ha, 0, "b" or "", 0, average m, ""]
const MB_AGOL = "https://services.arcgis.com/mMUesHYPkXjaFGfS/arcgis/rest/services";
async function agolAll(layer, where, fields, geom = false) {
  const rows = [];
  for (let start = 0; ; start += 1000) {
    const p = new URLSearchParams({ where, outFields: fields, f: "json", resultOffset: String(start), resultRecordCount: "1000", returnGeometry: String(geom), orderByFields: "OBJECTID", outSR: "4326" });
    const j = await get(`${layer}/query?${p}`);
    rows.push(...(j.features || []).map((f) => (geom ? { ...f.attributes, geometry: f.geometry } : f.attributes)));
    if (!j.features || !j.features.length || (!j.exceededTransferLimit && j.features.length < 1000)) break;
    start += j.features.length - 1000;   // a server that pages smaller than 1000: go on from what came back
  }
  return rows;
}
const factsOk = { mb: false, nb: false, ns: false };   // these provinces' lake facts came back this run
async function stockMB() {
  const rows = await agolAll(`${MB_AGOL}/Manitoba_Waterbody_Stocking_Records/FeatureServer/0`, `YEAR>=${since.getFullYear()}`, "WATERBODY_ID,WATERBODY_NAME,DATE,YEAR,SPECIES,SIZE,QUANTITY,LAT_DD,LONG_DD,WATERBODY_LAT,WATERBODY_LONG");
  log(`  Manitoba releases: ${rows.length}`);
  const by = new Map();
  for (const a of rows) {
    const inMB = (la, lo) => la > 48.9 && la < 60.1 && lo > -102.1 && lo < -88.9;   // a mistyped point can be far outside Manitoba
    const [lat, lon] = inMB(a.LAT_DD, a.LONG_DD) ? [a.LAT_DD, a.LONG_DD] : inMB(a.WATERBODY_LAT, a.WATERBODY_LONG) ? [a.WATERBODY_LAT, a.WATERBODY_LONG] : [0, 0];
    if (!lat || !lon || !a.WATERBODY_NAME) continue;
    const day = a.DATE ? iso(new Date(a.DATE)) : "";
    if (day ? day < iso(since) : a.YEAR < since.getFullYear()) continue;
    const k = String(a.WATERBODY_ID || a.WATERBODY_NAME);
    const w = by.get(k) || by.set(k, { n: title(a.WATERBODY_NAME), p: "mb", c: [r4(+lat), r4(+lon)], id: a.WATERBODY_ID ? String(a.WATERBODY_ID) : undefined, r: [] }).get(k);
    w.r.push([day || String(a.YEAR), spCode(a.SPECIES), Math.round(a.QUANTITY || 0), String(a.SIZE || "").trim()]);
  }
  const out = [...by.values()];
  try {
    const ids = [...new Set(out.map((w) => w.id).filter((x) => /^\d+$/.test(x || "")))];
    const facts = new Map();
    for (let i = 0; i < ids.length; i += 200) {
      for (const a of await agolAll(`${MB_AGOL}/Manitoba_Waterbody_Data/FeatureServer/0`, `WATERBODY_ID IN (${ids.slice(i, i + 200).join(",")})`, "WATERBODY_ID,SURFACE_AREA,AVERAGE_DEPTH_M,BOAT_LAUNCH")) {
        const ha = a.SURFACE_AREA > 0 ? a.SURFACE_AREA * 100 : 0, mean = a.AVERAGE_DEPTH_M > 0 ? a.AVERAGE_DEPTH_M : 0, b = /^yes$/i.test(a.BOAT_LAUNCH || "") ? "b" : "";
        if (ha || mean || b) facts.set(String(a.WATERBODY_ID), [0, ha >= 10 ? Math.round(ha) : Math.round(ha * 10) / 10, 0, b, 0, Math.round(mean * 10) / 10, ""]);
      }
    }
    for (const w of out) if (facts.has(w.id)) w.f = facts.get(w.id);
    factsOk.mb = facts.size > 30;
  } catch (e) { log(`    Manitoba lake facts: ${e.message}`); }
  log(`  Manitoba: ${out.length} waters, ${out.filter((w) => w.f).length} with lake facts`);
  return out;
}

// New Brunswick's fish stocking map (Department of Natural Resources and Energy Development, gis-erd-der.gnb.ca
// Fish_Stocking/Stocking_Lakes): the lakes it stocks with its yearly brook trout and landlocked salmon numbers (table 13),
// each lake's outline (layer 3) for its spot, surface area and deepest point. f = [0, ha, 0, "", deepest m, 0, ""]
const NB_STOCK = "https://gis-erd-der.gnb.ca/gisserver/rest/services/Fish_Stocking/Stocking_Lakes/MapServer";
async function stockNB() {
  const lakes = await arcgis(`${NB_STOCK}/3`, ["WATERID", "NAME1", "SHAPE.AREA", "MAXIMUMWATERDEPTH"], "1=1", 0.0005);
  const ev = (await agolAll(`${NB_STOCK}/13`, `YEAR>=${since.getFullYear()}`, "OBJECTID,WATERID,BROOK_TROUT_NUM,LL_SALMON_NUM,YEAR")).map((a) => ({ attributes: a }));
  log(`  New Brunswick: ${lakes.length} lakes, ${ev.length} yearly totals`);
  const byId = new Map();
  for (const f of lakes) {
    const a = f.properties, c = f.geometry && centre(f.geometry);
    if (!c || a.WATERID == null || byId.has(a.WATERID)) continue;
    const ha = a["SHAPE.AREA"] > 0 ? a["SHAPE.AREA"] / 1e4 : 0, mx = a.MAXIMUMWATERDEPTH > 0 ? a.MAXIMUMWATERDEPTH : 0;
    byId.set(a.WATERID, { n: a.NAME1 ? String(a.NAME1).trim() : "Unnamed lake", p: "nb", c, id: String(a.WATERID), r: [],
      ...(ha || mx ? { f: [0, ha >= 10 ? Math.round(ha) : Math.round(ha * 10) / 10, 0, "", Math.round(mx * 10) / 10, 0, ""] } : {}) });
  }
  for (const { attributes: a } of ev) {
    const w = byId.get(a.WATERID);
    if (!w) continue;
    if (a.BROOK_TROUT_NUM > 0) w.r.push([String(a.YEAR), spCode("Brook Trout"), a.BROOK_TROUT_NUM, ""]);
    if (a.LL_SALMON_NUM > 0) w.r.push([String(a.YEAR), spCode("Landlocked Salmon"), a.LL_SALMON_NUM, ""]);
  }
  const out = [...byId.values()].filter((w) => w.r.length);
  factsOk.nb = out.some((w) => w.f);
  return out;
}

// Nova Scotia Fish Hatchery Stocking Records (data.novascotia.ca 8e4a-m6fw, Open Government Licence - Nova Scotia):
// each release with its date, species, number and average length, placed by its UTM zone 20 position. Lakes get their
// size, deepest and average depth from the Nova Scotia Lake Survey (Nova Scotia Environment and Fisheries), the survey
// station of the same name within 3 km, its latest survey. f = [0, ha, 0, "", deepest m, average m, ""]
const NS_TYPE = { Lake: "Lake", Pond: "Pond", Flowage: "Flowage", River: "River", Brook: "Brook" };
function nsName(name, type) {
  const n = title(name).replace(/\s*\(/, " (").replace(/\s+/g, " ").trim();
  const t = NS_TYPE[type] || "";
  if (!t || /\b(lake|lakes|pond|ponds|loch|flowage|river|brook|stream|reservoir|dam|pool|lac)\b/i.test(n)) return n;
  return n.includes("(") ? n.replace(" (", ` ${t} (`) : `${n} ${t}`;
}
const plainName = (s) => String(s || "").toLowerCase().replace(/\(.*?\)/g, "").replace(/\b(lake|pond|the)\b/g, "").replace(/[^a-z0-9]/g, "");
async function stockNS() {
  const rows = await get(`https://data.novascotia.ca/resource/8e4a-m6fw.json?${new URLSearchParams({ $limit: "50000", $where: `stocking_date >= '${iso(since)}'` })}`);
  log(`  Nova Scotia releases: ${rows.length}`);
  const by = new Map();
  for (const a of rows) {
    const e = +a.easting, nn = +a.northing;
    if (!e || !nn || !a.name) continue;
    const c = utmNS(e, nn, a.county);
    if (!c || !(c[0] > 43 && c[0] < 47.2 && c[1] > -66.6 && c[1] < -59.5)) continue;
    const k = `${a.name}|${a.easting}|${a.northing}`;
    const w = by.get(k) || by.set(k, { n: nsName(a.name, a.type), p: "ns", c, t: a.county || "", r: [], e, nn, ty: a.type }).get(k);
    const len = +a.fish_length_cm;
    w.r.push([String(a.stocking_date || "").slice(0, 10), spCode(a.stock || "Fish"), +a.number_released || 0, len > 0 ? `${Math.round(len * 10) / 10} cm` : ""]);
  }
  const out = [...by.values()];
  try {
    const LS = "https://services1.arcgis.com/qpxtVXh93G601MmT/arcgis/rest/services/Nova_Scotia_Environment_Lake_Survey/FeatureServer/1";
    const sv = await agolAll(LS, "1=1", "OBJECTID,LAKE_NAME,EASTING,NORTHING,AREA_SURFA,MAXIMUM_DE,MEAN_DEPTH,ASSESSMENT");
    for (const w of out) {
      if (!/^(Lake|Pond|Flowage)$/.test(w.ty)) continue;
      const nm = plainName(w.n);
      const hit = sv.filter((s) => s.EASTING && Math.hypot(s.EASTING - w.e, s.NORTHING - w.nn) < 3000 && plainName(s.LAKE_NAME) === nm)
        .sort((a, b) => (b.ASSESSMENT || 0) - (a.ASSESSMENT || 0))[0];
      if (!hit) continue;
      const ha = hit.AREA_SURFA > 0 ? hit.AREA_SURFA : 0, mx = hit.MAXIMUM_DE > 0 ? hit.MAXIMUM_DE : 0, mean = hit.MEAN_DEPTH > 0 && (!mx || hit.MEAN_DEPTH <= mx) ? hit.MEAN_DEPTH : 0;
      if (ha || mx) w.f = [0, ha >= 10 ? Math.round(ha) : Math.round(ha * 10) / 10, 0, "", Math.round(mx * 10) / 10, Math.round(mean * 10) / 10, ""];
    }
    factsOk.ns = sv.length > 1000;
  } catch (e) { log(`    Nova Scotia lake survey: ${e.message}`); }
  for (const w of out) { delete w.e; delete w.nn; delete w.ty; }
  log(`  Nova Scotia: ${out.length} waters, ${out.filter((w) => w.f).length} with lake survey facts`);
  return out;
}

// Saskatchewan's Stocked Waters Guide (the Saskatchewan Fish Hatchery's yearly list, publications.saskatchewan.ca
// "Stocked Waters" category 53): each water, the fish, their size and how many, with a short location such as
// "12 km NE of Leoville", and no position. Each water is put on the official place of the same name in Canada's
// Geographical Names Database (CGNDB, geogratis.gc.ca) closest to that location; a name with no such place near it is
// looked up on OpenStreetMap (Nominatim) near that location, else left out. The spot is an estimate, and the card says
// so. Positions found once are kept for next time.
// (publications.saskatchewan.ca leaves an intermediate certificate out: fishing-data.yml adds it for Node.)
const SK_PUB = "https://publications.saskatchewan.ca/api/v1";
const SK_NAME = { "South Sask River": "South Saskatchewan River", "Jade Lake (Little)": "Little Jade Lake" };
const SK_SP = { "Splake Trout": "Splake" };
const SK_SIZE = { catchables: "Catchable", fingerlings: "Fingerling", adults: "Adult", fry: "Fry", yearlings: "Yearling", eggs: "Eggs" };
function parseSkGuide(txt) {
  const rows = [];
  let sp = "", size = "";
  for (const raw of txt.split("\n")) {
    const line = raw.replace(/\s+$/, "");
    const h = /^\s*([A-Z][A-Za-z ]+?)\s+(Catchables|Fingerlings|Adults|Fry|Yearlings|Eggs)\s*$/.exec(line);
    if (h) { sp = SK_SP[h[1]] || h[1]; size = SK_SIZE[h[2].toLowerCase()]; continue; }
    const m = /^(\S.*?)\s{2,}(\S.*?)\s{2,}([\d,]+)$/.exec(line);
    if (!m || !sp || /^stocked water/i.test(m[1])) continue;
    rows.push({ name: m[1].trim(), loc: m[2].replace(/\s*\(town\)\s*$/i, "").replace(/\.$/, "").trim(), sp, size, n: +m[3].replace(/,/g, "") });
  }
  return rows;
}
const CG_WATER = /^(LAKE|RIV|RESV|CRK|POND|BAY|CHAN|RAP|FALL|LAKES)$/;
const cgPlain = (s) => String(s || "").toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, " ").trim();
async function cgndb(q) {
  const j = await get(`https://geogratis.gc.ca/services/geoname/en/geonames.json?${new URLSearchParams({ q, province: "47", num: "50" })}`, { tries: 2 });
  return (j.items || []).filter((i) => cgPlain(i.name) === cgPlain(q)).map((i) => ({ c: [r4(i.latitude), r4(i.longitude)], k: i.concise && i.concise.code }));
}
const kmBetween = (a, b) => { const R = 6371, dLat = ((b[0] - a[0]) * Math.PI) / 180, dLon = ((b[1] - a[1]) * Math.PI) / 180, s = Math.sin(dLat / 2) ** 2 + Math.cos((a[0] * Math.PI) / 180) * Math.cos((b[0] * Math.PI) / 180) * Math.sin(dLon / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(s)); };
const DIRS = { n: [1, 0], s: [-1, 0], e: [0, 1], w: [0, -1], ne: [0.71, 0.71], nw: [0.71, -0.71], se: [-0.71, 0.71], sw: [-0.71, -0.71], nne: [0.92, 0.38], ene: [0.38, 0.92], ese: [-0.38, 0.92], sse: [-0.92, 0.38], ssw: [-0.92, -0.38], wsw: [-0.38, -0.92], wnw: [0.38, -0.92], nnw: [0.92, -0.38] };
// "12 km NE of Leoville" -> where that is, with how far off a water of that name may be; null when it names no place.
async function skWhere(loc, anchors) {
  let km = 0, dir = null, place = loc;
  const m = /^(\d+(?:\.\d+)?)\s*km\s+([NSEW]{1,3})\s+of\s+(.+)$/i.exec(loc);
  if (m) { km = +m[1]; dir = DIRS[m[2].toLowerCase()]; place = m[3]; }
  else if (/^tailwater @ /i.test(loc)) place = loc.replace(/^tailwater @ /i, "");
  else if (/^(?:\d+\s*m\s+\w+\s+of\s+)/i.test(loc)) place = loc.replace(/^\d+\s*m\s+\w+\s+of\s+/i, "");
  else if (/^[NSEW]{1,3} of /i.test(loc)) place = loc.replace(/^[NSEW]{1,3} of /i, "").split(",")[0];
  place = place.split(",")[0].replace(/\bInterprov\.?\s/i, "Interprovincial ").replace(/\bProv\.?\s/i, "Provincial ").replace(/\bHill Provincial\b/, "Hills Provincial").replace(/\s+/g, " ").trim();
  if (/^(km|hwy|jct)\b/i.test(place)) return null;
  const tries = [place, place.replace(/\s+(Interprovincial|Provincial|Regional)\s+Park$/i, ""), place.replace(/\s+Regional Park$/i, " Provincial Park")];
  let hit = null;
  for (const t of [...new Set(tries)]) {
    if (!anchors.has(t)) { try { anchors.set(t, await cgndb(t)); } catch { anchors.set(t, []); } await sleep(150); }
    const list = anchors.get(t);
    hit = list.find((x) => !CG_WATER.test(x.k || "")) || list[0];
    if (hit) break;
  }
  if (!hit) return null;
  const k = Math.cos((hit.c[0] * Math.PI) / 180);
  const c = dir ? [hit.c[0] + (dir[0] * km) / 111, hit.c[1] + (dir[1] * km) / (111 * k)] : hit.c;
  const park = /park/i.test(place) || /^[NSEW]{1,3} of /i.test(loc);
  return { c, tol: park ? 40 : Math.max(12, km * 0.5 + 8), exact: /^tailwater @ /i.test(loc) };
}
async function osmWater(name, where) {
  const dLat = where.tol / 111, dLon = where.tol / (111 * Math.cos((where.c[0] * Math.PI) / 180));
  const q = new URLSearchParams({ q: name, format: "jsonv2", limit: "5", countrycodes: "ca", bounded: "1", viewbox: [where.c[1] - dLon, where.c[0] + dLat, where.c[1] + dLon, where.c[0] - dLat].map((x) => x.toFixed(4)).join(",") });
  await sleep(1100);   // Nominatim: one request a second
  try {
    const list = await get(`https://nominatim.openstreetmap.org/search?${q}`, { tries: 2 });
    return list.filter((x) => /^(natural|water|waterway|landuse|leisure)$/.test(x.category) && cgPlain(x.name) === cgPlain(name)).map((x) => ({ c: [r4(+x.lat), r4(+x.lon)] }));
  } catch { return []; }
}
async function stockSK() {
  const { execFileSync } = await import("node:child_process");
  const { tmpdir } = await import("node:os");
  const guides = (process.env.SK_PDFS ? [] : (await get(`${SK_PUB}/products?categoryId=53`)) || []).map((p) => ({ id: p.productId, y: +(String(p.name).match(/^(20\d\d) Stocked Waters Guide/i) || [0, 0])[1] }))
    .filter((p) => p.y >= since.getFullYear() && p.y <= now.getFullYear());
  const tmp = `${tmpdir()}/sk-stocking.pdf`, rows = [];
  // SK_PDFS=2026:/path/guide.pdf,2025:/path/other.pdf reads guides already downloaded (a test where the site can't be reached)
  for (const [y, f] of (process.env.SK_PDFS || "").split(",").filter(Boolean).map((x) => x.split(":"))) {
    const got = parseSkGuide(execFileSync("pdftotext", ["-layout", f, "-"], { maxBuffer: 64 << 20 }).toString());
    log(`  Saskatchewan ${y} guide (file): ${got.length} releases`);
    rows.push(...got.map((r) => ({ ...r, y: +y })));
  }
  for (const g of process.env.SK_PDFS ? [] : guides) {
    try {
      const prod = await get(`${SK_PUB}/products/${g.id}`);
      const fmt = (prod.productFormats || [])[0];
      if (!fmt) throw new Error("no file");
      writeFileSync(tmp, await get(`${SK_PUB}/products/${g.id}/formats/${fmt.productFormatId}/download`, { json: false }));
      const got = parseSkGuide(execFileSync("pdftotext", ["-layout", tmp, "-"], { maxBuffer: 64 << 20 }).toString());
      log(`  Saskatchewan ${g.y} guide: ${got.length} releases`);
      rows.push(...got.map((r) => ({ ...r, y: g.y })));
    } catch (e) { log(`  Saskatchewan ${g.y} guide: ${e.message}`); }
  }
  if (!rows.length) throw new Error("no Stocked Waters Guide could be read");
  // A water is its name and the guide's location, spelled loosely ("12km NE of Leoville" = "12 km NE of Leoville").
  const skKey = (n, loc) => `${cgPlain(n)}|${cgPlain(loc).replace(/ /g, "")}`;
  const old = new Map(((readOld("stocked.json") || {}).waters || []).filter((w) => w.p === "sk").map((w) => [skKey(w.n, w.t), w.c]));
  const anchors = new Map(), by = new Map();
  let placed = 0, missed = 0;
  for (const r of rows) {
    const n = SK_NAME[r.name] || r.name, key = skKey(n, r.loc);
    if (!by.has(key)) {
      let c = old.get(key) || null;
      if (!c) {
        const where = await skWhere(r.loc, anchors);
        if (where && where.exact) c = where.c.map(r4);
        else {
          let list = [];
          try { list = (await cgndb(n)).filter((x) => CG_WATER.test(x.k || "")); } catch { /* left out */ }
          await sleep(150);
          const pick = (l) => { const best = l.map((x) => [x, kmBetween(x.c, where.c)]).sort((a, b) => a[1] - b[1])[0]; return best && best[1] <= where.tol ? best[0].c : null; };
          if (where) c = pick(list);   // no place named ("Km 100, Hwy #106"): left out, a lone match can be anywhere in the province
          // Not in the names database (most town ponds and reservoirs): the water of that name on OpenStreetMap, near the guide's location.
          if (!c && where) c = pick(await osmWater(n, where));
        }
      }
      if (c) placed++; else { missed++; log(`    not placed: ${n} (${r.loc})`); }
      by.set(key, c ? { n, p: "sk", c, t: r.loc, r: [] } : null);
    }
    const w = by.get(key);
    if (w) w.r.push([String(r.y), spCode(r.sp), r.n, r.size]);
  }
  log(`  Saskatchewan: ${placed} waters placed, ${missed} left out (no official place of that name near the guide's location)`);
  // The same water worded two ways in two guides lands on the same place: one water with both years.
  const out = [];
  for (const w of [...by.values()].filter(Boolean)) {
    const same = out.find((x) => x.n === w.n && kmBetween(x.c, w.c) < 3);
    if (same) same.r.push(...w.r); else out.push(w);
  }
  return out;
}

async function buildStocked() {
  log("Stocked waters");
  const old = readOld("stocked.json");
  const parts = { bc: stockBC, ab: stockAB, on: stockON, sk: stockSK, mb: stockMB, nb: stockNB, ns: stockNS };
  const waters = [];
  for (const [p, fn] of Object.entries(parts)) {
    try {
      const got = await fn();
      if (!got.length) throw new Error("nothing came back");
      waters.push(...got);
    } catch (e) {
      log(`  ${p}: ${e.message}; keeping the last good data`);
      for (const w of (old?.waters || []).filter((x) => x.p === p)) waters.push({ ...w, r: w.r.map((r) => [r[0], spCode(old.sp[r[1]] || "Fish"), r[2], (old.st || [])[r[3]] || ""]) });
    }
  }
  // The FFSBC lake facts: when the map pins did not come back, the ones from last time.
  const oldF = new Map((old?.waters || []).filter((x) => x.p === "bc" && x.f).map((x) => [x.id, x.f]));
  if (!bcPinsOk) for (const w of waters) if (w.p === "bc" && !w.f && oldF.has(w.id)) w.f = oldF.get(w.id);
  // The same for the other provinces' lake facts.
  const ok = { ab: abFacts, on: onFacts, ...factsOk };
  const oldKey = (w) => `${w.p}|${w.id || w.n}|${w.c[0].toFixed(2)}|${w.c[1].toFixed(2)}`;
  const oldPF = new Map((old?.waters || []).filter((x) => x.p in ok && x.f).map((x) => [oldKey(x), x.f]));
  for (const w of waters) if (w.p in ok && !ok[w.p] && !w.f && oldPF.has(oldKey(w))) w.f = oldPF.get(oldKey(w));
  // Newest first, the last 15 releases of each water, the size text by its place in "st".
  for (const w of waters) w.r = w.r.sort((a, b) => String(b[0]).localeCompare(String(a[0]))).slice(0, 15).map((r) => [r[0], r[1], r[2], typeof r[3] === "number" ? r[3] : stCode(r[3])]);
  save("stocked.json", { updated: iso(now), sp: SPN, st: STN, waters });
}

// ---------- zones ----------
async function buildZones() {
  log("Rules zones");
  const old = readOld("zones.json");
  const out = [];
  const keep = (k, p) => { const z = (old?.zones || []).filter((x) => x.k === k && (!p || x.p === p)); log(`  ${k}: keeping ${z.length} from last time`); out.push(...z); };
  const push = (k, id, name, geom, tol, extra = {}) => {
    const g = rings(geom, tol, tol * tol * 4);
    if (!g.length) return;
    out.push({ k, id: String(id), n: name, b: bbox(g), g: encode(g), ...extra });
  };
  try {
    const regs = await databc("WHSE_ADMIN_BOUNDARIES.EADM_WLAP_REGION_BND_AREA_SVW", "REGION_NUMBER,REGION_NAME,GEOMETRY");
    for (const f of regs) push("bc", f.properties.REGION_NUMBER, f.properties.REGION_NAME, f.geometry, 0.004);
    log(`  BC regions: ${regs.length}`);
  } catch (e) { log(`  BC regions: ${e.message}`); keep("bc"); }
  try {
    const areas = await databc("WHSE_ADMIN_BOUNDARIES.DFO_PFMA_STAT_AREA_BDRY_SP", "MANAGEMENT_AREA,GEOMETRY");
    for (const f of areas) if (f.properties.MANAGEMENT_AREA) push("pfma", f.properties.MANAGEMENT_AREA, `Area ${f.properties.MANAGEMENT_AREA}`, f.geometry, 0.003);
    log(`  Pacific areas: ${areas.length}`);
  } catch (e) { log(`  Pacific areas: ${e.message}`); keep("pfma"); }
  try {
    const fmz = await arcgis("https://geospatial.alberta.ca/titan/rest/services/fisheries/fisheries_regulations/MapServer/4", ["FISHUNIT_NAME"], "1=1", 0.004);
    for (const f of fmz) push("ab", f.properties.FISHUNIT_NAME, f.properties.FISHUNIT_NAME, f.geometry, 0.004);
    log(`  Alberta zones: ${fmz.length}`);
  } catch (e) { log(`  Alberta zones: ${e.message}`); keep("ab"); }
  try {
    const fmz = await arcgis("https://ws.lioservices.lrc.gov.on.ca/arcgis2/rest/services/LIO_OPEN_DATA/LIO_Open07/MapServer/14", ["FISHERIES_MANAGEMENT_ZONE_ID"], "1=1", 0.005);
    for (const f of fmz) push("on", f.properties.FISHERIES_MANAGEMENT_ZONE_ID, `Zone ${f.properties.FISHERIES_MANAGEMENT_ZONE_ID}`, f.geometry, 0.005);
    log(`  Ontario zones: ${fmz.length}`);
  } catch (e) { log(`  Ontario zones: ${e.message}`); keep("on"); }
  try {
    const QC = "https://peche.faune.gouv.qc.ca/arcgiswa/rest/services/PRODC-E/ZonesPeche/MapServer/0";
    // This server fails a query for many outlines at once: one zone per request. By name, not object id: its ids are
    // numbered afresh for each request, so asking for ids 1 to 33 gave some zones twice and left out ten (zones 3, 5, 7,
    // 13, 14, 19, 21, 24, 26, 27, with Bromont and Mont-Sainte-Anne), found by the coverage check 2026-10-27.
    const names = [...new Set(((await get(`${QC}/query?where=1%3D1&outFields=NM_ENDRO_FR&returnGeometry=false&f=json`)).features || []).map((f) => f.attributes.NM_ENDRO_FR).filter(Boolean))];
    const z = [];
    const fields = ["NM_ENDRO_EN", "NM_ENDRO_FR", "VA_HYPRL_REGLE_EN", "VA_DESCR_NOUVT_EN", "VA_DOCMN_EN", ...[1, 2, 3, 4, 5].flatMap((i) => [`VA_ACTUA_${i}`, `VA_DESCR_ACTUA_${i}`, `VA_HYPRL_ACTUA_${i}`])];
    for (const n of names) {   // no paging parameters either: with them it answers "Failed to execute query"
      const p = new URLSearchParams({ where: `NM_ENDRO_FR='${n.replace(/'/g, "''")}'`, outFields: fields.join(","), outSR: "4326", f: "geojson", returnGeometry: "true", maxAllowableOffset: "0.005", geometryPrecision: "4" });
      z.push(...((await get(`${QC}/query?${p}`)).features || []));
    }
    if (names.length < 25 || z.length < names.length) throw new Error(`only ${z.length} of ${names.length} zones`);
    for (const f of z) {
      const a = f.properties, id = String(a.NM_ENDRO_FR || "").replace(/^Zone\s*/i, "");
      const news = [1, 2, 3, 4, 5].map((i) => a[`VA_ACTUA_${i}`] && a[`VA_DESCR_ACTUA_${i}`] ? [a[`VA_ACTUA_${i}`], a[`VA_DESCR_ACTUA_${i}`], a[`VA_HYPRL_ACTUA_${i}`] || ""] : null).filter(Boolean);
      push("qc", id, a.NM_ENDRO_EN || a.NM_ENDRO_FR, f.geometry, 0.005, { u: String(a.VA_HYPRL_REGLE_EN || "").trim(), map: a.VA_DOCMN_EN || "", nw: String(a.VA_DESCR_NOUVT_EN || "").trim(), news });
    }
    log(`  Quebec zones: ${z.length}`);
  } catch (e) { log(`  Quebec zones: ${e.message}`); keep("qc"); }
  // New Brunswick's Recreational Fishing Areas (GeoNB's fishing regulations map), each with its own season tables.
  try {
    const rfa = await arcgis("https://gis-erd-der.gnb.ca/gisserver/rest/services/Fishing_Regs_Site/BaseMap_Service/MapServer/16", ["RFA_NO", "RFA_ENAME"], "1=1", 0.004);
    for (const f of rfa) push("nb", f.properties.RFA_NO, f.properties.RFA_ENAME, f.geometry, 0.004);
    if (rfa.length < 8) throw new Error(`only ${rfa.length} areas`);
    log(`  New Brunswick areas: ${rfa.length}`);
  } catch (e) { log(`  New Brunswick areas: ${e.message}`); keep("nb"); }
  // Nova Scotia's six Recreational Fishing Areas are groups of counties (Anglers' Handbook): the province's community
  // boundaries joined by county code, one county at a time (the server fails a query for them all).
  try {
    const NS = "https://nsgiwa.novascotia.ca/arcgis/rest/services/BND/BND_NS_Community_Bndys_WM84/MapServer/0/query";
    const RFA = { 1: ["CB", "IN", "RI", "VI", "Cape Breton, Inverness, Richmond and Victoria Counties"], 2: ["AT", "GU", "PI", "Antigonish, Guysborough and Pictou Counties"],
      3: ["HX", "LU", "Halifax and Lunenburg Counties"], 4: ["DI", "QU", "SH", "YA", "Digby, Queens, Shelburne and Yarmouth Counties"],
      5: ["AP", "HN", "KI", "Annapolis, Hants and Kings Counties"], 6: ["CO", "CU", "Colchester and Cumberland Counties"] };
    let n = 0;
    for (const [id, codes] of Object.entries(RFA)) {
      const polys = [];
      for (const c of codes.slice(0, -1)) {
        const j = await get(`${NS}?${new URLSearchParams({ where: `CO_CODE='${c}'`, outFields: "CO_CODE", outSR: "4326", f: "json" })}`);
        if (!(j.features || []).length) throw new Error(`no communities in county ${c}`);
        for (const f of j.features) if (f.geometry) polys.push(f.geometry.rings);
      }
      push("ns", id, codes[codes.length - 1], dissolve(polys), 0.004);
      n++;
    }
    log(`  Nova Scotia areas: ${n}`);
  } catch (e) { log(`  Nova Scotia areas: ${e.message}`); keep("ns"); }
  // Newfoundland and Labrador: trout zone 1 is the island; Labrador has zones 2 to 6 (no map of them is published), so
  // it's one area here. Both outlines come from the Wildlife Division's moose management areas, joined.
  try {
    const mma = await arcgis("https://services8.arcgis.com/aCyQID5qQcyrJMm2/ArcGIS/rest/services/WLD_BigGameManagementArea/FeatureServer/0", ["mmu"], "1=1", 0);
    const lab = (m) => ["MMNP", "TMNP", "7777"].includes(m) || (+m >= 48 && +m < 100), parts = { 1: [], lab: [] };
    for (const f of mma) {
      const m = String(f.properties.mmu || ""), g = f.geometry;
      if (!g || m === "NT" || m === "9998") continue;   // Nunavut's islands
      parts[lab(m) ? "lab" : 1].push(...(g.type === "Polygon" ? [g.coordinates] : g.coordinates));
    }
    if (parts[1].length < 40 || parts.lab.length < 20) throw new Error(`only ${parts[1].length} + ${parts.lab.length} areas`);
    push("nl", "1", "Island of Newfoundland", dissolve(parts[1]), 0.004);
    push("nl", "lab", "Labrador", dissolve(parts.lab), 0.006);
    log("  Newfoundland and Labrador zones: 2");
  } catch (e) { log(`  Newfoundland and Labrador zones: ${e.message}`); keep("nl"); }
  // Places with their own fishing rules, drawn on the Rules view: national parks (a Parks Canada permit, not the
  // provincial licence) and Quebec's zecs, wildlife reserves and parks (access fees and their own quotas).
  const title = (t) => String(t || "").toLowerCase().replace(/(^|[\s\-'(])([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(Of|The|And|De|Du|La|Le|Des)\b/g, (w) => w.toLowerCase()).replace(/ of Canada$/i, "").replace(/^./, (c) => c.toUpperCase());
  try {
    const np = await arcgis("https://proxyinternet.nrcan-rncan.gc.ca/arcgis/rest/services/CLSS-SATC/CLSS_Administrative_Boundaries/MapServer/1", ["adminAreaId", "adminAreaNameEng", "jurisdiction"], "1=1", 0.003);
    for (const f of np) push("np", f.properties.adminAreaId, title(f.properties.adminAreaNameEng), f.geometry, 0.003, { p: String(f.properties.jurisdiction || "").toLowerCase() });
    log(`  National parks: ${np.length}`);
  } catch (e) { log(`  National parks: ${e.message}`); keep("np"); }
  try {
    const QT = "https://peche.faune.gouv.qc.ca/arcgiswa/rest/services/PRODC-E/TerritoiresRecreatifsExceptions/MapServer/0";
    const ids = (await get(`${QT}/query?where=1%3D1&returnIdsOnly=true&f=json`)).objectIds || [];
    let n = 0;
    // Ten at a time with light outlines (one at a time with fine ones took half a minute each).
    const feats = [];
    for (let i = 0; i < ids.length; i += 10) {
      const p = new URLSearchParams({ objectIds: ids.slice(i, i + 10).join(","), outFields: "ID_ENDRO,NM_ENDRO_FR,VA_TYPE_DESCR_FR,ID_TYPE_ENDRO", outSR: "4326", f: "geojson", maxAllowableOffset: "0.004", geometryPrecision: "4" });
      feats.push(...((await get(`${QT}/query?${p}`)).features || []));
    }
    for (const f of feats) {
      const a = f.properties, name = String(a.NM_ENDRO_FR || "").replace(/\s*\(voir.*?\)|\s*-\s*$/g, "").trim();
      push("qct", a.ID_ENDRO, `${a.VA_TYPE_DESCR_FR || ""} ${name}`.trim(), f.geometry, 0.002, { t: a.ID_TYPE_ENDRO });
      n++;
    }
    log(`  Quebec zecs, reserves and parks: ${n}`);
  } catch (e) { log(`  Quebec zecs, reserves and parks: ${e.message}`); keep("qct"); }
  await addNoFishing(push, keep, out);
  save("zones.json", { updated: iso(now), zones: out });
}
// Where fishing isn't allowed at all (alex 2026-10-26: "highlight the reserve in red"): ecological reserves. Quebec's
// Natural Heritage Conservation Act bans fishing in them (s. 46), and BC's Ecological Reserve Regulation bans it
// unless the reserve's own order allows it. Wildlife reserves, zecs and parks are NOT these: they allow fishing.
async function addNoFishing(push, keep, out) {
  const title = (t) => String(t || "").toLowerCase().replace(/(^|[\s\-'(])([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(Of|The|And|De|Du|La|Le|Des)\b/g, (w) => w.toLowerCase()).replace(/^./, (c) => c.toUpperCase());
  try {
    const er = await arcgis("https://geo.environnement.gouv.qc.ca/donnees/rest/services/Biodiversite/Aires_protegees/MapServer/10", ["TOPONYME", "LIEN"], "1=1", 0.0015);
    for (const [i, f] of er.entries()) push("noer", `qc${i}`, String(f.properties.TOPONYME || "Réserve écologique").replace(/^(?!R[ée]serve)/, "Réserve écologique "), f.geometry, 0.0015, { p: "qc" });
    log(`  Quebec ecological reserves: ${er.length}`);
  } catch (e) { log(`  Quebec ecological reserves: ${e.message}`); keep("noer", "qc"); }
  try {
    const er = await databc("WHSE_TANTALIS.TA_PARK_ECORES_PA_SVW", "PROTECTED_LANDS_NAME,PROTECTED_LANDS_DESIGNATION,SHAPE", "PROTECTED_LANDS_DESIGNATION='ECOLOGICAL RESERVE'");
    for (const [i, f] of er.entries()) push("noer", `bc${i}`, title(f.properties.PROTECTED_LANDS_NAME), f.geometry, 0.0015, { p: "bc" });
    log(`  BC ecological reserves: ${er.length}`);
    // Drinking water areas closed to the public (see build-hunting.mjs, the same list): t "water", o who runs it.
    const WATER = { "Capilano Community Watershed": "mv", "Sooke Lake Community Watershed": "crd", "Goldstream Community Watershed": "crd" };
    const ws = await databc("WHSE_WATER_MANAGEMENT.WLS_COMMUNITY_WS_PUB_SVW", "CW_NAME,SHAPE", `CW_NAME IN (${Object.keys(WATER).map((n) => `'${n}'`).join(",")})`);
    for (const [i, f] of ws.entries()) push("noer", `ws${i}`, f.properties.CW_NAME.replace(/ Community Watershed$/, " water supply area"), f.geometry, 0.0008, { p: "bc", t: "water", o: WATER[f.properties.CW_NAME] });
    log(`  closed water supply areas: ${ws.length}`);
  } catch (e) { log(`  BC ecological reserves: ${e.message}`); for (let i = out.length; i--;) if (out[i].k === "noer" && out[i].p === "bc") out.splice(i, 1); keep("noer", "bc"); }
}
// ONLY=nofish: just the no-fishing places, put into the last zones.json.
async function buildNoFishing() {
  log("No-fishing places");
  const old = readOld("zones.json");
  if (!old) { log("  no zones.json yet: run ONLY=zones"); return; }
  const out = old.zones.filter((z) => z.k !== "noer");
  const push = (k, id, name, geom, tol, extra = {}) => { const g = rings(geom, tol, tol * tol * 4); if (g.length) out.push({ k, id: String(id), n: name, b: bbox(g), g: encode(g), ...extra }); };
  const keep = (k, p) => out.push(...old.zones.filter((z) => z.k === k && z.p === p));
  await addNoFishing(push, keep, out);
  save("zones.json", { ...old, zones: out });
}

// ---------- river gauges ----------
async function buildGauges() {
  log("River gauges");
  const API = "https://api.weather.gc.ca/collections";
  const st = [];
  try {
    for (let off = 0; ; off += 1000) {
      const j = await get(`${API}/hydrometric-stations/items?STATUS_EN=Active&REAL_TIME=1&limit=1000&offset=${off}&properties=STATION_NUMBER,STATION_NAME,PROV_TERR_STATE_LOC&f=json`);
      st.push(...j.features);
      if (j.features.length < 1000) break;
    }
  } catch (e) { log(`  stations: ${e.message}; keeping the last good file`); return; }
  log(`  stations: ${st.length}`);
  const old = new Map(((readOld("gauges.json") || {}).gauges || []).map((g) => [g[0], g]));
  const med = (a) => { if (!a.length) return null; a.sort((x, y) => x - y); const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
  const sig = (v) => (v == null ? null : +v.toPrecision(3));
  const out = [];
  let i = 0, failed = 0;
  async function worker() {
    while (i < st.length) {
      const f = st[i++], p = f.properties, id = p.STATION_NUMBER, [lon, lat] = f.geometry.coordinates;
      let flow = null, level = null;
      try {
        const j = await get(`${API}/hydrometric-monthly-mean/items?STATION_NUMBER=${id}&limit=3000&properties=DATE,MONTHLY_MEAN_DISCHARGE,MONTHLY_MEAN_LEVEL&f=json`, { tries: 2 });
        const q = Array.from({ length: 12 }, () => []), l = Array.from({ length: 12 }, () => []);
        for (const x of j.features || []) {
          const m = +String(x.properties.DATE).slice(5, 7) - 1; if (!(m >= 0)) continue;
          if (x.properties.MONTHLY_MEAN_DISCHARGE != null) q[m].push(x.properties.MONTHLY_MEAN_DISCHARGE);
          if (x.properties.MONTHLY_MEAN_LEVEL != null) l[m].push(x.properties.MONTHLY_MEAN_LEVEL);
        }
        if (q.some((a) => a.length >= 3)) flow = q.map((a) => (a.length >= 3 ? sig(med(a)) : null));
        if (l.some((a) => a.length >= 3)) level = l.map((a) => (a.length >= 3 ? +med(a).toFixed(3) : null));
      } catch { failed++; const o = old.get(id); if (o) { flow = o[5]; level = o[6]; } }
      out.push([id, title(p.STATION_NAME).replace(/ (At|Near|Above|Below) /g, (w) => w.toLowerCase()), r4(lat), r4(lon), p.PROV_TERR_STATE_LOC || "", flow, level]);
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
  out.sort((a, b) => a[0].localeCompare(b[0]));
  log(`  normals: ${out.filter((g) => g[5] || g[6]).length} with a usual flow or level, ${failed} failed`);
  save("gauges.json", { updated: iso(now), gauges: out });
}

// ---------- tides ----------
async function buildTides() {
  log("Tide stations");
  try {
    const st = await get("https://api-iwls.dfo-mpo.gc.ca/api/v1/stations");
    const out = st.filter((s) => (s.timeSeries || []).some((t) => t.code === "wlp-hilo")).map((s) => [s.id, s.officialName, r4(s.latitude), r4(s.longitude), s.provinceCode || ""]);
    save("tides.json", { updated: iso(now), stations: out });
  } catch (e) { log(`  tides: ${e.message}; keeping the last good file`); }
}

// ---------- safe to eat (Ontario and Quebec fish eating guides) ----------
// Rows of a CSV with quoted fields, as objects by header.
function csvRows(text, sep = ",") {
  const rows = []; let row = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === sep) { row.push(f); f = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(f); f = ""; if (row.length > 1 || row[0]) rows.push(row); row = []; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  const head = rows.shift().map((h) => h.replace(/^\uFEFF/, "").trim());
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] == null ? "" : r[i].trim()])));
}
const EAT_SP = [], eatSp = (n) => { let i = EAT_SP.indexOf(n); if (i < 0) { i = EAT_SP.length; EAT_SP.push(n); } return i; };
// Quebec's names in English (the guide is in French)
const QC_EN = { "Grand brochet": "Northern Pike", "Doré jaune": "Walleye", "Omble de fontaine": "Brook Trout", "Touladi": "Lake Trout", "Meunier noir": "White Sucker",
  "Perchaude": "Yellow Perch", "Grand corégone": "Lake Whitefish", "Achigan": "Bass", "Barbotte brune": "Brown Bullhead", "Meunier rouge": "Longnose Sucker", "Lotte": "Burbot (Ling)",
  "Doré noir": "Sauger", "Cisco de lac": "Cisco (Lake Herring)", "Barbue de rivière": "Channel Catfish", "Omble chevalier": "Arctic Char", "Ouananiche": "Landlocked Salmon",
  "Laquaiche": "Mooneye", "Maskinongé": "Muskellunge", "Éperlan arc-en-ciel": "Rainbow Smelt", "Esturgeon jaune": "Lake Sturgeon", "Truite arc-en-ciel": "Rainbow Trout",
  "Truite brune": "Brown Trout", "Baret": "White Perch", "Brochet maillé": "Chain Pickerel", "Anguille d'Amérique": "American Eel", "Hybride Omble de fontaine et touladi": "Splake",
  "Ménomini rond": "Round Whitefish", "Carpe commune": "Common Carp", "Chevalier rouge": "Redhorse Sucker", "Tanche": "Tench", "Saumon atlantique": "Atlantic Salmon",
  "Malachigan": "Freshwater Drum", "Bar rayé": "Striped Bass", "Esturgeon noir": "Atlantic Sturgeon", "Ouitouche": "Fallfish", "Flétan du Groenland": "Greenland Halibut",
  "Morue ogac": "Greenland Cod", "Sébaste d'Acadie": "Acadian Redfish", "Poulamon atlantique": "Atlantic Tomcod", "Marigane noire": "Black Crappie", "Chevalier sp.": "Redhorse Sucker",
  "Chevalier blanc": "Redhorse Sucker", "Crapet de roche": "Rock Bass" };
const EAT_LEN = ["15-20 cm", "20-25 cm", "25-30 cm", "30-35 cm", "35-40 cm", "40-45 cm", "45-50 cm", "50-55 cm", "55-60 cm", "60-65 cm", "65-70 cm", "70-75 cm", ">75 cm"];
const EAT_MEALS = [0, 1, 2, 4, 8, 12, 16, 32];   // meals a month; Ontario's levels, coded by place ("0".."7", "." for no advice)
async function eatON() {
  const pkg = await get("https://data.ontario.ca/api/3/action/package_show?id=guide-to-eating-ontario-fish-advisory-database");
  const res = pkg.result.resources.filter((r) => /csv/i.test(r.format) && /\.csv$/i.test(r.url)).sort((a, b) => b.url.localeCompare(a.url))[0];
  if (!res) throw new Error("no CSV in the Ontario fish guide");
  const rows = csvRows((await get(res.url, { json: false })).toString("utf8"));
  const dms = (v) => { const n = Math.abs(+v); return Math.floor(n / 10000) + (Math.floor(n / 100) % 100) / 60 + (n % 100) / 3600; };
  const waters = new Map();
  for (const r of rows) {
    const id = r["Waterbody Group"]; if (!id) continue;
    let w = waters.get(id);
    if (!w) {
      const desc = (r["Guide Locdesc"] || "").split("|")[0].trim();
      w = { n: r["Guide Locname Eng"], d: desc.slice(0, 90), c: [r4(dms(r.Latitude)), r4(-dms(r.Longitude))], sp: new Map() };
      waters.set(id, w);
    }
    const sp = eatSp(r.Specname), li = EAT_LEN.indexOf(r["Length Category Label"]), lv = EAT_MEALS.indexOf(+r["Adv Level"]);
    if (li < 0 || lv < 0) continue;
    let e = w.sp.get(sp); if (!e) { e = { g: Array(13).fill("."), s: Array(13).fill("."), why: {} }; w.sp.set(sp, e); }
    (r["Population Type Desc"] === "Sensitive" ? e.s : e.g)[li] = String(lv);
    for (const k of (r["Adv Cause Multiple Name"] || "").split(/,\s*/)) if (k) e.why[k] = 1;
  }
  const trim = (a) => a.join("").replace(/\.+$/, "");
  const out = [...waters.values()].filter((w) => isFinite(w.c[0]) && w.c[0] > 40).map((w) => {
    const o = { n: w.n, c: w.c, f: [...w.sp.entries()].map(([sp, e]) => [sp, trim(e.g), trim(e.s), Object.keys(e.why).join(", ")]) };
    if (w.d) o.d = w.d;
    return o;
  });
  log(`  Ontario: ${out.length} lakes and rivers (${res.name || res.url.split("/").pop()})`);
  return { waters: out, from: res.url };
}
async function eatQC() {
  const pkg = await get("https://www.donneesquebec.ca/recherche/api/3/action/package_show?id=e9a065a3-977a-479a-b935-dbfcd78347b6");
  const res = pkg.result.resources.find((r) => /csv/i.test(r.format));
  if (!res) throw new Error("no CSV in the Quebec fish guide");
  const files = await unzip(await get(res.url, { json: false }));
  const name = Object.keys(files).find((n) => /\.csv$/i.test(n));
  const rows = csvRows(files[name].toString("utf8"), ";");
  const waters = new Map(), num = (v) => (v === "" || v == null ? null : +v);
  for (const r of rows) {
    const id = r.NO_BQMA; if (!id) continue;
    let w = waters.get(id);
    if (!w) {   // "Sept Îles, Lac des" -> "Lac des Sept Îles"
      const m = r.HYDRONYME.match(/^(.*), ((?:Lac|Rivière|Réservoir|Fleuve|Petit lac|Grand lac|Étang|Ruisseau|Baie|Bassin)[^,]*)$/i);
      w = { n: m ? `${m[2]}${/'$/.test(m[2]) ? "" : " "}${m[1]}` : r.HYDRONYME, c: [r4(+r.LATITUDE), r4(+r.LONGITUDE)], f: [] };
      waters.set(id, w);
    }
    const en = QC_EN[r.NOM_COMMUN] || r.NOM_COMMUN;
    const e = [eatSp(en), [num(r.P_NB_REPAS), num(r.M_NB_REPAS), num(r.G_NB_REPAS)], [num(r.P_TAILLE_MIN_CM), num(r.M_TAILLE_MIN_CM), num(r.G_TAILLE_MIN_CM)], +r.AVERTISSEMENT || 0];
    if (/interdite/i.test(r.STATUT_PECHE)) e.push(1);
    w.f.push(e);
  }
  const out = [...waters.values()].filter((w) => isFinite(w.c[0]) && w.c[0] > 40);
  log(`  Quebec: ${out.length} lakes and rivers`);
  return { waters: out, from: res.url };
}
async function buildEat() {
  log("Safe to eat");
  const old = readOld("eat.json");
  let on, qc;
  try { on = await eatON(); } catch (e) { log(`  Ontario: ${e.message}; keeping the last good data`); }
  try { qc = await eatQC(); } catch (e) { log(`  Quebec: ${e.message}; keeping the last good data`); }
  if (!on && !qc && old) return;
  // a province that failed keeps its old waters, named with the old species list
  const keep = (w) => (old ? old[w].map((x) => ({ ...x, f: x.f.map((e) => [eatSp(old.sp[e[0]]), ...e.slice(1)]) })) : []);
  save("eat.json", { updated: iso(now), len: EAT_LEN, meals: EAT_MEALS, sp: EAT_SP, on: on ? on.waters : keep("on"), qc: qc ? qc.waters : keep("qc") });
}

// ---------- public fishing spots ----------
const INDEX_HTML = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const OVERPASS = process.env.OVERPASS_URLS ? process.env.OVERPASS_URLS.split(",") : JSON.parse(readFileSync(new URL("./overpass-servers.json", import.meta.url), "utf8")); // the data jobs' own list (the app's backup server had no data, 2026-12-05)
async function overpass(q) {
  let last;
  for (let round = 0; round < 2; round++) for (const url of OVERPASS) {
    try {
      const r = await fetch(url, { method: "POST", headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded" }, body: "data=" + encodeURIComponent(q), signal: AbortSignal.timeout(660000) });
      const t = await r.text();
      if (!r.ok || !t.startsWith("{")) throw new Error(`HTTP ${r.status}: ${t.slice(0, 160).replace(/\s+/g, " ")}`);
      const j = JSON.parse(t);
      if (j.remark && /runtime error|timed out|out of memory/i.test(j.remark)) throw new Error(j.remark.slice(0, 160));
      return j.elements || [];
    } catch (e) { last = e; log(`    ${url}: ${String(e.message).slice(0, 140)}`); await sleep(20000); }
  }
  throw last;
}
async function buildSpots() {
  log("Fishing spots");
  const old = readOld("spots.json");
  const out = new Map(), facts = (t) => [t.fee === "yes" ? "fee" : t.fee === "no" ? "free" : "", t.trailer === "yes" ? "trailers" : "", t.parking ? "parking" : "", t.surface && /concrete|asphalt|gravel|paved/.test(t.surface) ? t.surface : "", t.access === "private" || t.access === "customers" || t.access === "members" ? "private" : ""].filter(Boolean).join(", ");
  let osmOk = false;
  // A name ending in "launch" can be a paraglider, hang glider, kite or rocket launch, not a ramp (pre-launch check and
  // Fishing review B7, 2026-12-11: a paraglide launch near Whistler showed as a boat launch). Same words as NOT_BOAT in
  // fishing.js. A name that also says boat, canoe or kayak stays (Sled Lake Boat Launch).
  const NOT_BOAT_LAUNCH = /paragli|hang.?gli|parapente|deltaplane|vol libre|free.?fl|kite|rocket|fusée|balloon|montgolfi|drone|zip.?line|tyrolienne|toboggan|sled|luge/i;
  const notBoatName = (n) => NOT_BOAT_LAUNCH.test(n || "") && !/boat|bateau|canoe|canot|kayak|mise à l'eau/i.test(n || "");
  try {
    // One kind at a time, for all of Canada (a big query is more likely to time out).
    const parts = [['nwr["leisure"="fishing"]', 0], ['nwr["fishing"~"^(yes|designated)$"]["leisure"!="fishing"]', 0], ['nwr["leisure"="slipway"]', 2]];
    for (const [sel, kind] of parts) {
      const els = await overpass(`[out:json][timeout:600];area["ISO3166-1"="CA"][admin_level=2]->.ca;(${sel}(area.ca););out center tags;`);
      for (const el of els) {
        const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon, t = el.tags || {};
        if (lat == null || t.access === "no") continue;
        const k = kind === 2 ? 2 : t.man_made === "pier" || /pier|dock|wharf/i.test(t.fishing || "") ? 1 : 0;
        out.set(`o${el.type[0]}${el.id}`, [r4(lat), r4(lon), k, (t.name || "").slice(0, 60), facts(t)]);
      }
      log(`  OpenStreetMap ${sel}: ${els.length}`);
    }
    // Launches mapped only as a named park or pier ("Green Lake Launch" in Whistler has no slipway tag).
    const named = await overpass(`[out:json][timeout:600];area["ISO3166-1"="CA"][admin_level=2]->.ca;(nwr["name"~"(boat|^|[ -])launch$|boat ramp|mise à l'eau",i]["highway"!~"."]["leisure"!="slipway"](area.ca););out center tags;`);
    let nn = 0;
    for (const el of named) {
      const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon, t = el.tags || {};
      if (lat == null || t.access === "no" || t.access === "private") continue;
      // Not a boat launch: a paraglider, hang glider, kite, rocket or balloon launch (pre-launch check 2026-12-11: a
      // paraglide launch on a mountain near Whistler showed as a boat launch pin in Fishing).
      // Tags catch take-offs with a plain name ("Primary launch" in Victoria: sport=free_flying; Mt. McKenzie's near
      // Pemberton are also mapped as a viewpoint and a grass pitch with free_flying:site).
      if (notBoatName(t.name) || t.sport === "free_flying" || Object.keys(t).some((k) => k.startsWith("free_flying")) || t.aeroway || t.natural === "peak" || t.tourism === "viewpoint" || t.leisure === "pitch") continue;
      if ([...out.values()].some((o) => o[2] === 2 && Math.abs(o[0] - lat) < 0.0015 && Math.abs(o[1] - lon) < 0.002)) continue;
      out.set(`o${el.type[0]}${el.id}`, [r4(lat), r4(lon), 2, (t.name || "").slice(0, 60), facts(t)]);
      nn++;
    }
    log(`  OpenStreetMap named launches: ${nn}`);
    osmOk = true;
  } catch (e) { log(`  OpenStreetMap: ${e.message}; keeping the last good spots`); }
  if (!osmOk && old) for (const x of old.spots) if (x[5] !== "on" && !(x[2] === 2 && notBoatName(x[3]))) out.set(`old${x[0]},${x[1]}`, x.slice(0, 5));
  try {
    const LIO15 = "https://ws.lioservices.lrc.gov.on.ca/arcgis2/rest/services/LIO_OPEN_DATA/LIO_Open07/MapServer/15/query";
    let n = 0;
    for (let off = 0; ; off += 1000) {
      const j = await get(`${LIO15}?${new URLSearchParams({ where: "1=1", outFields: "FISHING_ACCESS_POINT_TYPE,SITE_NAME,PARKING_PRESENCE_FLG,ACCESSIBILITY_FLG,USER_FEE_FLG", outSR: "4326", f: "json", resultOffset: String(off), resultRecordCount: "1000", orderByFields: "OBJECTID" })}`);
      for (const f of j.features || []) {
        const a = f.attributes, g = f.geometry; if (!g) continue;
        const k = /launch/i.test(a.FISHING_ACCESS_POINT_TYPE || "") ? 2 : 0;
        const fx = [a.FISHING_ACCESS_POINT_TYPE && !/launch/i.test(a.FISHING_ACCESS_POINT_TYPE) ? a.FISHING_ACCESS_POINT_TYPE.toLowerCase() : "", /^y/i.test(a.PARKING_PRESENCE_FLG) ? "parking" : "", /^y/i.test(a.ACCESSIBILITY_FLG) ? "wheelchair access" : "", /^y/i.test(a.USER_FEE_FLG) ? "fee" : /^no?$/i.test(a.USER_FEE_FLG) ? "no fee listed" : ""].filter(Boolean).join(", ");
        // (the flags say "Yes", "No" or "Unknown"; unknown says nothing)
        // the same place in both: Ontario's says more
        for (const [key, x] of out) if (x[2] === k && Math.abs(x[0] - g.y) < 0.0008 && Math.abs(x[1] - g.x) < 0.0011) out.delete(key);
        out.set(`on${a.SITE_NAME}|${g.y.toFixed(4)}`, [r4(g.y), r4(g.x), k, String(a.SITE_NAME || "").slice(0, 60), fx, "on"]);
        n++;
      }
      if (!j.exceededTransferLimit && (j.features || []).length < 1000) break;
    }
    log(`  Ontario access points: ${n}`);
  } catch (e) {
    log(`  Ontario: ${e.message}; keeping the last good access points`);
    if (old) for (const x of old.spots) if (x[5] === "on") out.set(`old${x[0]},${x[1]}`, x);
  }
  // BC's coastal boat launches (an older provincial list): adds the saltwater ramps OpenStreetMap is missing.
  try {
    const bl = await databc("WHSE_ENVIRONMENTAL_MONITORING.CHRA_BOAT_LAUNCHES_POINT", "", "");
    let n = 0;
    for (const f of bl) {
      const c = f.geometry && f.geometry.coordinates; if (!c) continue;
      const [x, y] = c;
      if ([...out.values()].some((o) => o[2] === 2 && Math.abs(o[0] - y) < 0.003 && Math.abs(o[1] - x) < 0.004)) continue;
      const p = f.properties || {}, name = p.LAUNCH_NAME || p.NAME || p.SITE_NAME || p.FACILITY_NAME || "";
      out.set(`bcl${y.toFixed(4)},${x.toFixed(4)}`, [r4(y), r4(x), 2, String(name).slice(0, 60), "", "bc"]);
      n++;
    }
    log(`  BC coastal launches added: ${n} of ${bl.length}`);
  } catch (e) {
    log(`  BC coastal launches: ${e.message}`);
    if (old) for (const x of old.spots) if (x[5] === "bc") out.set(`old${x[0]},${x[1]}`, x);
  }
  if (!out.size) { log("  no spots: keeping the last good file"); return; }
  const spots = [...out.values()].map((x) => { while (x.length > 3 && !x[x.length - 1]) x.pop(); return x; }).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  save("spots.json", { updated: iso(now), spots });
}

// ---------- walk-in stocked lakes ----------
// alex: "find all the hidden fishing spots". A lake that's stocked (so it has fish) but has no road near it sees few
// anglers: you have to walk in. For BC and Ontario, each stocked lake or pond is checked against the official road
// maps: BC's Digital Road Atlas (every public, resource and private road; not trails) and active forest road permits
// (FTEN), Ontario's Road Network (ORN) and MNRF forest roads (not the ones marked impassable or with the roadbed gone).
// The distance is measured from the shore (the lake's size as a circle, from the Freshwater Atlas or Ontario's
// Hydro Network). Lakes bigger than 3 km² aren't counted: their centre is too far from the shore for a circle.
// [lat, lon, name, province, km to the nearest road (1: more than 1 km, 2: more than 2 km, 4: more than 4 km), hectares]
const WALK_KM = [1, 2, 4];
async function pool(items, n, fn) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const x = items[i++]; await fn(x); } })); }
async function bcRoads(lat, lon, m) {
  const pt = `SRID=4326;POINT(${lon} ${lat})`;
  const hits = async (layer, where) => {
    const p = new URLSearchParams({ service: "WFS", version: "2.0.0", request: "GetFeature", typeName: `pub:${layer}`, resultType: "hits", CQL_FILTER: `DWITHIN(GEOMETRY,${pt},${m},meters) AND ${where}` });
    for (let t = 0; t < 4; t++) {
      try {
        const r = await fetch(`${WFS}?${p}`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(60000) });
        const n = (await r.text()).match(/numberMatched="(\d+)"/);
        if (n) return +n[1];
      } catch {}
      await sleep(3000 * (t + 1));
    }
    throw new Error("DataBC roads didn't answer");
  };
  return (await hits("WHSE_BASEMAPPING.DRA_DGTL_ROAD_ATLAS_MPAR_SP", "ROAD_CLASS NOT IN ('trail','ferry','water','proposed','runway')"))
    || hits("WHSE_FOREST_TENURE.FTEN_ROAD_SECTION_LINES_SVW", "LIFE_CYCLE_STATUS_CODE = 'ACTIVE' AND RETIREMENT_DATE IS NULL");
}
const LIO = "https://ws.lioservices.lrc.gov.on.ca/arcgis2/rest/services/LIO_OPEN_DATA/";
async function lioQuery(path, params) {
  return get(`${LIO}${path}/query?${new URLSearchParams({ geometryType: "esriGeometryPoint", inSR: "4326", spatialRel: "esriSpatialRelIntersects", units: "esriSRUnit_Meter", f: "json", ...params })}`);
}
async function onRoads(lat, lon, m) {
  const q = (path, where) => lioQuery(path, { geometry: `${lon},${lat}`, distance: String(m), where, returnCountOnly: "true" }).then((j) => { if (j.count == null) throw new Error("Ontario roads didn't answer"); return j.count; });
  return (await q("LIO_Open09/MapServer/0", "1=1"))
    || q("LIO_Open09/MapServer/18", "(PASSABLE_IND IS NULL OR PASSABLE_IND <> 'N') AND (ROADBED_DESTROYED_IND IS NULL OR ROADBED_DESTROYED_IND <> 'Y')");
}
async function buildWalkin() {
  log("Walk-in stocked lakes");
  const st = readOld("stocked.json");
  if (!st) { log("  no stocked.json yet"); return; }
  const lakes = st.waters.filter((w) => (w.p === "bc" || w.p === "on") && !/\b(river|creek|brook|stream|canal|harbour|bay|slough)\b/i.test(w.n))
    .filter((w) => !process.env.WALK_P || w.p === process.env.WALK_P).slice(0, +process.env.WALK_LIMIT || Infinity);   // WALK_P=bc WALK_LIMIT=50 for a quick test
  // Each lake's size: BC from the Freshwater Atlas (by waterbody id), Ontario from the Hydro Network (the waterbody at
  // the stocking point, the one with the same name when there are a few).
  const ha = new Map();
  const bcIds = [...new Set(lakes.filter((w) => w.p === "bc" && w.id).map((w) => w.id))];
  for (let i = 0; i < bcIds.length; i += 60) {
    const list = bcIds.slice(i, i + 60).map((s) => `'${s.replace(/'/g, "''")}'`).join(",");
    try {
      for (const f of await databc("WHSE_BASEMAPPING.FWA_LAKES_POLY", "WATERBODY_KEY_GROUP_CODE_50K,AREA_HA", `WATERBODY_KEY_GROUP_CODE_50K IN (${list})`)) {
        const k = f.properties.WATERBODY_KEY_GROUP_CODE_50K; ha.set(`bc${k}`, Math.max(ha.get(`bc${k}`) || 0, f.properties.AREA_HA || 0));
      }
    } catch (e) { log(`    lake sizes: ${e.message}`); }
  }
  log(`  BC lake sizes: ${ha.size}`);
  let failed = 0;
  await pool(lakes.filter((w) => w.p === "on"), 4, async (w) => {
    try {
      const j = await lioQuery("LIO_Open01/MapServer/25", { geometry: `${w.c[1]},${w.c[0]}`, distance: "300", outFields: "OFFICIAL_NAME_LABEL,SYSTEM_CALCULATED_AREA", returnGeometry: "false" });
      const fs = (j.features || []).map((f) => f.attributes), base = w.n.replace(/\s*\(.*\)$/, "").toLowerCase();
      const f = fs.find((a) => a.OFFICIAL_NAME_LABEL && a.OFFICIAL_NAME_LABEL.toLowerCase() === base) || fs.sort((a, b) => b.SYSTEM_CALCULATED_AREA - a.SYSTEM_CALCULATED_AREA)[0];
      if (f) ha.set(`on${w.n}|${w.c}`, f.SYSTEM_CALCULATED_AREA / 1e4);
    } catch { failed++; }
  });
  log(`  lake sizes: ${ha.size}`);
  const out = [];
  let done = 0;
  await pool(lakes, 6, async (w) => {
    if (++done % 250 === 0) log(`    ${done} of ${lakes.length}`);
    const a = w.p === "bc" ? ha.get(`bc${w.id}`) : ha.get(`on${w.n}|${w.c}`);
    if (a == null || a > 300) return;   // unknown size, or too big to measure from the middle
    const shore = Math.sqrt((a * 1e4) / Math.PI), roads = w.p === "bc" ? bcRoads : onRoads;
    try {
      let km = 0;
      for (const k of WALK_KM) { if (await roads(w.c[0], w.c[1], Math.round(shore + k * 1000))) break; km = k; }
      if (km) out.push([w.c[0], w.c[1], w.n, w.p, km, Math.round(a * 10) / 10]);
    } catch { failed++; }
  });
  log(`  ${out.length} walk-in lakes of ${lakes.length} stocked lakes checked (${failed} failed)`);
  const old = readOld("walkin.json");
  if (failed > lakes.length / 4 && old) { log("  too many failed: keeping the last good file"); return; }
  out.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  save("walkin.json", { updated: iso(now), w: out });
}

// ---------- boating rules ----------
// Transport Canada's Vessel Operation Restriction Regulations: the schedules list every water with a boating rule
// (no boats, no motors, 7.5 kW electric only, a horsepower or speed limit, no towing or wake surfing at some hours).
// The web edition is one long page of tables with each water's name and position; Alberta's give a land survey
// reference instead, so those are matched by name in the app. boating.json: { rules: [[lat|null, lon|null, schedule,
// province, name, local name or place, limit]] }
const VORR = "https://tc.canada.ca/en/marine-transportation/marine-safety/boating-safety/schedules-vessel-operation-restriction-regulations-2nd-edition-april-2026";
async function buildBoating() {
  log("Boating rules");
  let page;
  try { page = String(await get(VORR, { json: false })); } catch (e) { log(`  ${e.message}; keeping the last good file`); return; }
  const text = (h) => String(h).replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'").replace(/\s+/g, " ").trim();
  const PROVS = { "british columbia": "bc", alberta: "ab", saskatchewan: "sk", manitoba: "mb", ontario: "on", quebec: "qc", "new brunswick": "nb", "nova scotia": "ns", "prince edward island": "pe", "newfoundland": "nl", yukon: "yt", "northwest territories": "nt", nunavut: "nu" };
  const dms = (t) => [...t.matchAll(/(\d{1,3})°\s*(\d{1,2})[′']\s*(?:(\d{1,2}(?:\.\d+)?)[″"])?/g)].map((m) => +m[1] + +m[2] / 60 + (+m[3] || 0) / 3600);
  const rules = [];
  let sched = 0, prov = "";
  // Walk the page in order: schedule headings, province headings, then table rows.
  for (const m of page.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>|<h[3-6][^>]*>([\s\S]*?)<\/h[3-6]>|<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    if (m[1] != null) { const n = text(m[1]).match(/^Schedule (\d)/); sched = n ? +n[1] : 0; continue; }
    if (m[2] != null) { const h = text(m[2]).toLowerCase(); for (const [k, v] of Object.entries(PROVS)) if (h.includes(k)) prov = v; continue; }
    if (!sched || !prov) continue;
    const cells = [...m[3].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => text(c[1]));
    if (cells.length < 3 || !/^\d/.test(cells[0])) continue;
    const name = cells[1], all = cells.join(" "), d = dms(all);
    const lat = d.length >= 2 ? +d[0].toFixed(4) : null, lon = d.length >= 2 ? -d[1].toFixed(4) : null;
    const last = cells[cells.length - 1];
    const limit = sched === 4 || sched === 5 ? (last.match(/^\d+(\.\d+)?$/) || [""])[0] : sched === 6 || sched === 7 ? (/\d\s*(h|:)|sunrise|sunset|lever|coucher/i.test(cells[2] || "") ? cells[2] : "") : "";
    const where = cells.slice(2, cells.length - (limit && (sched === 4 || sched === 5) ? 1 : 0)).filter((c) => !/°/.test(c) && !/^(NE|NW|SE|SW|N|S|E|W)?\s*\d+-\d+-\d+/.test(c)).join(", ");
    if (!name) continue;
    rules.push([lat, lon, sched, prov, name, where.replace(/^[,\s]+|[,\s]+$/g, "").slice(0, 120), limit]);
  }
  if (rules.length < 500) { log(`  only ${rules.length} rows read; keeping the last good file`); return; }
  log(`  ${rules.length} waters`);
  save("boating.json", { updated: iso(now), src: VORR, rules });
}

// fishlist.json: which fish have been recorded near each place where the province publishes no fish list for its waters
// (alex: "fish lists for Alberta rivers and the Atlantic provinces"). Nova Scotia's Freshwater Fish Species Distribution
// Records (data.novascotia.ca, a fish survey of each lake) as points [lat, lon, water, [species]]; and for Alberta, New
// Brunswick, Nova Scotia, PEI and Newfoundland and Labrador every georeferenced fish record on GBIF.org (museum
// collections, surveys and iNaturalist observations) within 3 km, gathered into 0.05° cells {"row_col": [species]}.
// sp: [common name, scientific name, 1 if a sea fish]. The app shows the cells around a spot as "recorded nearby".
const FISH_ORDERS = [1313, 548, 587, 1153, 708, 1103, 549, 588, 590, 538, 1068, 495, 1069, 550, 547, 1310, 494, 1167];   // GBIF backbone orders of ray-finned fish
const FL_NAMES = { "Gasterosteus aculeatus": "Threespine Stickleback", "Pollachius virens": "Pollock", "Myoxocephalus scorpius": "Shorthorn Sculpin", "Salvelinus alpinus": "Arctic Char",
  "Salvelinus namaycush": "Lake Trout", "Salvelinus fontinalis": "Brook Trout", "Tautoga onitis": "Tautog", "Morone saxatilis": "Striped Bass", "Oncorhynchus mykiss": "Rainbow Trout",
  "Salvelinus confluentus": "Bull Trout", "Oncorhynchus clarkii": "Cutthroat Trout", "Prosopium williamsoni": "Mountain Whitefish", "Sander vitreus": "Walleye", "Esox lucius": "Northern Pike",
  "Perca flavescens": "Yellow Perch", "Hiodon alosoides": "Goldeye", "Lota lota": "Burbot", "Coregonus clupeaformis": "Lake Whitefish", "Thymallus arcticus": "Arctic Grayling",
  "Salmo salar": "Atlantic Salmon", "Salmo trutta": "Brown Trout", "Micropterus dolomieu": "Smallmouth Bass", "Esox niger": "Chain Pickerel", "Ameiurus nebulosus": "Brown Bullhead",
  "Osmerus mordax": "Rainbow Smelt", "Microgadus tomcod": "Atlantic Tomcod", "Alosa pseudoharengus": "Alewife (Gaspereau)", "Carassius gibelio": "Prussian Carp", "Cyprinus carpio": "Common Carp",
  "Gadus morhua": "Atlantic Cod", "Scomber scombrus": "Atlantic Mackerel", "Morone americana": "White Perch", "Catostomus commersonii": "White Sucker", "Semotilus corporalis": "Fallfish" };
const FL_PROVS = ["Alberta", "New Brunswick", "Nova Scotia", "Prince Edward Island", "Newfoundland and Labrador"];
// Nova Scotia's survey is in UTM zone 20 (NAD83): back to latitude and longitude.
// Nova Scotia's stocking points are UTM zone 20, except Cape Breton's far east (zone 21) and Digby (zone 19): read as
// zone 20, 7 Cape Breton ponds landed in New Brunswick and Harris Lake in the sea (Fishing review B4, 2026-12-10). A
// point is zone 21 when it's in Cape Breton County with an easting a zone-20 point there can't have, zone 19 in
// Digby or Yarmouth the same way.
// Nova Scotia's points (stocking and the fish survey): zone 20, but some Cape Breton rows are in zone 21 and some Digby or
// Yarmouth rows in zone 19. A Cape Breton county's point that still lands south of the island (Isle Madame's south shore
// is about 45.47°N) is a typo: null, left out by both readers.
const NS_CB = /cape breton|victoria|richmond|inverness/i;
function utmNS(e, n, county) {
  const c = String(county || "");
  const ll = NS_CB.test(c) && e < 450000 ? utm20(e, n, 21) : /digby|yarmouth/i.test(c) && e > 650000 ? utm20(e, n, 19) : utm20(e, n);
  return NS_CB.test(c) && ll[0] < 45.42 ? null : ll;
}
function utm20(e, n, zone = 20) {
  const a = 6378137, f = 1 / 298.257222101, k0 = 0.9996, e2 = f * (2 - f), ep2 = e2 / (1 - e2), lon0 = (zone * 6 - 183) * Math.PI / 180;
  const x = e - 500000, M = n / k0, mu = M / (a * (1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 ** 3 / 256)), e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 * e1 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu) + (151 * e1 ** 3 / 96) * Math.sin(6 * mu);
  const C1 = ep2 * Math.cos(p1) ** 2, T1 = Math.tan(p1) ** 2, N1 = a / Math.sqrt(1 - e2 * Math.sin(p1) ** 2), R1 = a * (1 - e2) / (1 - e2 * Math.sin(p1) ** 2) ** 1.5, D = x / (N1 * k0);
  const lat = p1 - (N1 * Math.tan(p1) / R1) * (D * D / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2) * D ** 4 / 24 + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ep2 - 3 * C1 * C1) * D ** 6 / 720);
  const lon = lon0 + (D - (1 + 2 * T1 + C1) * D ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ep2 + 24 * T1 * T1) * D ** 5 / 120) / Math.cos(p1);
  return [+(lat * 180 / Math.PI).toFixed(4), +(lon * 180 / Math.PI).toFixed(4)];
}
async function buildFishList() {
  log("Fish lists (GBIF, Nova Scotia survey)");
  const old = readOld("fishlist.json");
  const sci = new Map();   // speciesKey -> scientific name
  const cells = new Map();
  const add = (lat, lon, key) => { const c = `${Math.floor(lat * 20)}_${Math.floor(lon * 20)}`; if (!cells.has(c)) cells.set(c, new Set()); cells.get(c).add(key); };
  let n = 0;
  for (const prov of FL_PROVS) {
    for (let off = 0; off < 60000; off += 300) {
      const q = new URLSearchParams({ country: "CA", stateProvince: prov, hasCoordinate: "true", hasGeospatialIssue: "false", occurrenceStatus: "PRESENT", limit: "300", offset: String(off) });
      FISH_ORDERS.forEach((k) => q.append("taxonKey", k));
      // Only records whose licence allows any use, paid apps included (data rights check, alex 2026-11-26): CC BY-NC left out.
      ["CC0_1_0", "CC_BY_4_0"].forEach((l) => q.append("license", l));
      let j;
      try { j = await get(`https://api.gbif.org/v1/occurrence/search?${q}`); } catch (e) { log(`  ${prov}: ${e.message}`); if (old) { log("  keeping the last good file"); return; } break; }
      for (const r of j.results || []) {
        if (!r.speciesKey || r.decimalLatitude == null || (r.coordinateUncertaintyInMeters || 0) > 3000 || /^(FOSSIL_SPECIMEN|LIVING_SPECIMEN|MATERIAL_SAMPLE)$/.test(r.basisOfRecord)) continue;
        sci.set(r.speciesKey, r.species); add(r.decimalLatitude, r.decimalLongitude, r.speciesKey); n++;
      }
      if (j.endOfRecords || !(j.results || []).length) break;
    }
    log(`  ${prov}: ${n} records so far`);
  }
  // A species recorded in only one cell is most often a museum or market fish (an arapaima "in Calgary"): left out.
  const seen = new Map(); for (const set of cells.values()) for (const k of set) seen.set(k, (seen.get(k) || 0) + 1);
  for (const k of [...sci.keys()]) if (seen.get(k) < 2) sci.delete(k);
  for (const set of cells.values()) for (const k of [...set]) if (!sci.has(k)) set.delete(k);
  for (const [c, set] of cells) if (!set.size) cells.delete(c);
  // Common names (Canada's usual name first, else GBIF's most used English one) and whether it's a sea fish, once per species.
  const sp = [], idx = new Map();
  const byName = new Map();
  await pool([...sci.keys()], 4, async (k) => {
    const [v, pr] = await Promise.all([get(`https://api.gbif.org/v1/species/${k}/vernacularNames?limit=100`).catch(() => null), get(`https://api.gbif.org/v1/species/${k}/speciesProfiles?limit=50`).catch(() => null)]);
    const names = {}; for (const x of (v && v.results) || []) if (x.language === "eng" && x.vernacularName) { const t = x.vernacularName.trim().toLowerCase(); names[t] = (names[t] || 0) + 1; }
    const best = Object.entries(names).sort((a, b) => b[1] - a[1])[0];
    const prof = (pr && pr.results) || [];
    const sea = prof.some((x) => x.marine === true) && !prof.some((x) => x.freshwater === true) ? 1 : 0;
    const common = FL_NAMES[sci.get(k)] || (best ? best[0].replace(/(^|[\s-])([a-z])/g, (m, a, b) => a + b.toUpperCase()) : sci.get(k));
    byName.set(k, [common, sci.get(k), sea]);
  });
  for (const k of [...sci.keys()].sort((a, b) => byName.get(a)[0].localeCompare(byName.get(b)[0]))) { idx.set(k, sp.length); sp.push(byName.get(k)); }
  // Nova Scotia's lake survey: by water, with the species found there.
  const ns = [];
  try {
    const rows = await get("https://data.novascotia.ca/resource/jgyj-d4fh.json?$limit=50000");
    const norm = (t) => String(t).toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z]/g, "").replace(/charr$/, "char");
    const nameIdx = (common) => { let i = sp.findIndex((x) => norm(x[0]) === norm(common)); if (i < 0) { i = sp.length; sp.push([common.replace(/\s+/g, " "), "", 0]); } return i; };
    const waters = new Map();
    for (const r of rows) {
      if (!r.easting || !r.northing || !r.species_common_name) continue;
      const k = `${r.name}|${r.easting}|${r.northing}`;
      if (!waters.has(k)) waters.set(k, { ll: utmNS(+r.easting, +r.northing, r.county), name: r.name, s: new Set() });
      waters.get(k).s.add(nameIdx(r.species_common_name.trim()));
    }
    for (const w of waters.values()) if (w.ll && w.ll[0] > 43 && w.ll[0] < 47.2 && w.ll[1] > -66.6 && w.ll[1] < -59.5) ns.push([...w.ll, w.name, [...w.s]]);
    log(`  Nova Scotia survey: ${ns.length} waters`);
  } catch (e) { log(`  Nova Scotia survey: ${e.message}`); if (old) ns.push(...(old.ns || [])); }
  if (n < 5000) { log(`  only ${n} records; keeping the last good file`); return; }
  const out = {}; for (const [c, set] of cells) out[c] = [...set].map((k) => idx.get(k)).sort((a, b) => a - b);
  log(`  ${sp.length} species, ${cells.size} cells`);
  save("fishlist.json", { updated: iso(now), src: "GBIF.org occurrence data (CC0, CC BY, CC BY-NC) and Nova Scotia Freshwater Fish Species Distribution Records", sp, cells: out, ns });
}

// qcrules.json: Quebec's seasons and limits, from its own regulations site (peche.faune.gouv.qc.ca/RegPec, the tables
// behind "Fishing periods, limits and exceptions"): each zone's general rules and the rules of every body of water with
// an exception (the ID_ENDRO of the exceptions map layer the app already reads at a spot). Rows are
// [period, species, catch limit, length limit, fishing device, note].
const REGPEC = "https://peche.faune.gouv.qc.ca/RegPec/en/Info";
async function buildQcRules() {
  log("Quebec seasons and limits");
  const old = readOld("qcrules.json");
  const txt = (h) => String(h).replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&#233;/g, "é").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
  const grid = (h) => {
    h = String(h).replace(/<script[\s\S]*?<\/script>/g, "");
    const rows = []; let period = "";
    for (const m of h.matchAll(/<tr[^>]*class="(dxgv(?:GroupRow|DataRow))[^"]*"[^>]*>([\s\S]*?)<\/tr>/g)) {
      const c = [...m[2].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((x) => txt(x[1])).filter((x, i, a) => !(x === "" && i < 2 && m[1] === "dxgvDataRow"));
      if (m[1] === "dxgvGroupRow") { const p = c.filter(Boolean).pop() || ""; if (/^Period/i.test(p)) period = p.replace(/^Period\s*/i, ""); continue; }
      const d = c.filter((x, i) => i >= c.length - 5);
      if (d[0]) rows.push([period, ...d]);
    }
    return rows;
  };
  // This year's season id, from zone 1's page.
  let saisn;
  try { saisn = String(await get(`${REGPEC}/Reglements?id_zone=1`, { json: false })).match(/id="id_saisn_VI"[^>]*value="(\d+)"/)[1]; } catch (e) { log(`  ${e.message}; keeping the last good file`); return; }
  const zones = {}, waters = {};
  await pool(Array.from({ length: 29 }, (_, i) => i + 1), 3, async (z) => {
    try { zones[z] = grid(await get(`${REGPEC}/PartialGrilleReglementsZone?id_zone=${z}&id_saisn=${saisn}&courantes=False`, { json: false, tries: 3 })); } catch (e) { log(`  zone ${z}: ${e.message}`); if (old && old.zones[z]) zones[z] = old.zones[z]; }
  });
  // Every water with an exception, from the exceptions map layer.
  const ids = [];
  for (let off = 0; off < 10000; off += 1000) {
    const j = await get(`https://peche.faune.gouv.qc.ca/arcgiswa/rest/services/PRODC-E/PlansEauExceptions/MapServer/2/query?${new URLSearchParams({ where: "1=1", outFields: "ID_ENDRO,ID_ZONE", returnGeometry: "false", resultOffset: String(off), resultRecordCount: "1000", f: "json" })}`).catch(() => null);
    const f = (j && j.features) || []; f.forEach((x) => ids.push([x.attributes.ID_ENDRO, x.attributes.ID_ZONE]));
    if (f.length < 1000) break;
  }
  const seen = new Set(), todo = ids.filter(([id]) => !seen.has(id) && seen.add(id));
  let ok = 0;
  await pool(todo, 4, async ([id, z]) => {
    try { const r = grid(await get(`${REGPEC}/PartialGrilleReglementsPlanEau?id_zone=${z}&id_saisn=${saisn}&courantes=False&id_endro=${id}`, { json: false, tries: 2 })); if (r.length) { waters[id] = r; ok++; } }
    catch { if (old && old.waters[id]) waters[id] = old.waters[id]; }
  });
  log(`  ${Object.keys(zones).length} zones, ${ok} of ${todo.length} waters read`);
  if (Object.keys(zones).length < 20 || ok < todo.length / 2) { log("  too few; keeping the last good file"); return; }
  save("qcrules.json", { updated: iso(now), src: `${REGPEC}/Reglements`, zones, waters });
}

// onrules.json: Ontario's seasons and limits for each Fisheries Management Zone, from the zone pages of the Ontario
// Fishing Regulations Summary (ontario.ca): zone-wide [species, season, limits], species exceptions [species, season,
// limits, water], waterbody exceptions [water, where, [rules]] and fish sanctuaries [when closed, water]. The app finds a
// lake's own lines by its name.
async function buildOnRules() {
  log("Ontario seasons and limits");
  const old = readOld("onrules.json");
  const txt = (h) => String(h).replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "").replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;|’/g, "'").replace(/\s+/g, " ").trim();
  const zones = {};
  await pool(Array.from({ length: 20 }, (_, i) => i + 1), 3, async (z) => {
    let h;
    try { h = String(await get(`https://www.ontario.ca/document/ontario-fishing-regulations-summary/fisheries-management-zone-${z}`, { json: false, tries: 3 })); }
    catch (e) { log(`  zone ${z}: ${e.message}`); if (old && old.zones[z]) zones[z] = old.zones[z]; return; }
    // The pages as of December 2026 (bug hunt 2, 2026-12-25): every <li> carries an id, which left every list unread (a
    // lake's own rules came out empty), and a long dash (—) stands where " - " did, which the app splits a rule on.
    h = h.replace(/<li\b[^>]*>/g, "<li>").replace(/\s*(?:&nbsp;|&#160;|\s)(?:—|&mdash;|&#8212;)(?:&nbsp;|&#160;|\s)\s*/g, " - ");
    const sec = (title) => { const i = h.search(new RegExp(`<h2[^>]*>\\s*${title}`)); if (i < 0) return ""; const j = h.indexOf("<h2", i + 5), t = h.slice(i, j < 0 ? undefined : j), n = t.indexOf("<nav"); return n < 0 ? t : t.slice(0, n); };   // not the page's own menu after the last list
    // The pages write a label three ways: <strong>Season</strong>:, <strong>Season:</strong> and a bare "Limits:" (bug hunt 2,
    // 2026-12-25: Zone 6's lake trout came out with no season or limit, Zones 9 and 10's trout and salmon total with no limit).
    const sl = (p) => { const S = (p.match(/<strong>Season:?<\/strong>:?([\s\S]*?)(<br|<\/p>)/) || [])[1], Lm = (p.match(/(?:<strong>Limits:?<\/strong>|<p>\s*Limits):?([\s\S]*?)(?:<br\s*\/?>\s*<strong>|<\/p>)/) || [])[1]; return [txt(S || "").replace(/^:\s*/, ""), txt(Lm || "").replace(/^:\s*/, "")]; };
    const wide = [];
    for (const m of sec("Zone-wide seasons").matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>([\s\S]*?)(?=<h3|$)/g)) {
      // A fish split into kinds, each with its own seasons (Zone 20's bass: largemouth and smallmouth under <h4>, each with
      // an early catch and release season and a regular one): one row per kind, both seasons kept in words, and no single
      // season for the app to call open or closed. It came out as one row whose name was the whole block of text.
      const kinds = [...m[2].matchAll(/<h4[^>]*>([\s\S]*?)<\/h4>\s*(<p>[\s\S]*?<\/p>)/g)];
      for (const k of kinds) {
        if (/<strong>Season:?<\/strong>/.test(k[2])) { wide.push([txt(k[1]), ...sl(k[2])]); continue; }
        const bits = k[2].split(/<br\s*\/?>/i).map(txt).filter(Boolean), out = [];
        for (const b of bits) { if (/^Limits:?/i.test(b) && out.length) out[out.length - 1] += `, ${b.replace(/^Limits:?\s*/i, "")}`; else out.push(b); }
        wide.push([txt(k[1]), "", out.join(". ").slice(0, 400)]);
      }
      const p1 = kinds.length ? null : m[2].match(/^\s*(<p>[\s\S]*?<\/p>)/);
      if (p1) {
        const row = [txt(m[1]), ...sl(p1[1])];
        // Limits that differ by who is fishing (Zone 5's walleye and lake trout: "Limits: Ontario and Canadian residents",
        // then a list, then "Limits: Non-Canadian residents" and its list): the paragraph holds only the group's name, and
        // the card printed "Ontario and Canadian residents a day" with no number. Each group is read with its own list.
        if (row[2] && !/\d/.test(row[2])) {
          const groups = [...m[2].matchAll(/Limits:?<\/strong>:?\s*([^<]*?)\s*<\/p>\s*<ul>([\s\S]*?)<\/ul>/g)].map((g) => `${txt(g[1])}: ${[...g[2].matchAll(/<li>([\s\S]*?)<\/li>/g)].map((l) => txt(l[1])).join(". ")}`).filter((g) => /\d/.test(g));
          if (groups.length) row[2] = groups.join(". ").slice(0, 500);   // "no limit" and the like stay as read
        }
        wide.push(row);
      }
    }
    // Better no line than a wrong one: a name that is a block of text, or a fish with neither season nor limit read.
    for (let i = wide.length - 1; i >= 0; i--) if (wide[i][0].length > 60 || (!wide[i][1] && !wide[i][2])) { log(`  zone ${z}: left out "${wide[i][0].slice(0, 50)}" (not read)`); wide.splice(i, 1); }
    const spx = [];
    for (const m of sec("Species exceptions").matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>([\s\S]*?)(?=<h3|$)/g)) {
      // A season and its limits (in one paragraph or two), then the waters they are for, in one list or several (two
      // columns, lists inside a list): each water is an innermost <li>. The next season or limits after a list starts anew.
      let season = "", limits = "", listed = false;
      for (const b of m[2].matchAll(/(<p>\s*<strong>(?:Season|Limits)[\s\S]*?<\/p>)|<li>((?:(?!<li>|<\/li>)[\s\S])*)<\/li>/g)) {
        if (b[1]) { if (listed) { season = limits = ""; listed = false; } const [a, c] = sl(b[1]); if (a) season = a; if (c) limits = c; }
        else if (season || limits) { listed = true; const t = txt(b[2]).slice(0, 300); if (t) spx.push([txt(m[1]), season, limits, t]); }
      }
    }
    const wx = [];
    // Rules given fish by fish with the lakes listed under each (Algonquin Park's own rules, Zone 15): a line for each lake.
    // They were read as waters named "Limits:" and "Season:".
    const wxSec = sec("Waterbody exceptions");
    for (const m of wxSec.matchAll(/<h5[^>]*>([\s\S]*?)<\/h5>([\s\S]*?)(?=<h[2-5]|<p>\s*<strong>(?!Season|Limits|Gear)|$)/g))
      for (const b of m[2].matchAll(/(<p>[\s\S]*?<\/p>)\s*<ul>([\s\S]*?)<\/ul>/g)) {
        const [season, limits] = sl(b[1]), gear = txt((b[1].match(/<strong>Gear restriction:?<\/strong>:?([\s\S]*?)(<br|<\/p>)/) || [])[1] || "").replace(/^:\s*/, "");
        const rules = [season && `${txt(m[1])} - ${/^(open|closed)/i.test(season) ? season : `open from ${season}`}`, limits && `${txt(m[1])} - ${limits}`, gear && `${txt(m[1])} - ${gear}`].filter(Boolean);
        for (const li of b[2].matchAll(/<li>([\s\S]*?)<\/li>/g)) { const t = txt(li[1]), at = (t.match(/\(\d[^)]*\)\s*$/) || [""])[0]; if (rules.length) wx.push([t.slice(0, t.length - at.length).trim(), at.trim(), rules.map((x) => x.slice(0, 400))]); }
      }
    // A water's rules are the outer list's own lines: a list inside a line (the places a sanctuary covers, "Also
    // including:" and its rivers) belongs to that line, not to the rules, and the outer list ends at its own </ul>
    // (Lake Nipigon lost 10 of its 19 lines, its lake trout season among them, at the first list inside).
    const topItems = (from) => {   // from: just after the outer <ul>
      const items = []; let depth = 1, li = 0, cur = "", at = from;
      for (const t of wxSec.slice(from).matchAll(/<(\/?)(ul|li)>/g)) {
        const pos = from + t.index;
        if (li === 1 && depth === 1) cur += wxSec.slice(at, pos);
        at = pos + t[0].length;
        if (t[2] === "ul") { depth += t[1] ? -1 : 1; if (!depth) break; }
        else if (depth === 1) { if (t[1]) { items.push(cur); cur = ""; li = 0; } else li = 1; }
      }
      return items;
    };
    for (const m of wxSec.matchAll(/<p>\s*<strong>(?!Season|Limits|Gear)([\s\S]*?)<\/strong>([\s\S]*?)<\/p>\s*<ul>/g))
      wx.push([txt(m[1]), txt(m[2]).replace(/^[-–\s]+/, "").slice(0, 300), topItems(m.index + m[0].length).map((x) => txt(x).slice(0, 400)).filter((x) => x && !/^also including:?$/i.test(x))]);
    const sanct = [];
    for (const m of sec("Fish sanctuaries").matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>([\s\S]*?)(?=<h3|$)/g))
      for (const li of m[2].matchAll(/<li>([\s\S]*?)<\/li>/g)) sanct.push([txt(m[1]), txt(li[1]).slice(0, 300)]);
    if (wide.length < 3) { log(`  zone ${z}: only ${wide.length} species read`); if (old && old.zones[z]) zones[z] = old.zones[z]; return; }
    zones[z] = { wide, spx, wx, sanct };
  });
  const n = Object.keys(zones).length;
  log(`  ${n} zones, ${Object.values(zones).reduce((a, z) => a + z.wx.length, 0)} waterbody exceptions`);
  if (n < 15) { log("  too few; keeping the last good file"); return; }
  save("onrules.json", { updated: iso(now), src: "https://www.ontario.ca/document/ontario-fishing-regulations-summary", zones });
}

// tidal.json: what you may keep in each of BC's tidal Pacific Fishery Management Areas, read from Fisheries and Oceans
// Canada's area pages (the same pages anglers check): for each section (Salmon, Other finfish, Crab, Shrimp and prawns,
// Bivalves…) the species rows [section, species, subareas, min size, gear, daily limit, status] and the restrictions
// [section, species, where, type, details], and the bivalve shellfish closures for each subarea [subarea, biotoxin
// update, sanitary closures]. A row with no species continues the one above (another subarea). The pages
// change during the season (openings, closures), so this runs every night with the stocking.
const TIDAL = (n) => `https://www.pac.dfo-mpo.gc.ca/fm-gp/rec/tidal-maree/a-s${n}-eng.html`;
const TIDAL_AREAS = [...Array.from({ length: 29 }, (_, i) => i + 1).filter((n) => n !== 22), 121];
async function buildTidal() {
  log("Pacific tidal areas");
  const text = (h) => String(h).replace(/<li[^>]*>/gi, "; ").replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;|&#8217;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/\s+/g, " ").replace(/\s+([,.;)])/g, "$1").replace(/\(\s+/g, "(").replace(/:\s*;\s*/g, ": ").replace(/^[;\s]+|[;\s]+$/g, "").trim();
  const old = readOld("tidal.json"), areas = {};
  const coast = new Map();   // "Coastwide" restrictions are the same on every page: kept once
  await pool(TIDAL_AREAS, 3, async (n) => {
    let page;
    try { page = String(await get(TIDAL(n), { json: false, tries: 3 })); } catch (e) { log(`  area ${n}: ${e.message}`); if (old && old.areas[n]) areas[n] = old.areas[n]; return; }
    const title = text((page.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || "").replace(/^BC tidal area \d+\s*[-:]?\s*/i, "").replace(/:?\s*(Recreational|Sport) fishing limits, openings and closures$/i, "");
    const upd = (page.match(/Last updated:\s*(\d{4}-\d\d-\d\d)/) || [])[1] || "";
    const s = [], r = [], b = [];
    for (const d of page.matchAll(/<details[^>]*>([\s\S]*?)<\/details>/g)) {
      const sec = text((d[1].match(/<summary[^>]*>([\s\S]*?)<\/summary>/) || [])[1] || "");
      if (!sec || /map|protected/i.test(sec)) continue;
      // Each table belongs to the heading before it: Species regulations or Restrictions.
      let kind = "";
      for (const t of d[1].matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>|<table[^>]*>([\s\S]*?)<\/table>/g)) {
        if (t[1] != null) { const h = text(t[1]); kind = /contamination/i.test(h) ? "b" : /restrict/i.test(h) ? "r" : /species/i.test(h) ? "s" : ""; continue; }
        if (!kind) continue;
        const head = [...t[2].matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((c) => text(c[1]).toLowerCase());
        const col = (re) => head.findIndex((h) => re.test(h));
        const ci = { sp: col(/species/), ar: col(/area/), min: col(/min/), gear: col(/gear/), lim: col(/limit/), st: col(/status/), ty: col(/type/), de: col(/detail/) };
        let last = "";
        for (const tr of t[2].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
          const c = [...tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((x) => text(x[1]));
          if (!c.length) continue;
          const v = (k) => (ci[k] >= 0 ? c[ci[k]] || "" : "");
          if (kind === "b") { if (/^\d/.test(c[0])) b.push([c[0], c[1] || "", (c[2] || "").slice(0, 300)]); continue; }
          const sp = v("sp") || last; last = sp;
          if (kind === "s") s.push([sec, sp, v("ar"), v("min").replace(/(\d)\s*(cm|mm)/, "$1 $2"), v("gear"), v("lim").replace(/\s*\*\s*Consisting of no more than:\s*/i, ": ").replace(/\s*;\s*/g, ", ").replace(/:\s*,\s*/, ": "), v("st")]);
          else {
            const det = v("de").replace(/^You are not allowed to (harvest|fish) using the following gears and methods:\s*/i, "Not allowed: ").replace(/\(\s*year round\s*\)/gi, "(year round)").slice(0, 260);
            const row = [sec, sp, v("ar"), v("ty"), det];
            if (/^coastwide$/i.test(v("ar"))) coast.set(row.join("|"), [sec, sp, v("ty"), det]); else r.push(row);
          }
        }
      }
    }
    if (s.length < 5) { log(`  area ${n}: only ${s.length} species rows; keeping the last good copy`); if (old && old.areas[n]) areas[n] = old.areas[n]; return; }
    const uniq = (a) => [...new Map(a.map((x) => [x.join("|"), x])).values()];
    areas[n] = { t: title, u: upd, s: uniq(s), r: uniq(r), b };
  });
  const got = Object.keys(areas).length;
  if (got < 20) { log(`  only ${got} areas read; keeping the last good file`); return; }
  log(`  ${got} areas, ${Object.values(areas).reduce((a, x) => a + x.s.length, 0)} species rows, ${coast.size} coastwide rules`);
  save("tidal.json", { updated: iso(now), src: TIDAL("{n}"), areas, coast: [...coast.values()].length ? [...coast.values()] : (old && old.coast) || [] });
}

if (!ONLY || ONLY === "stocked") await buildStocked();
if (!ONLY || ONLY === "zones") await buildZones();
if (ONLY === "nofish") await buildNoFishing();
if (!ONLY || ONLY === "tides") await buildTides();
if (!ONLY || ONLY === "gauges") await buildGauges();
if (!ONLY || ONLY === "eat") await buildEat();
if (!ONLY || ONLY === "spots") await buildSpots();
if (!ONLY || ONLY === "boating") await buildBoating();
if (!ONLY || ONLY === "walkin") await buildWalkin();
if (!ONLY || ONLY === "tidal" || ONLY === "stocked") await buildTidal();
if (!ONLY || ONLY === "fishlist") await buildFishList();
if (!ONLY || ONLY === "qcrules") await buildQcRules();
if (!ONLY || ONLY === "onrules") await buildOnRules();
