// Builds data/rivers.json: simplified lines of Canada's named rivers, for Adventure moto's "a ride by the Fraser River"
// (moto-find.js riverOf). alex 2027-01-01: "I want to goo ride some ridge by the Frazer river from where I am now" was
// looked for around a place far from both the river and alex.
// Source: Natural Earth 1:10m rivers and its North America supplement (public domain), https://www.naturalearthdata.com
//   B=https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson
//   curl -L -o /tmp/r1.geojson $B/ne_10m_rivers_lake_centerlines.geojson; curl -L -o /tmp/r2.geojson $B/ne_10m_rivers_north_america.geojson
//   node scripts/build-rivers.mjs /tmp/r1.geojson /tmp/r2.geojson
// { src, r: [[name, [lat, lon, lat, lon...] in thousandths of a degree, each after the first as a step], ...] }. Lines are
// simplified to about 1 km: good enough to say which roads are near a river, not to draw it.
import { readFileSync, writeFileSync } from "node:fs";
const TOL = 0.008;
const provs = JSON.parse(readFileSync(new URL("../data/provinces.json", import.meta.url), "utf8")).p;
const rings = Object.entries(provs).filter(([k]) => k !== "us").flatMap(([, l]) => l);
const inside = (x, y, r) => { let c = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i + 1] > y) !== (r[j + 1] > y) && x < ((r[j] - r[i]) * (y - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; return c; };
const canada = ([x, y]) => x > -142 && x < -52 && y > 41.5 && y < 70 && rings.some((r) => inside(x, y, r));
function dp(pts, tol) {   // Douglas-Peucker on [lon, lat]
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(), [x1, y1] = pts[a], dx = pts[b][0] - x1, dy = pts[b][1] - y1, l2 = dx * dx + dy * dy; let md = 0, mi = -1;
    for (let i = a + 1; i < b; i++) {
      const [x, y] = pts[i], t = l2 ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / l2)) : 0, d = (x - x1 - t * dx) ** 2 + (y - y1 - t * dy) ** 2;
      if (d > md) { md = d; mi = i; }
    }
    if (md > tol * tol) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const out = [];
for (const file of process.argv.slice(2)) {
  for (const f of JSON.parse(readFileSync(file, "utf8")).features) {
    const name = String(f.properties.name || "").trim(), g = f.geometry;
    if (!name || !g) continue;
    for (const l of g.type === "LineString" ? [g.coordinates] : g.coordinates) {
      if (!l.some((p, i) => i % 5 === 0 && canada(p)) && !canada(l[l.length - 1])) continue;
      const s = dp(l, TOL), d = []; let a = 0, b = 0;
      for (const [x, y] of s) { const la = Math.round(y * 1000), lo = Math.round(x * 1000); d.push(la - a, lo - b); a = la; b = lo; }
      out.push([name, d]);
    }
  }
}
out.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
writeFileSync(new URL("../data/rivers.json", import.meta.url), JSON.stringify({ src: "Natural Earth 1:10m rivers, simplified", r: out }));
console.log(out.length, "lines,", new Set(out.map((x) => x[0])).size, "names");
