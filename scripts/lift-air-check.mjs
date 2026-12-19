// Lifts hanging in the air, Whistler Blackcomb (alex 2026-12-19): run by phone-test.mjs (airLiftsCheck), or alone:
// node scripts/lift-air-check.mjs
//
// 1. Every Whistler Blackcomb chair and gondola of data/ski-lifts.json is in data/lift-air.json, with its towers, a
//    cable that stays above the ground and a kind (chair or cabin).
// 2. The native 3D cable is one smooth line (alex 2026-12-19, his iPhone: "a row of separate red blocks" on Peak 2 Peak,
//    "Can we make it more a realistic line?"). Each native block stands flat on the ground under its middle, so on a
//    slope a long piece was a level step with a gap to the next one. This runs native-air-lifts.js on a made-up lift
//    up a 40% slope and fails when two pieces in a row don't meet, close up or far out, or when too much is sent.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");

export function liftAirProblems() {
  const problems = [];
  const air = JSON.parse(read("data/lift-air.json")).lifts || {};
  // (data/lift-air-p2p-only.json copied over it, to go back to Peak 2 Peak only, passes: then only that lift is checked)
  const p2pOnly = Object.keys(air).length === 1 && !!air["32774598"];
  const wb = JSON.parse(read("data/ski-lifts.json")).lifts.filter((l) => l.r === "wb" && /^(chair_lift|gondola|mixed_lift|cable_car)$/.test(l.k) && (!p2pOnly || l.id === 32774598));
  for (const l of wb) {
    const a = air[l.id];
    if (!a) { problems.push(`${l.n} isn't in data/lift-air.json`); continue; }
    if (!Array.isArray(a.p) || a.p.length < 10 || a.p.some((q) => q.length !== 4 || q.some((v) => !Number.isFinite(v)))) problems.push(`${l.n}: cable points aren't [lng, lat, height, above ground]`);
    else if (a.p.some((q) => q[3] < 0)) problems.push(`${l.n}: the cable goes under the ground`);
    // chairs and cabins hang up to ~6 m under the cable: away from the stations it keeps 5 m over the phones' ground
    else if (a.kind && a.p.slice(4, -4).some((q) => q[3] < 5)) problems.push(`${l.n}: the cable comes under 5 m from the ground the phones draw (chairs would hang into it)`);
    if (!Array.isArray(a.t) || !a.t.length && l.len > 400) problems.push(`${l.n} has no towers`);
    if (!p2pOnly && a.kind !== "chair" && a.kind !== "cabin") problems.push(`${l.n} has no kind (chair or cabin)`);
  }

  // The made-up lift: 1.2 km due north up a 40% slope, the cable 12 m over the ground, points every 20 m (as the old
  // Peak 2 Peak data), the ground at 1000 m + 0.4 x metres north.
  const lat0 = 50.08, lng0 = -122.95, ky = 110540, ground = (lat) => 1000 + 0.4 * (lat - lat0) * ky;
  const p = [];
  for (let m = 0; m <= 1200; m += 20) { const lat = lat0 + m / ky, g = ground(lat); p.push([lng0, lat, g + 12, 12]); }
  const lift = { id: "test", c: "#e03131", k: 7, n: "Test lift", a: { g: p.map((q) => [q[1], q[0]]), z: p.map((q) => q[2]), up: p.map((q) => q[3]), t: [], c: [], kd: "chair" } };
  const src = read("native-air-lifts.js");
  for (const zoom of [15, 11]) {
    let layer = null;
    const everywhere = { contains: () => true, pad: () => everywhere };
    const win = { tfLeaflet: { getZoom: () => zoom, getBounds: () => everywhere, on() {} }, tfNative: { addLayer: (k, f) => (layer = f), send() {} }, tfLiftAir: () => [lift], addEventListener() {} };
    new Function("window", src)(win);
    if (!layer) { problems.push("native-air-lifts.js didn't add its layer"); break; }
    const text = layer(), fc = JSON.parse(text), EX = 1.15;
    const pieces = fc.features.filter((f) => f.properties.c === "#e03131").map((f) => {
      const ring = f.geometry.coordinates[0].slice(0, 4), lat = ring.reduce((s, c) => s + c[1], 0) / 4, g = ground(lat) * EX;
      return { lat, lo: g + f.properties.b, hi: g + f.properties.h };
    }).sort((x, y) => x.lat - y.lat);
    if (pieces.length < 10) { problems.push(`zoom ${zoom}: only ${pieces.length} cable pieces for 1.2 km`); continue; }
    let gaps = 0;
    for (let i = 1; i < pieces.length; i++) if (pieces[i].lo > pieces[i - 1].hi + 0.05 || pieces[i].hi < pieces[i - 1].lo - 0.05) gaps++;
    if (gaps) problems.push(`zoom ${zoom}: the native cable has ${gaps} gaps between its pieces (separate blocks, not one line)`);
    if (text.length / 1200 > 260) problems.push(`zoom ${zoom}: ${Math.round(text.length / 1200)} bytes per metre of cable sent to the phone (too much)`);
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const problems = liftAirProblems();
  console.log(problems.length ? "✗ Lifts in the air:\n  " + problems.join("\n  ") : "✓ Lifts in the air: every Whistler Blackcomb lift, native cable one smooth line");
  process.exit(problems.length ? 1 : 0);
}
