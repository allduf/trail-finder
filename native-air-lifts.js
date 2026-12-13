// Lifts drawn hanging in the air in the phones' own 3D map (NativeAirLifts.swift / .java), as the web 3D map draws them
// (map3d.js, lifts.js air3d; alex 2026-12-13: Peak 2 Peak only, for now, to try it). The page sends small blocks, each
// standing on the ground under it: "b" and "h", the bottom and top in metres above that ground (stretched 1.15 like
// the mountains), "c" its colour. The cable is short pieces at its height, the towers stand from the ground to it and
// the cabins hang under it. The cable on the ground (the trails the page sends) stays under it, so an app build or a
// phone that can't raise blocks over the mountains still shows the lift. On the website tfNative doesn't exist and
// this file does nothing; an Android build without "airlifts" gets nothing (native-map.js: draws).
(() => {
  "use strict";
  const N = window.tfNative;
  if (!N || !N.addLayer) return;
  const EX = 1.15;               // the native map's mountains are 1.15 times life (TrailMapPlugin.swift, TrailMapScreen.java)
  const CABLE = 7, THICK = 3;    // the cable's width and depth (m): ~2 px a few km off, where most 3D views look from
  const TOWER = 8, CABIN = 5;
  // A square or a strip around [lng, lat] points, as a GeoJSON ring: a: start, b: end (or null for a square of side w).
  function box(a, b, w) {
    const kx = Math.cos((a[1] * Math.PI) / 180) * 111320, ky = 110540;
    let dx, dy;
    if (b) { const ex = (b[0] - a[0]) * kx, ey = (b[1] - a[1]) * ky, l = Math.hypot(ex, ey) || 1; dx = (-ey / l) * (w / 2); dy = (ex / l) * (w / 2); }
    const r = (x, y) => [Math.round((x) * 1e7) / 1e7, Math.round((y) * 1e7) / 1e7];
    if (!b) { const hx = w / 2 / kx, hy = w / 2 / ky; return [r(a[0] - hx, a[1] - hy), r(a[0] + hx, a[1] - hy), r(a[0] + hx, a[1] + hy), r(a[0] - hx, a[1] + hy), r(a[0] - hx, a[1] - hy)]; }
    const ox = dx / kx, oy = dy / ky;
    return [r(a[0] + ox, a[1] + oy), r(b[0] + ox, b[1] + oy), r(b[0] - ox, b[1] - oy), r(a[0] - ox, a[1] - oy), r(a[0] + ox, a[1] + oy)];
  }
  // i, n: the lift's own tap and name, as its line on the ground has them (native-map.js), so a tap on the cable, a
  // tower or a cabin opens the lift's card.
  const feat = (ring, b, h, c, i, n) => ({ type: "Feature", geometry: { type: "Polygon", coordinates: [ring] }, properties: { b: Math.max(0, Math.round(b * EX * 10) / 10), h: Math.max(0.5, Math.round(h * EX * 10) / 10), c, i, n } });
  function data() {
    const all = window.tfLiftAir ? window.tfLiftAir() : [], out = [];
    for (const { c, a, k, n } of all) {
      const g = a.g, up = a.up;
      for (let i = 1; i < g.length; i++) {
        // (from the lower end's height to the higher's, so the pieces meet without steps or gaps)
        const p = [g[i - 1][1], g[i - 1][0]], q = [g[i][1], g[i][0]];
        out.push(feat(box(p, q, CABLE), Math.min(up[i - 1], up[i]) - THICK / 2, Math.max(up[i - 1], up[i]) + THICK / 2, c, k, n));
      }
      for (const t of a.t) out.push(feat(box([t[0], t[1]], null, TOWER), 0, t[2] - t[3], "#2f363c", k, n));
      for (const q of a.c) out.push(feat(box([q[0], q[1]], null, CABIN), q[3] - 11.5, q[3] - 6, "#e9ecef", k, n));
    }
    return JSON.stringify({ type: "FeatureCollection", features: out });
  }
  N.addLayer("airlifts", data);
  window.addEventListener("tf:liftair", () => N.send("airlifts"));
})();
