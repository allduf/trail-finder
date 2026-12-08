// Elevation lines on the phones' Topo map (alex 2026-12-04). The website's Topo (map-style.js) draws them with a
// library that only runs in the page, so the page works them out here for the native map's view, from the same heights
// (Mapterhorn) and at the same steps as the website, and sends them as lines: NativeContours.swift / .java draw them.
// Only to app builds that list "contours" (TrailMap.features); older ones get nothing. Not a feature of its own: it is
// part of the Topo style, so it isn't registered with tfNative.addLayer (an Android build without it would then open
// the web 3D map); it is posted while native Topo shows.
(() => {
  "use strict";
  const N = window.tfNative;
  if (!N || !N.post || !N.has || !N.isOpen) return;   // the website, or an older cached native-map.js
  const DEM = "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp";
  // Steps (metres) by the native map's zoom, as map-style.js: [every line, darker and labelled].
  const TH = { 11: [100, 500], 12: [50, 250], 13: [20, 100], 14: [10, 50], 15: [10, 50] };
  const EMPTY = '{"type":"FeatureCollection","features":[]}';
  const cache = new Map();   // "z/x/y/step/minor/major" -> features
  let lastKey = "", busy = false, gen = 0, sentEmpty = true;

  const lon = (x, z) => (x / 2 ** z) * 360 - 180;
  const lat = (y, z) => { const n = Math.PI * (1 - (2 * y) / 2 ** z); return (180 / Math.PI) * Math.atan(Math.sinh(n)); };
  const r5 = (v) => Math.round(v * 1e5) / 1e5;

  async function heights(z, x, y) {
    const res = await fetch(DEM.replace("{z}", z).replace("{x}", x).replace("{y}", y));
    if (!res.ok) throw new Error("dem " + res.status);
    const bmp = await createImageBitmap(await res.blob());
    const w = bmp.width, h = bmp.height;
    const c = typeof OffscreenCanvas === "function" ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h });
    const g = c.getContext("2d");
    g.drawImage(bmp, 0, 0);
    if (bmp.close) bmp.close();
    const px = g.getImageData(0, 0, w, h).data, out = new Float32Array(w * h);
    for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = px[j] * 256 + px[j + 1] + px[j + 2] / 256 - 32768;
    return { w, h, e: out };
  }

  // Fewer points, same line (Douglas-Peucker, tolerance in sample steps): a view's lines stay a small message.
  function simplify(pts, tol) {
    if (pts.length < 3) return pts;
    const keep = new Uint8Array(pts.length), st = [[0, pts.length - 1]], t2 = tol * tol;
    keep[0] = keep[pts.length - 1] = 1;
    while (st.length) {
      const [a, b] = st.pop(), [ax, ay] = pts[a], dx = pts[b][0] - ax, dy = pts[b][1] - ay, l2 = dx * dx + dy * dy || 1e-12;
      let far = -1, fd = t2;
      for (let i = a + 1; i < b; i++) {
        const px = pts[i][0] - ax, py = pts[i][1] - ay, cr = px * dy - py * dx, d = (cr * cr) / l2;
        if (d > fd) { fd = d; far = i; }
      }
      if (far > 0) { keep[far] = 1; st.push([a, far], [far, b]); }
    }
    return pts.filter((_, i) => keep[i]);
  }
  // Rounder bends (one pass of Chaikin's corner cutting), ends kept.
  function smooth(p) {
    if (p.length < 3) return p;
    const o = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, ay] = p[i], [bx, by] = p[i + 1];
      if (i > 0) o.push([0.75 * ax + 0.25 * bx, 0.75 * ay + 0.25 * by]);
      if (i < p.length - 2) o.push([0.25 * ax + 0.75 * bx, 0.25 * ay + 0.75 * by]);
    }
    o.push(p[p.length - 1]);
    return o;
  }
  // Only the part of each line inside the view (and a margin): pieces outside are left out.
  function clip(feats, b) {
    const w = b.getWest(), e = b.getEast(), so = b.getSouth(), n = b.getNorth(), out = [];
    const inside = (c) => c[0] >= w && c[0] <= e && c[1] >= so && c[1] <= n;
    for (const f of feats) {
      let run = [];
      const flush = () => { if (run.length > 1) out.push({ type: "Feature", properties: f.properties, geometry: { type: "LineString", coordinates: run } }); run = []; };
      const c = f.geometry.coordinates;
      for (let i = 0; i < c.length; i++) {
        if (inside(c[i]) || (i > 0 && inside(c[i - 1])) || (i < c.length - 1 && inside(c[i + 1]))) run.push(c[i]); else flush();
      }
      flush();
    }
    return out;
  }
  // Marching squares over one tile's heights, sampled every `n` points across; lines joined end to end.
  function lines(t, z, tx, ty, n, minor, major) {
    const sx = (t.w - 1) / (n - 1), sy = (t.h - 1) / (n - 1);
    const H = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) H[j * n + i] = t.e[Math.round(j * sy) * t.w + Math.round(i * sx)];
    const byLevel = new Map();
    const seg = (L, a, b) => { let s = byLevel.get(L); if (!s) byLevel.set(L, (s = [])); s.push(a, b); };
    for (let j = 0; j < n - 1; j++) {
      for (let i = 0; i < n - 1; i++) {
        const a = H[j * n + i], b = H[j * n + i + 1], c = H[(j + 1) * n + i + 1], d = H[(j + 1) * n + i];
        const lo = Math.min(a, b, c, d), hi = Math.max(a, b, c, d);
        if (!(hi - lo > 0)) continue;
        for (let L = Math.ceil(lo / minor) * minor; L <= hi; L += minor) {
          if (L === lo) continue;
          const k = (a >= L ? 8 : 0) | (b >= L ? 4 : 0) | (c >= L ? 2 : 0) | (d >= L ? 1 : 0);
          if (k === 0 || k === 15) continue;
          const f = (p, q) => (L - p) / (q - p);
          const T = [i + f(a, b), j], R = [i + 1, j + f(b, c)], B = [i + f(d, c), j + 1], Lf = [i, j + f(a, d)];
          const mid = (a + b + c + d) / 4 >= L;
          switch (k) {
            case 1: case 14: seg(L, Lf, B); break;
            case 2: case 13: seg(L, B, R); break;
            case 3: case 12: seg(L, Lf, R); break;
            case 4: case 11: seg(L, T, R); break;
            case 6: case 9: seg(L, T, B); break;
            case 7: case 8: seg(L, Lf, T); break;
            case 5: if (mid) { seg(L, Lf, T); seg(L, B, R); } else { seg(L, Lf, B); seg(L, T, R); } break;
            case 10: if (mid) { seg(L, T, R); seg(L, Lf, B); } else { seg(L, Lf, T); seg(L, B, R); } break;
          }
        }
      }
    }
    const feats = [];
    const key = (p) => Math.round(p[0] * 1000) + "," + Math.round(p[1] * 1000);
    const geo = (p) => [r5(lon(tx + (p[0] * sx) / t.w, z)), r5(lat(ty + (p[1] * sy) / t.h, z))];
    for (const [L, s] of byLevel) {
      // Join the pieces: each end point to the pieces that touch it.
      const at = new Map(), used = new Uint8Array(s.length / 2);
      for (let k = 0; k < s.length; k += 2) for (const p of [s[k], s[k + 1]]) { const q = key(p); const l = at.get(q); if (l) l.push(k / 2); else at.set(q, [k / 2]); }
      const next = (p) => { for (const m of at.get(key(p)) || []) if (!used[m]) return m; return -1; };
      for (let k = 0; k < used.length; k++) {
        if (used[k]) continue;
        used[k] = 1;
        const line = [s[2 * k], s[2 * k + 1]];
        for (let end = 0; end < 2; end++) {
          for (;;) {
            const tip = end ? line[line.length - 1] : line[0], m = next(tip);
            if (m < 0) break;
            used[m] = 1;
            const a = s[2 * m], b = s[2 * m + 1], far = key(a) === key(tip) ? b : a;
            if (end) line.push(far); else line.unshift(far);
          }
        }
        if (line.length < 3) continue;
        feats.push({ type: "Feature", properties: { ele: L, level: L % major === 0 ? 1 : 0 }, geometry: { type: "LineString", coordinates: smooth(simplify(line, 0.3)).map(geo) } });
      }
    }
    return feats;
  }

  // The native map's view: the page's own flat map follows it (native-map.js), the same size as the screen.
  function view() {
    const m = window.tfLeaflet;
    if (!m) return null;
    const gz = Math.floor(m.getZoom() - 1);
    if (gz < 11) return { gz, tiles: [] };
    const z = Math.min(13, gz), [minor, major] = TH[Math.min(15, gz)], b = m.getBounds().pad(0.25);
    const tx = (lo) => Math.floor(((lo + 180) / 360) * 2 ** z);
    const ty = (la) => { const r = (la * Math.PI) / 180; return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z); };
    const tiles = [];
    for (let x = tx(b.getWest()); x <= tx(b.getEast()); x++) for (let y = ty(b.getNorth()); y <= ty(b.getSouth()); y++) tiles.push([x, y]);
    return { gz, z, minor, major, b, n: gz >= 12 ? 257 : 129, tiles: tiles.slice(0, 12) };
  }

  // Topo, and ADV topo (drawn in Map's place by native-map.js, alex 2026-12-07): both have elevation lines.
  const lined = () => N.base() === "topo" || (N.base() === "osm" && (document.getElementById("basemap") || {}).value === "advtopo");
  async function update() {
    const wanted = N.isOpen() && lined() && N.has("contours");
    if (!N.isOpen()) { lastKey = ""; sentEmpty = true; return; }
    if (!wanted) { if (!sentEmpty) { sentEmpty = true; lastKey = ""; N.post("contours", EMPTY); } return; }
    const v = view();
    if (!v || busy) return;
    const k = v.tiles.length ? `${v.z}/${v.minor}/${v.n}/${v.tiles.join(";")}` : "none";
    if (k === lastKey) return;
    if (!v.tiles.length) { lastKey = k; if (!sentEmpty) { sentEmpty = true; N.post("contours", EMPTY); } return; }
    busy = true;
    const g = ++gen;
    try {
      const feats = [];
      for (const [x, y] of v.tiles) {
        const ck = `${v.z}/${x}/${y}/${v.n}/${v.minor}/${v.major}`;
        let f = cache.get(ck);
        if (!f) {
          // Heights at zoom 13 are missing in places: there, the zoom 12 tile around it (its lines are clipped below).
          f = await heights(v.z, x, y).then((t) => lines(t, v.z, x, y, v.n, v.minor, v.major),
            (e) => { if (v.z < 13) throw e; return heights(12, x >> 1, y >> 1).then((t) => lines(t, 12, x >> 1, y >> 1, v.n, v.minor, v.major)); });
          cache.set(ck, f);
          if (cache.size > 40) cache.delete(cache.keys().next().value);
          await new Promise((r) => setTimeout(r, 0));   // the page stays free between tiles
        }
        for (const ft of f) feats.push(ft);
      }
      if (g !== gen || !N.isOpen() || !lined()) return;
      lastKey = k; sentEmpty = false;
      N.post("contours", JSON.stringify({ type: "FeatureCollection", features: clip(feats, v.b) }));
    } catch {
      // No heights (no signal): tried again at the next look.
    } finally { busy = false; }
  }
  setInterval(() => { if (N.isOpen() || !sentEmpty) update(); }, 1200);
  window.addEventListener("tf:ground", () => setTimeout(update, 300));
})();
