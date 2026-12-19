// Lifts drawn hanging in the air in the phones' own 3D map (NativeAirLifts.swift / .java), as the web 3D map draws them
// (map3d.js, lifts.js air3d; alex 2026-12-13: Peak 2 Peak, 2026-12-19: every Whistler Blackcomb chair and gondola). The
// page sends small blocks, each standing on the ground under it: "b" and "h", the bottom and top in metres above that
// ground, "c" its colour. The cable is short pieces at its height, the towers stand from the ground to it with a
// cross-arm, and the chairs or cabins hang under it. The lift's line on the ground stays under it as a faint
// shadow that takes taps (native-map.js). On the website tfNative doesn't exist and
// this file does nothing; an Android build without "airlifts" gets nothing (native-map.js: draws).
(() => {
  "use strict";
  const N = window.tfNative;
  if (!N || !N.addLayer) return;
  const EX = 1.15;               // the native map's mountains are 1.15 times life (TrailMapPlugin.swift, TrailMapScreen.java)
  // alex 2026-12-19 ("Can we make it more a realistic line?", his iPhone showed a row of separate red blocks): each
  // block stands flat on the ground under its middle, so a piece of a sloping cable 20 m long was a level step with a
  // gap to the next. Now the pieces are short (a new one each STEP m of height: BANDS), each set from the
  // cable's height above sea at its ends minus the ground under its middle, so they overlap into one smooth line.
  // Close up (zoom 14 and in), around the view only: the cable in finer and thinner steps the closer the view (a step
  // under a pixel or so), and from zoom 15 the chairs, cabins and cross-arms (parts). Farther out: longer pieces and the towers, for
  // every lift drawn. So the set sent to the phone stays small; it is sent again when the band changes.
  const NEAR = 14, BANDS = [
    { z: 16, step: 0.9, thick: 1.1, cable: 2, min: 2, max: 14, parts: true },
    { z: 15, step: 1.5, thick: 1.6, cable: 2.6, min: 3, max: 20, parts: true },
    { z: NEAR, step: 3, thick: 2.4, cable: 3.5, min: 5, max: 30 },
  ], FAR = { z: 0, step: 10, thick: 2.5, cable: 5, min: 12, max: 80 };
  const map = window.tfLeaflet;
  const band = () => { const z = map ? map.getZoom() : 0; return BANDS.find((b) => z >= b.z) || FAR; };
  const near = () => !!map && map.getZoom() >= NEAR;
  // Close-up detail only around the view (half a screen more on each side); the rest of each lift, out to the horizon
  // of a tilted view, in FAR's long pieces.
  const around = () => (map && near() ? map.getBounds().pad(0.5) : null);
  const inBox = (box, lng, lat) => !!box && box.contains([lat, lng]);
  const SIZE = { chair: { arm: 7, cab: 0, hang: 3.4 }, cabin: { arm: 8, cab: 3, hang: 2.6 }, big: { arm: 8, cab: 5, hang: 6 } };
  const r6 = (v) => Math.round(v * 1e6) / 1e6;
  // A square or a strip around [lng, lat] points, as a GeoJSON ring: a: start, b: end (or null for a square of side w).
  function box(a, b, w) {
    const kx = Math.cos((a[1] * Math.PI) / 180) * 111320, ky = 110540;
    if (!b) { const hx = w / 2 / kx, hy = w / 2 / ky; return [[r6(a[0] - hx), r6(a[1] - hy)], [r6(a[0] + hx), r6(a[1] - hy)], [r6(a[0] + hx), r6(a[1] + hy)], [r6(a[0] - hx), r6(a[1] + hy)], [r6(a[0] - hx), r6(a[1] - hy)]]; }
    const ex = (b[0] - a[0]) * kx, ey = (b[1] - a[1]) * ky, l = Math.hypot(ex, ey) || 1, ox = ((-ey / l) * (w / 2)) / kx, oy = ((ex / l) * (w / 2)) / ky;
    return [[r6(a[0] + ox), r6(a[1] + oy)], [r6(b[0] + ox), r6(b[1] + oy)], [r6(b[0] - ox), r6(b[1] - oy)], [r6(a[0] - ox), r6(a[1] - oy)], [r6(a[0] + ox), r6(a[1] + oy)]];
  }
  // i, n: the lift's own tap and name, as its line on the ground has them (native-map.js), so a tap on the cable, a
  // tower or a cabin opens the lift's card. b, h: metres above the ground (already stretched like the mountains).
  const feat = (ring, b, h, c, i, n) => ({ type: "Feature", geometry: { type: "Polygon", coordinates: [ring] }, properties: { b: Math.max(0, Math.round(b * 10) / 10), h: Math.max(0.5, Math.round(h * 10) / 10), c, i, n } });
  function data() {
    const all = window.tfLiftAir ? window.tfLiftAir() : [], out = [], view = around(), P0 = band();
    for (const { c, a, k, n } of all) {
      const g = a.g, z = a.z, up = a.up, sz = SIZE[a.kd] || SIZE.big;
      if (!g || !z || !up || g.length !== z.length) continue;
      const kx = Math.cos((g[0][0] * Math.PI) / 180) * 111320;
      // the cable: cut into pieces where it has climbed or dropped STEP m, or every P.max m where it runs level
      const pts = g.map((x, i) => [x[1], x[0], z[i], z[i] - up[i]]), dist = [0];
      for (let i = 1; i < pts.length; i++) dist.push(dist[i - 1] + Math.hypot((pts[i][0] - pts[i - 1][0]) * kx, (pts[i][1] - pts[i - 1][1]) * 110540));
      const at = (d) => {   // the cable [lng, lat, m above sea, ground] d metres along it
        let i = 1;
        while (i < pts.length - 1 && dist[i] < d) i++;
        const t = Math.max(0, Math.min(1, (d - dist[i - 1]) / Math.max(1e-6, dist[i] - dist[i - 1])));
        return pts[i - 1].map((v, j) => v + (pts[i][j] - v) * t);
      };
      const total = dist[dist.length - 1];
      for (let d0 = 0, A = at(0); d0 < total - 0.01;) {
        const P = inBox(view, A[0], A[1]) ? P0 : FAR, STEP = P.step, THICK = P.thick;
        let d1 = Math.min(total, d0 + P.max), B = at(d1);
        // shorter where it climbs: about STEP m of height per piece, never under P.min m long
        if (Math.abs(B[2] - A[2]) > STEP) { d1 = Math.min(total, d0 + Math.max(P.min, ((d1 - d0) * STEP) / Math.abs(B[2] - A[2]))); B = at(d1); }
        const gm = at((d0 + d1) / 2)[3], E = at(Math.min(total, d1 + 0.3));
        out.push(feat(box(A, E, P.cable), (Math.min(A[2], B[2]) - gm) * EX - THICK / 2, (Math.max(A[2], B[2]) - gm) * EX + THICK / 2, c, k, n));
        d0 = d1; A = B;
      }
      // the towers (t: [lng, lat, top m, ground m, the phones' ground m]) and their cross-arm, square to the line
      const dir = [g[0][1], g[0][0]], end = [g[g.length - 1][1], g[g.length - 1][0]];
      for (const t of a.t) {
        const hgt = (t[2] - (t[4] == null ? t[3] : t[4])) * EX, ex = (end[0] - dir[0]) * kx, ey = (end[1] - dir[1]) * 110540, l = Math.hypot(ex, ey) || 1;
        const hx = ((-ey / l) * (sz.arm / 2)) / kx, hy = ((ex / l) * (sz.arm / 2)) / 110540;
        out.push(feat(box([t[0], t[1]], null, 2.2), 0, hgt - 0.5, "#2f363c", k, n));
        if (P0.parts && inBox(view, t[0], t[1])) out.push(feat(box([t[0] - hx, t[1] - hy], [t[0] + hx, t[1] + hy], 1.4), hgt - 1.4, hgt + 0.2, "#2f363c", k, n));
      }
      // chairs or cabins (c: [lng, lat, cable m above sea, m above the ground]) on their hanger
      if (P0.parts) for (const q of a.c) {
        if (!inBox(view, q[0], q[1])) continue;
        const u = q[3] * EX;
        out.push(feat(box([q[0], q[1]], null, 0.6), u - sz.hang, u, "#2f363c", k, n));
        if (sz.cab) out.push(feat(box([q[0], q[1]], null, sz.cab), u - sz.hang - sz.cab * (a.kd === "big" ? 1.1 : 1), u - sz.hang, "#e9ecef", k, n));
        else out.push(feat(box([q[0], q[1]], null, 2.6), u - sz.hang - 1, u - sz.hang, "#2f363c", k, n));   // a chair: the seat
      }
    }
    return JSON.stringify({ type: "FeatureCollection", features: out });
  }
  N.addLayer("airlifts", data);
  window.addEventListener("tf:liftair", () => N.send("airlifts"));
  // Sent again when the view crosses NEAR or, close up, brings other lifts in (the flat map follows the native camera).
  let was = "";
  // (the close-up box in steps of a quarter of it, so a small move sends nothing)
  const seen = () => { const v = around(); if (!v) return "far"; const c = v.getCenter(), sy = (v.getNorth() - v.getSouth()) / 4, sx = (v.getEast() - v.getWest()) / 4; return band().z + ":" + Math.round(c.lat / sy) + ":" + Math.round(c.lng / sx); };
  // (nothing sent where no lift hangs in the air, other sports included)
  if (map) map.on("moveend", () => { const s = seen(); if (s !== was) { was = s; if (window.tfLiftAir && window.tfLiftAir().length) N.send("airlifts"); } });
})();
