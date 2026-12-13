// Snowmobile closures and community watersheds for Skiing's Snowmobile view (sled-zones.js). A tester asked
// (alex 2026-12-13) for "watershed boundaries (Sproatt specifically)" next to the sled trails, grooming and clubs.
//
// Writes data/sled-zones.json from BC's open map data (openmaps.gov.bc.ca, the BC Data Catalogue's public WFS, no key):
//  - closed: the Sea to Sky Land and Resource Management Plan's non-motorized winter zones, RA1 (non-motorized only) and
//    RA1-A (non-motorized, with aircraft drop-off and pick-up), from "Resource Management Plan non-legal planning
//    features" (WHSE_LAND_USE_PLANNING.RMP_PLAN_NON_LEGAL_POLY_SVW). The Ministry of Water, Land and Resource
//    Stewardship's Notice of Rescission of December 19, 2023 (Land Act) closes them to motorized recreation every year
//    from December 1 to May 31 (sled-zones.js holds the order's words and link). Mount Brew's RA1 zone is in the same
//    layer. Whistler's 21 Mile Creek / north side of Sproatt lie in the Callaghan RA1 zone.
//  - ws: every designated community watershed in BC (WHSE_WATER_MANAGEMENT.WLS_COMMUNITY_WS_PUB_SVW): drinking water
//    sources. A designation on its own is not a closure: the app says so and shows a closure only where an order makes one.
// Shapes are simplified (zones about 25 m and 5 decimals, watersheds about 70 m and 4 decimals), in [lat, lon].
//
// Run: node scripts/build-sled-zones.mjs   (Node 18 or newer, no packages). Each part that fails keeps its last good copy.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";

const DATA = new URL("../data/", import.meta.url);
const OUT = new URL("sled-zones.json", DATA);
const UA = "Mozilla/5.0 (compatible; trail-finder sled zones data; https://github.com/allduf/trail-finder)";
const WFS = "https://openmaps.gov.bc.ca/geo/pub/wfs?service=WFS&version=2.0.0&request=GetFeature&outputFormat=json&srsName=EPSG:4326";
const log = (...a) => console.log(...a);
if (!existsSync(DATA)) mkdirSync(DATA);
const old = (() => { try { return JSON.parse(readFileSync(OUT, "utf8")); } catch { return {}; } })();

async function wfs(typeName, filter, props, geom) {
  const url = `${WFS}&typeName=${typeName}&CQL_FILTER=${encodeURIComponent(filter)}&propertyName=${props.join(",")},${geom}`;
  let last;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(120000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const d = await r.json();
      if (!Array.isArray(d.features)) throw new Error("no features in the answer");
      return d.features;
    } catch (e) { last = e; if (i < 2) await new Promise((ok) => setTimeout(ok, 5000 * (i + 1))); }
  }
  throw new Error(`${typeName}: ${last.message}`);
}

// Douglas-Peucker on a ring in local metres; keeps at least 4 points so a small area stays an area.
function simplify(ring, tol) {
  if (ring.length < 6) return ring;
  const lat0 = ring[0][1], kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 110540;
  const P = ring.map(([lo, la]) => [lo * kx, la * ky]);
  const keep = new Uint8Array(P.length); keep[0] = keep[P.length - 1] = 1;
  const stack = [[0, P.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let best = -1, bi = -1;
    const [ax, ay] = P[a], [bx, by] = P[b], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = P[i];
      let t = L2 ? ((px - ax) * dx + (py - ay) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(px - ax - t * dx, py - ay - t * dy);
      if (d > best) { best = d; bi = i; }
    }
    if (best > tol) { keep[bi] = 1; stack.push([a, bi], [bi, b]); }
  }
  const out = ring.filter((_, i) => keep[i]);
  return out.length >= 4 ? out : ring;
}
const r5 = (x) => Math.round(x * 1e5) / 1e5, r4 = (x) => Math.round(x * 1e4) / 1e4;
// GeoJSON Polygon / MultiPolygon -> [[ring, hole...], ...] with rings as [[lat, lon], ...]
function shapeOf(g, tol, rd = r5) {
  const polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
  return polys.map((rs) => rs.map((r) => simplify(r, tol).map(([lo, la]) => [rd(la), rd(lo)])).filter((r) => r.length >= 4)).filter((p) => p.length);
}
const boxOf = (shape) => {
  let s = 90, w = 180, n = -90, e = -180;
  for (const p of shape) for (const [la, lo] of p[0]) { s = Math.min(s, la); n = Math.max(n, la); w = Math.min(w, lo); e = Math.max(e, lo); }
  return [r5(s), r5(w), r5(n), r5(e)];
};
const tidy = (s) => String(s || "").replace(/\brecraetion\b/i, "recreation").replace(/\s+/g, " ").trim();

const out = { v: 1, builtAt: new Date().toISOString().replace(/\.\d+Z$/, "Z") };
let failed = 0;

try {
  const fs = await wfs("WHSE_LAND_USE_PLANNING.RMP_PLAN_NON_LEGAL_POLY_SVW",
    "STRGC_LAND_RSRCE_PLAN_NAME LIKE 'Sea to Sky%' AND NON_LEGAL_FEAT_ATRB_1_VALUE IN ('RA1','RA1-A')",
    ["NON_LEGAL_FEAT_ID", "NON_LEGAL_FEAT_ATRB_1_VALUE", "NON_LEGAL_FEAT_ATRB_3_VALUE", "GIS_CHANGE_DATE"], "GEOMETRY");
  out.closed = fs.filter((f) => f.geometry).map((f) => {
    const p = f.properties, shape = shapeOf(f.geometry, 25);
    return { id: "s2s-" + p.NON_LEGAL_FEAT_ID, n: tidy(p.NON_LEGAL_FEAT_ATRB_3_VALUE) || "Non-motorized zone", z: p.NON_LEGAL_FEAT_ATRB_1_VALUE, ch: String(p.GIS_CHANGE_DATE || "").slice(0, 10), b: boxOf(shape), s: shape };
  }).filter((x) => x.s.length).sort((a, b) => a.n.localeCompare(b.n));
  if (out.closed.length < 20) throw new Error(`only ${out.closed.length} zones (29 expected)`);
  out.closedAt = out.builtAt;
  log(`Sea to Sky non-motorized winter zones: ${out.closed.length} (${out.closed.filter((x) => x.z === "RA1").length} RA1)`);
} catch (e) {
  failed++; log(`Sea to Sky zones failed (${e.message}), keeping last good data`);
  out.closed = old.closed || []; out.closedAt = old.closedAt || "";
}

try {
  const fs = await wfs("WHSE_WATER_MANAGEMENT.WLS_COMMUNITY_WS_PUB_SVW", "CW_STATUS = 'DESIGNATED'",
    ["WLS_CW_SYSID", "CW_NAME", "CW_SOURCE_NAME", "ORGANIZATION", "CW_DATE_CREATED", "CW_LEGISLATION"], "SHAPE");
  out.ws = fs.filter((f) => f.geometry).map((f) => {
    const p = f.properties, shape = shapeOf(f.geometry, 70, r4);   // big, plain outlines: about 70 m and 4 decimals keep the file small
    return { id: "cw-" + p.WLS_CW_SYSID, n: tidy(p.CW_NAME), src: tidy(p.CW_SOURCE_NAME), org: tidy(p.ORGANIZATION), d: String(p.CW_DATE_CREATED || "").slice(0, 10), law: tidy(p.CW_LEGISLATION), b: boxOf(shape), s: shape };
  }).filter((x) => x.s.length).sort((a, b) => a.n.localeCompare(b.n));
  if (out.ws.length < 300) throw new Error(`only ${out.ws.length} watersheds (about 466 expected)`);
  out.wsAt = out.builtAt;
  log(`Community watersheds: ${out.ws.length}`);
} catch (e) {
  failed++; log(`Community watersheds failed (${e.message}), keeping last good data`);
  out.ws = old.ws || []; out.wsAt = old.wsAt || "";
}

writeFileSync(OUT, JSON.stringify(out));
log(`Wrote data/sled-zones.json (${(JSON.stringify(out).length / 1024).toFixed(0)} KB)${failed ? `, ${failed} part(s) kept from before` : ""}`);
if (failed === 2 && !old.closed) process.exit(1);
