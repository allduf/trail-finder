// Builds data/provinces.json: simplified outlines of Canada's provinces and territories, and of the US states (as one "us"), for Adventure moto's "which province's riding rules" (moto.js provOf; ADV bug hunt M3,
// 2026-12-15: boxes read Jasper as BC, Gatineau as Ontario and BC's rules on US ground).
// Source: Natural Earth 1:10m admin 1 (public domain), https://www.naturalearthdata.com
//   curl -L -o /tmp/a1.geojson https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_1_states_provinces.geojson
//   node scripts/build-provinces.mjs /tmp/a1.geojson
// Outlines are simplified to about 3 km (US ones to about 8 km; a Canadian outline wins where they overlap) and islands
// under about 60 km² are left out: moto.js takes the nearest outline within about 20 km, else no province.
import { readFileSync, writeFileSync } from "node:fs";
const TOL = 0.03, MIN_AREA = 0.008;
// Every US state but Hawaii: a spot anywhere in the US gets no Canadian rules.
const US = { has: (s) => s !== "HI" };
const g = JSON.parse(readFileSync(process.argv[2], "utf8"));
function dp(pts, tol) {   // Douglas-Peucker on [lon, lat]
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(); let md = 0, mi = -1;
    const [x1, y1] = pts[a], [x2, y2] = pts[b], dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      const [x, y] = pts[i];
      let t = L ? ((x - x1) * dx + (y - y1) * dy) / L : 0; t = Math.max(0, Math.min(1, t));
      const d = (x - x1 - t * dx) ** 2 + (y - y1 - t * dy) ** 2;
      if (d > md) { md = d; mi = i; }
    }
    if (md > tol * tol) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const area = (r) => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]); return Math.abs(s / 2); };
const out = {};
for (const f of g.features) {
  const p = f.properties, ca = p.adm0_a3 === "CAN", us = p.adm0_a3 === "USA" && US.has(p.postal);
  if (!ca && !us) continue;
  const key = ca ? p.postal.toLowerCase() : "us";
  const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const poly of polys) {
    const r = poly[0];   // outer ring only: lakes inside a province are still that province
    if (area(r) < MIN_AREA) continue;
    const s = dp(r, ca ? TOL : TOL * 2.5).map(([x, y]) => [+x.toFixed(3), +y.toFixed(3)]);
    if (s.length < 4) continue;
    (out[key] = out[key] || []).push(s.flat());
  }
}
writeFileSync(new URL("../data/provinces.json", import.meta.url), JSON.stringify({ src: "Natural Earth 1:10m admin 1, simplified", p: out }));
console.log(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length])));
