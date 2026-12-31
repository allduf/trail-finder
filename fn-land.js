// First Nation land on the map, in every sport (alex 2026-12-30: "Can we show the First Nation land too. I'm pretty
// sure not everyone can hunt there?", then "I want it it moto too" and "In all the other sports too actually").
// Reserves and Metis settlements as violet outlines, the same violet as Hunting's own row (hunting.js, which keeps
// drawing them itself from its area files: this file draws nothing in Hunting).
//
// The switch ("First Nation land" in Layers, Show on the map) and its Key line are in index.html, so Layers never
// waits for this file. This file is fetched late: on the first tap on that switch, or a few seconds after the map is
// up in a sport where the switch is on (Fishing and Adventure moto from the start). It reads only the provinces in
// view, one small file each (data/hunting/fn-<pv>.json, scripts/fn-land.mjs), and nothing with Data Saver on until
// the switch is tapped.
// The outlines are plain Leaflet shapes with fill3d, so the web 3D map (map3d.js) and the phones' own 3D map
// (native-map.js) draw them too, with no code of their own.
(() => {
  "use strict";
  if (window.tfFnLand && window.tfFnLand.draw) return;
  const map = window.tfLeaflet, L = window.L;
  if (!map || !L) return;
  const COLOR = "#7048e8";   // Hunting's C.reserve
  const MIN_ZOOM = 7;        // farther out a reserve is a speck, and a province's file would be read for nothing
  const BOX = (window.tfFnLand && window.tfFnLand.BOX) || {};   // each province's box (index.html, which offline maps read too)
  const hits = (b, s, w, n, e) => b[0] <= n && b[2] >= s && b[1] <= e && b[3] >= w;
  const decode = (g) => g.map((r) => { const out = []; let a = 0, o = 0; for (let i = 0; i < r.length; i += 2) { a += r[i]; o += r[i + 1]; out.push([a / 1e4, o / 1e4]); } return out; });
  const files = {}, got = {}, failed = {};
  function load(pv) {
    if (!files[pv]) {
      files[pv] = fetch(`data/hunting/fn-${pv}.json`, { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
        .then((j) => { got[pv] = { areas: (j.areas || []).map((a) => ({ n: a.n, b: a.b, g: decode(a.g) })) }; delete failed[pv]; })
        .catch(() => { delete files[pv]; failed[pv] = Date.now(); });
    }
    return files[pv];
  }
  if (!map.getPane("fnLand")) { const p = map.createPane("fnLand"); p.style.zIndex = 395; p.style.pointerEvents = "none"; }   // under the trails and pins
  const renderer = L.canvas({ pane: "fnLand", padding: 0.3 });
  const layer = L.layerGroup();
  const made = new Map();   // area -> its shape at this detail, so a pan adds and removes shapes and rebuilds none
  let detail = -1, seq = 0;
  const on = () => !!(window.tfFnLand && window.tfFnLand.on && window.tfFnLand.on());
  // A point is kept only when it is farther than d from the last kept one (fewer points zoomed out, and for the 3D maps).
  const thin = (ring, d) => { if (!d) return ring; const out = []; let lp = null; ring.forEach((p, i) => { if (!lp || Math.abs(p[0] - lp[0]) + Math.abs(p[1] - lp[1]) > d || i === ring.length - 1) { out.push(p); lp = p; } }); return out; };
  function clear() { layer.clearLayers(); made.clear(); if (map.hasLayer(layer)) map.removeLayer(layer); }
  const inView = () => { const b = map.getBounds().pad(0.25), s = b.getSouth(), w = b.getWest(), n = b.getNorth(), e = b.getEast(); return Object.keys(BOX).filter((k) => hits(BOX[k], s, w, n, e)); };
  // True while this layer really shows the land in view: switched on, zoomed in, and every province in view read.
  // Adventure moto asks (drawRules): only then does it leave reserves to this layer, so with the switch off, with Data
  // Saver, with no signal or before the files exist it still draws them itself.
  const ready = () => on() && map.getZoom() >= MIN_ZOOM && inView().every((k) => got[k]);
  let told = null;
  const tell = () => { const r = ready(); if (r !== told) { told = r; window.dispatchEvent(new Event("tf:fnland")); } };
  async function draw() {
    const mine = ++seq;
    if (!on() || map.getZoom() < MIN_ZOOM) { clear(); note(); tell(); return; }
    const b = map.getBounds().pad(0.25), s = b.getSouth(), w = b.getWest(), n = b.getNorth(), e = b.getEast();
    const pvs = Object.keys(BOX).filter((k) => hits(BOX[k], s, w, n, e));
    const need = pvs.filter((k) => !got[k] && !(failed[k] && Date.now() - failed[k] < 30000));
    if (need.length) { await Promise.all(need.map(load)); if (mine !== seq || !on()) { tell(); return; } }
    const z = map.getZoom(), d = z >= 13 ? 0 : z >= 11 ? 0.0004 : z >= 9 ? 0.0015 : 0.004;
    if (d !== detail) { layer.clearLayers(); made.clear(); detail = d; }
    const keep = new Set();
    for (const pv of pvs) {
      for (const a of (got[pv] || { areas: [] }).areas) {
        if (!hits(a.b, s, w, n, e)) continue;
        keep.add(a);
        if (made.has(a)) continue;
        // a.g holds every parcel's ring: a small one thinned away must not take the others with it.
        const rings = a.g.map((r) => thin(r, d)).filter((r) => r.length >= 3);
        if (!rings.length) continue;
        const shape = L.polygon(rings, { renderer, pane: "fnLand", interactive: false, color: COLOR, weight: 2, opacity: 0.85, fillColor: COLOR, fillOpacity: 0.12, fill3d: true });
        made.set(a, shape); layer.addLayer(shape);
      }
    }
    for (const [a, shape] of made) if (!keep.has(a)) { layer.removeLayer(shape); made.delete(a); }
    if (!map.hasLayer(layer)) layer.addTo(map);
    note(); tell();
  }
  // The row's small line in Layers: why nothing shows (zoomed out, no signal), else nothing.
  function note() {
    const el = document.getElementById("fnLandStat");
    if (!el) return;
    const out = !on() ? "" : map.getZoom() < MIN_ZOOM ? "Zoom in to see it" : Object.keys(failed).length && !navigator.onLine ? "Needs a connection the first time" : "";
    if (el.textContent !== out) el.textContent = out;
  }
  let t = 0;
  map.on("moveend", () => { if (!on() && !made.size) return; clearTimeout(t); t = setTimeout(draw, 120); });
  window.addEventListener("online", () => { if (on()) draw(); });
  window.tfFnLand = Object.assign(window.tfFnLand || {}, { draw, ready, shown: () => made.size });
  draw();
})();
