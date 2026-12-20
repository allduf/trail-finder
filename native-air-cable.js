// Lifts hanging in the air in the phones' own 3D map as a real thin cable (alex 2026-12-19, his pick: "Real 3D line (new
// app build)", after the raised blocks of native-air-lifts.js still read as a row of boxes on his iPhone). App builds
// that have it (key "aircable": NativeAirCable.swift on iPhone, NativeAirCable.java on Android) draw each lift's cable,
// towers and chairs themselves, at their heights over the 3D ground, from the few numbers sent here once (and again only
// when the lifts change: status colours, Skiing off). Older builds keep the blocks (native-air-lifts.js), which send
// nothing while this one draws. On the website tfNative doesn't exist and this file does nothing.
//
// Sent: { lifts: [{ c: colour, kd: "chair" | "cabin" | "big", p: [lng, lat, m, up, ...] the cable, t: [lng, lat, foot m,
// top m, ...] the towers, s: [lng, lat, m, up, ...] where a chair or cabin hangs }] }: m in metres above sea over the
// ground the phones draw (data/lift-air.json's fifth number), which the phone stretches like its mountains; up, metres
// over that ground (for a map drawn flat).
(() => {
  "use strict";
  const N = window.tfNative;
  if (!N || !N.addLayer) return;
  const r6 = (v) => Math.round(v * 1e6) / 1e6, r1 = (v) => Math.round(v * 10) / 10;
  // Where the chairs or cabins hang: every `every` m along the cable, clear of the stations (as lifts.js cabins()).
  function chairs(pts, every) {
    const out = [];
    if (!(every > 0) || pts.length < 2) return out;
    const kx = Math.cos((pts[0][1] * Math.PI) / 180) * 111320, at = [0];
    for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot((pts[i][0] - pts[i - 1][0]) * kx, (pts[i][1] - pts[i - 1][1]) * 110540));
    const len = at[at.length - 1];
    for (let d = every / 2, i = 1; d < len - every / 4; d += every) {
      while (i < pts.length - 1 && at[i] < d) i++;
      const t = (d - at[i - 1]) / Math.max(1e-6, at[i] - at[i - 1]);
      for (let k = 0; k < 4; k++) out.push(k < 2 ? r6(pts[i - 1][k] + (pts[i][k] - pts[i - 1][k]) * t) : r1(pts[i - 1][k] + (pts[i][k] - pts[i - 1][k]) * t));
    }
    return out;
  }
  // What the lifts look like now (which ones, their colours): lifts.js redraws its lines (and fires tf:liftair) on every
  // status poll, pan or select, but the cable is sent again only when this changes.
  const look = () => (window.tfLiftAir ? window.tfLiftAir().map((x) => x.id + x.c).join(",") : "");
  let sentLook = null;
  // The lifts the phone has in the air now (a.z, their heights), for native-air-lifts.js tfLiftAirShown: a lift left out
  // here (no phone heights, an older cached lifts.js) keeps its full line on the ground.
  const drawn = new Set();
  let drawnIds = "";
  window.tfLiftAirCable = (z) => drawn.has(z);
  function data() {
    if (!(N.has && N.has("aircable"))) return null;   // an older build: the blocks (native-air-lifts.js) instead
    const lifts = [], was = drawnIds, ids = [];
    sentLook = look();
    drawn.clear();
    for (const { id, c, a } of window.tfLiftAir ? window.tfLiftAir() : []) {
      if (!a || !a.g || !a.hp || !a.up || a.g.length !== a.hp.length) continue;
      drawn.add(a.z); ids.push(id);
      const pts = a.g.map((q, i) => [q[1], q[0], a.hp[i], a.up[i]]);
      // a tower from the ground the phones draw up to the cable over it (the nearest point of the cable)
      const t = [];
      for (const q of a.t || []) {
        let best = 0, bd = Infinity;
        for (let i = 0; i < pts.length; i++) { const d = Math.abs(pts[i][0] - q[0]) + Math.abs(pts[i][1] - q[1]); if (d < bd) { bd = d; best = i; } }
        const foot = q[4] == null ? q[3] : q[4];
        if (pts[best][2] > foot) t.push(r6(q[0]), r6(q[1]), r1(foot), r1(pts[best][2]));
      }
      lifts.push({ c, kd: a.kd || "chair", p: pts.flatMap((q) => [r6(q[0]), r6(q[1]), r1(q[2]), r1(q[3])]), t, s: chairs(pts, a.ev) });
    }
    drawnIds = ids.join();
    if (drawnIds !== was) setTimeout(() => window.dispatchEvent(new Event("tf:liftairshown")), 0);
    return JSON.stringify({ lifts });
  }
  N.addLayer("aircable", data);
  window.addEventListener("tf:liftair", () => { if (look() !== sentLook) N.send("aircable"); });
})();
