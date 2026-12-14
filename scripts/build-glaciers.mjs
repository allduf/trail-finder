// Glacier outlines for Skiing's Glaciers layer (glaciers.js). alex 2026-12-14: "is there a source that is publishing
// the latest crevasse hazard? for skiing and snowmobile it could be a nice thing to have". No agency in Canada or Japan
// publishes a crevasse hazard rating, so the app shows where the glaciers are, as a terrain fact ("crevasses possible"),
// with the outline's source and the year of the images it was drawn from.
//
// Writes data/glaciers/index.json and one file per 1° square (data/glaciers/<lat>_<lon>.json, the square's south-west
// corner) from the GLIMS glacier database's public map service (www.glims.org/geoserver, no key):
//  - Canada: the Randolph Glacier Inventory 6.0 (RGI Consortium 2017, CC BY 4.0), regions 1 (Alaska and the Yukon's and
//    northern BC's border ranges), 2 (Western Canada and US), 3 and 4 (Arctic Canada). US glaciers are left out (US data
//    comes after the Canadian launch: the north-america plan). Western Canada's outlines are from 2004 to 2006 Landsat images.
//  - Japan: the GLIMS outlines of Japan's glaciers (Tateyama and Tsurugi, Niigata University), from 2016 and 2019 images.
// Each glacier: id, n (name, when it has one), a (area, km²), z ([lowest, highest] m, RGI), y ("2004-2006" or "2019"),
// s (shape: [[ring, hole...], ...], rings of [lat, lon]), b ([south, west, north, east]). A glacier goes in every square
// its box touches (glaciers.js keeps one copy by id). Shapes simplified 20 to 80 m by size, 4 decimals, packed
// as steps in whole numbers (pack below).
//
// Run: node scripts/build-glaciers.mjs   (Node 18 or newer, no packages). The outlines don't change, so it is run by hand
// (the "Glacier data" workflow) and saves to the site-data branch. A failed region keeps nothing: the run stops.

import { writeFileSync, mkdirSync, rmSync, existsSync } from "node:fs";

const OUT = new URL("../data/glaciers/", import.meta.url);
const UA = "Mozilla/5.0 (compatible; trail-finder glacier data; https://github.com/allduf/trail-finder)";
const WFS = "https://www.glims.org/geoserver/GLIMS/ows?service=WFS&version=1.1.0&request=GetFeature&outputFormat=application/json&srsName=EPSG:4326";   // lon, lat (GeoJSON order)
const log = (...a) => console.log(...a);

async function get(url) {
  let last;
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(300000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const d = await r.json();
      if (!Array.isArray(d.features)) throw new Error("no features in the answer");
      return d.features;
    } catch (e) { last = e; if (i < 3) await new Promise((ok) => setTimeout(ok, 5000 * (i + 1))); }
  }
  throw new Error(`${url}: ${last.message}`);
}

// Douglas-Peucker on a ring in local metres; keeps at least 4 points so a small glacier stays an area.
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
const r4 = (x) => Math.round(x * 1e4) / 1e4;
// Ring area in m² (to drop holes smaller than a house).
const areaM2 = (r) => {
  const lat0 = r[0][0], kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 110540;
  let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j][1] * kx) * (r[i][0] * ky) - (r[i][1] * kx) * (r[j][0] * ky);
  return Math.abs(s / 2);
};
function shapeOf(g, tol) {
  const polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
  return polys.map((rs) => rs.map((r, i) => {
    const q = simplify(r, tol).map(([lo, la]) => [r4(la), r4(lo)]);
    return q.length >= 4 && (i === 0 || areaM2(q) > 2000) ? q : null;
  })).filter((p) => p[0]).map((p) => p.filter(Boolean));
}

// Alaska's panhandle as an area ([lat, lon], about, a few km): the border with BC and the Yukon from Portland Canal
// north past Haines, round the Tatshenshini-Alsek corner (BC's own, reaching Mount Fairweather) and on to Mount St.
// Elias, then out to sea. A glacier whose middle is in it is in Alaska; north of Mount St. Elias the border is 141° W.
const PANHANDLE = [[54.66, -130.62], [55.30, -129.98], [55.92, -130.00], [56.10, -130.10], [56.70, -131.85], [57.10, -132.20], [57.70, -133.10],
  [58.20, -133.40], [58.90, -134.30], [59.35, -135.10], [59.62, -135.15], [59.80, -135.50], [59.75, -136.50], [59.45, -136.90], [59.25, -137.35],
  [58.906, -137.527], [59.25, -138.60], [59.65, -139.05], [60.00, -139.07], [60.31, -140.52], [60.33, -141.00], [60.33, -142.00], [54.00, -142.00], [54.00, -131.20]];
const inRing = (la, lo, r) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [ya, xa] = r[i], [yb, xb] = r[j];
    if ((ya > la) !== (yb > la) && lo < ((xb - xa) * (la - ya)) / (yb - ya) + xa) c = !c;
  }
  return c;
};
// The 49th parallel from the coast to the Rockies (regions 2): a glacier whose middle is south of it is in the US.
const inCanada = (la, lo) => !(lo < -141 || la < 49 || (la < 60.33 && inRing(la, lo, PANHANDLE)));

const REGIONS = [
  ["RGI_Alaska", "1"], ["RGI_WesternCanadaUS", "2"], ["RGI_ArcticCanadaNorth", "3"], ["RGI_ArcticCanadaSouth", "4"],
];
const yr = (d) => (/^\d{4}/.test(String(d || "")) ? String(d).slice(0, 4) : "");
const glaciers = [];
const years = {};
for (const [t, reg] of REGIONS) {
  const fs = await get(`${WFS}&typeName=GLIMS:${t}`);
  let kept = 0;
  for (const f of fs) {
    const p = f.properties || {};
    if (!f.geometry || !inCanada(+p.CENLAT, +p.CENLON)) continue;
    // Big ice caps a little rougher (the Arctic's), small glaciers at about 15 m.
    const a = +p.AREA || 0, s = shapeOf(f.geometry, a > 200 ? 60 : a > 20 ? 25 : 15);
    if (!s.length) continue;
    const y0 = yr(p.BGNDATE), y1 = yr(p.ENDDATE), y = y0 && y1 && y0 !== y1 ? `${y0}-${y1}` : y0 || y1;
    if (y) years[y] = (years[y] || 0) + 1;
    // RGI names some border glaciers by their US state ("WA", "MT"): not a name.
    const nm = (p.NAME || "").trim();
    glaciers.push({ id: String(p.RGIID || "").replace(/^RGI60-/, ""), n: /^[A-Z]{2}$/.test(nm) ? "" : nm, a: Math.round(a * 100) / 100,
      z: +p.ZMIN > 0 && +p.ZMAX > 0 ? [Math.round(+p.ZMIN), Math.round(+p.ZMAX)] : undefined, y, src: "rgi", s });
    kept++;
  }
  log(`${t}: ${fs.length} glaciers, ${kept} in Canada`);
  if (!kept && reg !== "1") throw new Error(`${t}: no glaciers kept`);
}
// Japan: GLIMS glacier boundaries (line_type glac_bound; its debris-covered parts are inside them).
{
  const fs = await get(`${WFS}&typeName=GLIMS:GLIMS_Glacier_Outlines&bbox=122,24,146.5,46.5,EPSG:4326`);
  const seen = new Set();
  for (const f of fs) {
    const p = f.properties || {};
    if (p.line_type !== "glac_bound" || !f.geometry || seen.has(p.glac_id)) continue;
    seen.add(p.glac_id);
    const s = shapeOf(f.geometry, 5);
    if (!s.length) continue;
    const y = yr(p.src_date);
    glaciers.push({ id: p.glac_id, n: (p.glac_name || "").trim(), a: Math.round((+p.db_area || 0) * 1000) / 1000, y, src: "glims", s });
  }
  log(`Japan: ${seen.size} glaciers`);
  if (seen.size < 3) throw new Error("Japan: fewer than 3 glaciers (Tateyama's should be there)");
}
// Known glaciers that must be there (a build that lost them is wrong).
const must = [["Wapta Icefield area (Peyto Glacier)", 51.67, -116.55], ["Tatshenshini-Alsek, BC (Melbern Glacier)", 59.0, -137.9], ["Whistler (Overlord Glacier)", 50.0, -122.83], ["Columbia Icefield (Athabasca Glacier)", 52.19, -117.25], ["Tateyama (Gozenzawa Glacier)", 36.575, 137.626]];
const near = (g, la, lo) => { const [s, w, n, e] = g.b; return la > s - 0.05 && la < n + 0.05 && lo > w - 0.05 && lo < e + 0.05; };
for (const g of glaciers) {
  let s = 90, w = 180, n = -90, e = -180;
  for (const p of g.s) for (const [la, lo] of p[0]) { s = Math.min(s, la); n = Math.max(n, la); w = Math.min(w, lo); e = Math.max(e, lo); }
  g.b = [s, w, n, e];
}
for (const [name, la, lo] of must) if (!glaciers.some((g) => near(g, la, lo))) throw new Error(`missing: ${name}`);

// A ring as whole numbers: the first point in 1/10000 degrees, then each point's step from the one before
// ([lat0, lon0, dlat1, dlon1, ...]): about half the size of plain numbers. glaciers.js unpacks it.
const pack = (r) => {
  const o = [];
  let pa = 0, po = 0;
  for (const [la, lo] of r) { const a = Math.round(la * 1e4), b = Math.round(lo * 1e4); o.push(a - pa, b - po); pa = a; po = b; }
  return o;
};
// Squares.
const sq = new Map();
for (const g of glaciers) {
  const [s, w, n, e] = g.b;
  for (let la = Math.floor(s); la <= Math.floor(n); la++) for (let lo = Math.floor(w); lo <= Math.floor(e); lo++) {
    const k = `${la}_${lo}`;
    if (!sq.has(k)) sq.set(k, []);
    sq.get(k).push(g);
  }
}
if (existsSync(OUT)) rmSync(OUT, { recursive: true });
mkdirSync(OUT, { recursive: true });
let bytes = 0;
for (const [k, gs] of sq) {
  const body = JSON.stringify({ v: 1, g: gs.map(({ src, s, ...g }) => ({ ...g, s: s.map((p) => p.map(pack)), ...(src === "glims" ? { src } : {}) })) });
  bytes += body.length;
  writeFileSync(new URL(`${k}.json`, OUT), body);
}
const builtAt = new Date().toISOString();
writeFileSync(new URL("index.json", OUT), JSON.stringify({ v: 1, builtAt, squares: [...sq.keys()].sort(), count: glaciers.length,
  sources: { rgi: { name: "Randolph Glacier Inventory 6.0", years }, glims: { name: "GLIMS Glacier Database" } } }));
log(`${glaciers.length} glaciers in ${sq.size} squares, ${(bytes / 1e6).toFixed(1)} MB; image years: ${JSON.stringify(years)}`);
