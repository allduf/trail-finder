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
  // gap to the next. Now the pieces are short (a new one each P.step m of height), each set from the
  // cable's height above sea at its ends minus the ground under its middle, so they overlap into one smooth line.
  // alex's iPhone ran out of memory in Skiing native 3D on 2026-12-19, 35 min after every Whistler Blackcomb lift went
  // up: close up, up to 2.4 MB of blocks (fine steps, chairs, cabins) were sent again at each move. Until the phones
  // draw the cable as a real 3D line (their own code, next app build: alex's pick 2026-12-19), the blocks stay few: one
  // size of piece, the towers, no chairs or cabins, only the lifts around the view, never over MAX blocks, and nothing
  // for a while after the phone warns that memory is short.
  const P = { step: 8, thick: 2.4, cable: 3.5, min: 10, max: 60 }, MAX = 1200, QUIET = 5 * 60e3;
  const map = window.tfLeaflet;
  const around = () => (map ? map.getBounds().pad(1) : null);
  const inBox = (box, lng, lat) => !box || box.contains([lat, lng]);
  // sent: the lifts (their a.z, the ground line's air3d) the phone has in the air now. native-map.js thins only their
  // lines on the ground and keeps every other lift's full line (one cut by MAX or out of the box, or none at all after
  // a memory warning), and sends them again when this set changes (tf:liftairshown).
  let lowAt = 0, sent = new Set();
  const quiet = () => Date.now() - lowAt < QUIET;
  // An app build that draws the real thin cable itself (native-air-cable.js, key "aircable"): no blocks, and every lift
  // drawn in the air there.
  const cable = () => !!(N.has && N.has("aircable"));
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
  // One lift's blocks: the cable in pieces and its towers.
  function pieces({ c, a, k, n }) {
    const g = a.g, z = a.z, up = a.up, mine = [];
    if (!z || !up || g.length !== z.length) return mine;
    const kx = Math.cos((g[0][0] * Math.PI) / 180) * 111320;
    // the cable: cut into pieces where it has climbed or dropped P.step m, or every P.max m where it runs level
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
      let d1 = Math.min(total, d0 + P.max), B = at(d1);
      if (Math.abs(B[2] - A[2]) > P.step) { d1 = Math.min(total, d0 + Math.max(P.min, ((d1 - d0) * P.step) / Math.abs(B[2] - A[2]))); B = at(d1); }
      const gm = at((d0 + d1) / 2)[3], E = at(Math.min(total, d1 + 0.3));
      mine.push(feat(box(A, E, P.cable), (Math.min(A[2], B[2]) - gm) * EX - P.thick / 2, (Math.max(A[2], B[2]) - gm) * EX + P.thick / 2, c, k, n));
      d0 = d1; A = B;
    }
    // the towers (t: [lng, lat, top m, ground m, the phones' ground m])
    for (const t of a.t || []) mine.push(feat(box([t[0], t[1]], null, 2.2), 0, (t[2] - (t[4] == null ? t[3] : t[4])) * EX - 0.5, "#2f363c", k, n));
    return mine;
  }
  // How many blocks each lift takes, counted once (a lift's line doesn't change; lifts.js makes new objects when it does).
  const counts = new WeakMap();
  const count = (x) => { let v = counts.get(x.a); if (v == null) counts.set(x.a, (v = pieces(x).length)); return v; };
  // The lifts to put in the air: those around the view, as many as fit in MAX (one that doesn't fit is left out and the
  // next ones still tried). First the lifts in the middle of the screen, then the rest of it (with a margin: the
  // phone's tilted view sees further), then those just off it; in each, the lifts already in the air first, so a
  // small move doesn't swap lifts in and out
  // (a second review 2026-12-19: nudging the map sent 0.33 MB again on most moves), then the nearest.
  function pick() {
    if (quiet() || !window.tfLiftAir || cable()) return [];
    const view = around(), b = map ? map.getBounds() : null, zones = b ? [b.pad(-0.25), b.pad(0.5)] : [];
    const mid = map ? map.getCenter() : null;
    const far = (g) => (mid ? Math.min(...g.map((p) => Math.abs(p[0] - mid.lat) + Math.abs(p[1] - mid.lng))) : 0);
    const zone = (g) => { const i = zones.findIndex((z) => g.some((p) => inBox(z, p[1], p[0]))); return i < 0 ? zones.length : i; };
    const rank = (x) => zone(x.a.g) * 2 + (sent.has(x.a.z) ? 0 : 1);
    const lifts = window.tfLiftAir().filter(({ a }) => a && a.g && a.z && a.g.some((p) => inBox(view, p[1], p[0]))).map((x) => [rank(x), far(x.a.g), x]).sort((p, q) => p[0] - q[0] || p[1] - q[1]).map((p) => p[2]);
    const out = [];
    let total = 0;
    for (const x of lifts) { const m = count(x); if (!m || total + m > MAX) continue; total += m; out.push(x); }
    return out;
  }
  function data() {
    const lifts = pick(), out = [];
    for (const x of lifts) out.push(...pieces(x));
    const now = new Set(lifts.map((x) => x.a.z));
    const changed = now.size !== sent.size || [...now].some((z) => !sent.has(z));
    sent = now;
    if (changed) setTimeout(() => window.dispatchEvent(new Event("tf:liftairshown")), 0);
    return JSON.stringify({ type: "FeatureCollection", features: out });
  }
  // Whether the phone has lifts in the air now (native-map.js keeps their full line on the ground when it hasn't).
  // z: a lift's air3d (its heights array); none: whether any lift is.
  window.tfLiftAirShown = (z) => (cable() ? !!(window.tfLiftAirCable && (z ? window.tfLiftAirCable(z) : window.tfLiftAir && window.tfLiftAir().some((x) => window.tfLiftAirCable(x.a.z)))) : !quiet() && (z ? sent.has(z) : sent.size > 0));
  N.addLayer("airlifts", data);
  window.addEventListener("tf:liftair", () => N.send("airlifts"));
  // Sent again when the view brings other lifts in (the flat map follows the native camera), and taken off when the
  // phone warns that memory is short (native-map.js: tf:nativememlow), back after QUIET.
  let was = "";
  // (the key is the lifts that would go now, in any order, so a move that changes which ones fit in MAX sends too)
  const seen = () => (quiet() ? "quiet" : pick().map((x) => x.id).sort().join(","));
  const resend = () => { const s = seen(); if (s !== was) { was = s; if (window.tfLiftAir && (window.tfLiftAir().length || sent.size)) N.send("airlifts"); } };
  if (map) map.on("moveend", resend);
  window.addEventListener("tf:nativememlow", () => { lowAt = Date.now(); resend(); setTimeout(resend, QUIET + 1000); });
})();
