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
    if (!Array.isArray(a.p) || a.p.length < 10 || a.p.some((q) => (q.length !== 4 && q.length !== 5) || q.some((v) => !Number.isFinite(v)))) problems.push(`${l.n}: cable points aren't [lng, lat, height, above ground, the phones' ground]`);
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
    const win = { tfLeaflet: { getZoom: () => zoom, getBounds: () => everywhere, getCenter: () => ({ lat: lat0, lng: lng0 }), on() {} }, tfNative: { addLayer: (k, f) => (layer = f), send() {} }, tfLiftAir: () => [lift], addEventListener() {}, dispatchEvent() {} };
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
  // Every tower reaches the cable on the phones (its top, from the ground they draw, within 1.5 m of the cable there).
  for (const [id, a] of Object.entries(air)) {
    for (const t of a.t || []) {
      if (t.length < 5) continue;
      let best = null;
      for (const q of a.p) { const d = Math.hypot(q[0] - t[0], q[1] - t[1]); if (!best || d < best.d) best = { d, up: q[3] }; }
      if (best && Math.abs(t[3] - t[4] - best.up) > 1.5 && best.d < 0.0002) { problems.push(`lift ${id}: a tower ${Math.round(t[3] - t[4])} m tall under the cable ${best.up} m up on the phones`); break; }
    }
  }
  // alex's iPhone ran out of memory in Skiing native 3D on 2026-12-19 (35 min after every Whistler Blackcomb lift went
  // up; up to 2.4 MB of blocks were sent close up). Every view, from the whole resort to one lift close up: never over
  // 1,200 blocks or 0.4 MB, and nothing at all just after the phone warns that memory is short.
  {
    // (found without spacing: the phone test runs the trimmed site)
    const src2 = read("lifts.js"), ca = src2.indexOf("function cabins("), cb = src2.indexOf("let airLifts", ca);
    if (ca < 0 || cb < 0) return [...problems, "lifts.js has no cabins() before airLifts"];
    const cabins = new Function(src2.slice(ca, cb) + "; return cabins;")();
    const lifts = Object.entries(air).map(([id, a], k) => ({ id, c: "#e03131", k, n: "Whistler Village Gondola Upper", a: { g: a.p.map((q) => [q[1], q[0]]), z: a.p.map((q) => q[2]), up: a.p.map((q) => q[3]), t: (a.t || []).map((q) => [q[0], q[1], q[3], q[2], q[4] == null ? q[2] : q[4]]), c: cabins(a.p, +a.cabin || 0), kd: a.kind === "chair" ? "chair" : id === "32774598" ? "big" : "cabin" } }));
    for (const zoom of [11, 13, 14, 15, 16, 17]) {
      const mpp = 100623 / 2 ** zoom, hl = (932 * mpp) / 110540, hg = (430 * mpp) / 71500, lat = 50.09, lng = -122.94;
      const v = { contains: (p) => Math.abs(p[0] - lat) < hl && Math.abs(p[1] - lng) < hg };
      v.pad = (k) => { const w = { contains: (p) => Math.abs(p[0] - lat) < hl * (1 + 2 * k) && Math.abs(p[1] - lng) < hg * (1 + 2 * k) }; w.pad = v.pad; return w; };
      let layer = null, low = null;
      // zoom 13: a made-up lift nearest the middle, too big to fit alone (code review 2026-12-19: it stopped every other one)
      const big = { id: "big", c: "#e03131", k: 999, n: "Big", a: { g: [[lat, lng], [lat + 0.001, lng]], z: [900, 900], up: [10, 10], t: Array.from({ length: 1300 }, () => [lng, lat, 900, 890, 890]), c: [], kd: "cabin" } };
      const all = zoom === 13 ? [big, ...lifts] : lifts;
      const win = { tfLeaflet: { getZoom: () => zoom, getBounds: () => v, getCenter: () => ({ lat, lng }), on() {} }, tfNative: { addLayer: (k, f) => (layer = f), send() {} }, tfLiftAir: () => all,
        addEventListener: (name, fn) => { if (name === "tf:nativememlow") low = fn; }, dispatchEvent() {} };
      new Function("window", src)(win);
      const text = layer(), feats = JSON.parse(text).features, n = feats.length, mb = text.length / 1e6;
      if (n > 1200 || mb > 0.4) problems.push(`zoom ${zoom}: ${n} blocks, ${mb.toFixed(2)} MB sent to the phones for Whistler Blackcomb's lifts (over 1,200 or 0.4 MB)`);
      if (!n) problems.push(`zoom ${zoom}: no lift in the air at all${zoom === 13 ? " (one lift too big for the limit stops the others)" : ""}`);
      // a lift's ground line goes thin only when its own cable is in the air (code review 2026-12-19: lifts cut by the
      // limit kept only a faint line)
      const inAir = new Set(feats.map((f) => f.properties.i));
      const wrong = all.filter((x) => !!(win.tfLiftAirShown && win.tfLiftAirShown(x.a.z)) !== inAir.has(x.k));
      if (wrong.length) problems.push(`zoom ${zoom}: ${wrong.length} lifts told to native-map.js as in the air when they aren't, or the other way (their ground line goes faint with no cable, or shows twice)`);
      if (!low) problems.push("native-air-lifts.js doesn't listen for the phone's memory warning (tf:nativememlow)");
      else { low(); if (JSON.parse(layer()).features.length) problems.push("native-air-lifts.js still sends lifts just after a memory warning"); }
    }
  }
  // Small moves send again only when the lifts in the air really change (a second review 2026-12-19: nudging the map
  // sent 0.33 MB of blocks again on most moves, as the nearest lifts swapped order).
  {
    const src2 = read("lifts.js"), ca = src2.indexOf("function cabins("), cb = src2.indexOf("let airLifts", ca);
    const cabins = new Function(src2.slice(ca, cb) + "; return cabins;")();
    const lifts = Object.entries(air).map(([id, a], k) => ({ id, c: "#e03131", k, n: "Lift", a: { g: a.p.map((q) => [q[1], q[0]]), z: a.p.map((q) => q[2]), up: a.p.map((q) => q[3]), t: (a.t || []).map((q) => [q[0], q[1], q[3], q[2], q[4] == null ? q[2] : q[4]]), c: cabins(a.p, +a.cabin || 0), kd: a.kind } }));
    for (const zoom of [13, 15]) {
      const mpp = 100623 / 2 ** zoom, hl = (932 * mpp) / 110540, hg = (430 * mpp) / 71500, c0 = [50.09, -122.94];
      let lat = c0[0], lng = c0[1], layer = null, moved = null, sends = 0, seed = 7;
      const box = (k) => { const w = { contains: (p) => Math.abs(p[0] - lat) < hl * (1 + 2 * k) && Math.abs(p[1] - lng) < hg * (1 + 2 * k) }; w.pad = box; return w; };
      new Function("window", src)({ tfLeaflet: { getZoom: () => zoom, getBounds: () => box(0), getCenter: () => ({ lat, lng }), on: (n, fn) => { if (n === "moveend") moved = fn; } },
        tfNative: { addLayer: (k, f) => (layer = f), send: () => { sends++; layer(); } }, tfLiftAir: () => lifts, addEventListener() {}, dispatchEvent() {} });
      if (!moved) { problems.push("native-air-lifts.js no longer sends again when the map moves"); break; }
      layer(); moved(); sends = 0;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
      for (let i = 0; i < 200; i++) {   // nudges of up to a 20th of the screen, staying within half a screen of the start
        lat = Math.max(c0[0] - hl, Math.min(c0[0] + hl, lat + rnd() * hl / 5));
        lng = Math.max(c0[1] - hg, Math.min(c0[1] + hg, lng + rnd() * hg / 5));
        moved();
      }
      if (sends > 30) problems.push(`zoom ${zoom}: ${sends} of 200 small map moves sent the lifts in the air again (should be rare)`);
      // ...and a move to another lift still puts the lifts on screen in the air first
      for (const x of lifts.filter((_, i) => i % 5 === 0)) {
        const p = x.a.g[Math.floor(x.a.g.length / 2)];
        lat = p[0]; lng = p[1]; moved();
        const on = new Set(JSON.parse(layer()).features.map((f) => f.properties.i));
        if (!on.has(x.k)) { problems.push(`zoom ${zoom}: lift ${x.id} in the middle of the screen isn't in the air after a move to it`); break; }
      }
    }
  }
  // The real thin cable (alex 2026-12-19, his pick "Real 3D line (new app build)": the blocks still read as boxes on his
  // iPhone). Builds with "aircable" draw it themselves (NativeAirCable.swift with Metal, NativeAirCable.java with our
  // OpenGL ES layer, air_cable.cpp): both lists have it, the page sends it only to them, no blocks go to them, and what
  // it sends stands on the ground the phones draw: every cable point its clearance over that ground, every tower from
  // that ground up to the cable over it.
  {
    const ios = "ios-app/plugins/TrailMap/ios/Sources/TrailMap/", and = "android-app/plugins/TrailMap/android/";
    const rd = (f) => { try { return read(f); } catch { return ""; } };
    const flatOf = (f) => rd(f).replace(/\s+/g, "");
    if (!flatOf(ios + "NativeLayers.swift").includes("{NativeAirCable()}") || !flatOf(and + "src/main/java/com/allduf/trailmap/NativeLayers.java").includes("NativeAirCable::new"))
      problems.push("NativeAirCable isn't in both NativeLayers lists (iPhone and Android get the thin cable together)");
    if (!rd(ios + "NativeAirCable.swift").includes('let key = "aircable"') || !rd(and + "src/main/java/com/allduf/trailmap/NativeAirCable.java").includes('String key() { return "aircable"; }'))
      problems.push("NativeAirCable's key isn't \"aircable\" on both phones");
    if (!/externalNativeBuild/.test(rd(and + "build.gradle")) || !/add_library\(tfaircable/.test(rd(and + "src/main/cpp/CMakeLists.txt")))
      problems.push("the Android app no longer builds its air cable layer (build.gradle externalNativeBuild, src/main/cpp)");
    // air_cable.cpp copies the engine's CustomLayerHost interface: a new Android engine must have it checked again
    if (!rd(and + "build.gradle").includes('"org.maplibre.gl:android-sdk-opengl:2026.10.19-globe-terrain-ss.13-tf5"'))
      problems.push("the Android map engine changed: check air_cable.cpp's copy of its CustomLayerHost and render parameters against the new engine's headers, then update this check");
    // A lift waits for the ground under it (alex's iPhone, 2026-12-22 8:54 AM: turning to Whistler Mountain in Skiing 3D, two
    // lifts stood in the empty sky until their mountain had loaded): both phones leave it out until then.
    if (!flatOf(ios + "NativeAirCable.swift").includes("forliftinliftswhere!offScreen(lift)&&grounded(lift)")
      || !flatOf(and + "src/main/cpp/air_cable.cpp").includes("if(b<a||!grounded(a,b))continue;"))
      problems.push("a lift in the air is drawn before the ground under it has loaded (NativeAirCable.swift grounded, air_cable.cpp grounded)");
    // alex's iPhone, Tremblant, 2027-01-01 11:54 PM: far up the tilted 3D map the chairs kept the width of close ones and
    // piled up into black scribbles along the cable. Each chair's width shrinks with how far it hangs (near()).
    if (!flatOf(ios + "NativeAirCable.swift").includes("letseen=bw*min(1,near(s.x,s.y,s.z-hang,s.w-hang))") || !flatOf(ios + "NativeAirCable.swift").includes("seg(mid,bot,seen,dark)")
      || !flatOf(and + "src/main/cpp/air_cable.cpp").includes("constdoubleseen=bw*std::min(1.0,near(s[0],s[1],s[2]-hang,s[3]-hang));") || !flatOf(and + "src/main/cpp/air_cable.cpp").includes("seg(mid,bot,seen,dark);"))
      problems.push("chairs far up the 3D map keep the width of close ones and pile up into black scribbles (NativeAirCable.swift / air_cable.cpp: seen = bw * near())");
    for (const f of ["index.html", "sw.js"]) if (!rd(f).includes("native-air-cable.js?v=")) problems.push(`${f} doesn't load native-air-cable.js`);
    const src2 = read("native-air-cable.js"), srcB = read("native-air-lifts.js");
    const lifts = Object.entries(air).map(([id, a], k) => ({ id, c: "#e03131", k, n: "Lift", a: { g: a.p.map((q) => [q[1], q[0]]), z: a.p.map((q) => q[2]), up: a.p.map((q) => q[3]), hp: a.p.map((q) => (q[4] == null ? q[2] : q[4] + q[3])), ev: +a.cabin || 0, t: (a.t || []).map((q) => [q[0], q[1], q[3], q[2], q[4] == null ? q[2] : q[4]]), c: [], kd: a.kind } }));
    // both page sides on one window, as on a phone: get(key) builds what a send would carry, sends counts N.send calls
    const run = (has, list = lifts) => {
      const layers = {}, on = {}, w = { sends: 0, list };
      const win = { tfLeaflet: { getZoom: () => 14, getBounds: () => ({ contains: () => true, pad() { return this; } }), getCenter: () => ({ lat: 50.09, lng: -122.94 }), on() {} },
        tfNative: { has: (k) => has && k === "aircable", addLayer: (k, f) => (layers[k] = f), send: (k) => { if (k === "aircable") { w.sends++; layers[k](); } } },
        tfLiftAir: () => w.list, addEventListener: (n, f) => (on[n] = on[n] || []).push(f), dispatchEvent() {} };
      new Function("window", srcB)(win);
      new Function("window", src2)(win);
      w.get = (k) => layers[k](); w.fire = (n) => (on[n] || []).forEach((f) => f()); w.win = win;
      return w;
    };
    if (run(false).get("aircable") != null) problems.push("native-air-cable.js sends the cable to a build that can't draw it");
    const both = run(true);
    if (JSON.parse(both.get("airlifts")).features.length) problems.push("native-air-lifts.js still sends blocks to a build that draws the thin cable (the lift twice)");
    if (both.win.tfLiftAirShown(lifts[0].a.z)) problems.push("with the thin cable, native-map.js is told a lift is in the air before the cable was sent");
    const text = both.get("aircable"), sent = JSON.parse(text).lifts || [];
    if (!lifts.every((x) => both.win.tfLiftAirShown(x.a.z))) problems.push("with the thin cable, native-map.js isn't told the lifts are in the air (their full line on the ground too)");
    // (code review 2026-12-19) a lift the cable leaves out (no phone heights: an older cached lifts.js) keeps its ground line
    const noHp = run(true, lifts.map((x, i) => (i ? x : { ...x, a: { ...x.a, hp: null } })));
    noHp.get("aircable");
    if (noHp.win.tfLiftAirShown(lifts[0].a.z) || !noHp.win.tfLiftAirShown(lifts[1].a.z)) problems.push("a lift the thin cable doesn't draw is still counted as in the air (or one it draws isn't)");
    // (code review 2026-12-19) lifts.js fires tf:liftair on every redraw (status poll, pan, select): the cable (up to 250 KB)
    // goes again only when a lift or its colour changed
    for (let i = 0; i < 5; i++) both.fire("tf:liftair");
    if (both.sends) problems.push(`the thin cable was sent again ${both.sends} times with nothing changed`);
    both.list = lifts.map((x, i) => (i ? x : { ...x, c: "#ffe14d" }));
    both.fire("tf:liftair");
    if (both.sends !== 1) problems.push("the thin cable isn't sent again when a lift's colour changes");
    // Every resort (alex 2026-12-24 "Do all", "Make sure it doesnt lag"): one send carries at most 180 KB (Whistler Blackcomb's
    // 26 lifts, where a real iPhone showed no difference with lifts on or off), the lifts
    // nearest the middle of the view first. Here 12 copies of Whistler Blackcomb, each farther out.
    const many = [];
    for (let k = 0; k < 12; k++) for (const x of lifts) many.push({ ...x, id: x.id + "-" + k, a: { ...x.a, z: [...x.a.z], g: x.a.g.map((q) => [q[0] + k * 0.2, q[1]]) } });
    many.reverse();   // (farthest first in the list: the send must sort them itself, Fable review)
    const big = run(true, many), bigText = big.get("aircable"), bigSent = JSON.parse(bigText).lifts;
    if (bigText.length > 181e3) problems.push(`with lifts from many resorts in view, ${Math.round(bigText.length / 1e3)} KB go to the phone in one send (over 180)`);
    // (the nearest by the same measure as native-air-cable.js: the closest cable point to the middle of the view)
    const mid = { lat: 50.09, lng: -122.94 }, dist = (x) => Math.min(...x.a.g.map((q) => Math.abs(q[0] - mid.lat) + Math.abs(q[1] - mid.lng)));
    const nearest = new Set([...many].sort((x, y) => dist(x) - dist(y)).slice(0, bigSent.length).map((x) => x.a.g[0][1].toFixed(5) + "," + x.a.g[0][0].toFixed(5)));
    if (!bigSent.length || bigSent.length === many.length || bigSent.some((l) => !nearest.has(l.p[0].toFixed(5) + "," + l.p[1].toFixed(5)))) problems.push("with lifts from many resorts in view, the ones nearest the middle aren't the ones sent");
    if (big.win.tfLiftAirShown(many[0].a.z)) problems.push("a lift left out of the send (too far out) is counted as in the air");
    // Android reports "aircable" only when its library loaded (otherwise the page keeps the blocks)
    if (!/NativeAirCable\.ready\(\)/.test(rd(and + "src/main/java/com/allduf/trailmap/TrailMapScreen.java"))) problems.push("Android reports the air cable even when its library didn't load (the lifts would show neither cable nor blocks)");
    if (sent.length !== lifts.length) problems.push(`native-air-cable.js sends ${sent.length} of ${lifts.length} lifts`);
    if (text.length > 250e3) problems.push(`native-air-cable.js sends ${Math.round(text.length / 1e3)} KB (over 250)`);
    // (sent nearest the middle of the view first: each matched to its lift by its first cable point)
    const idOf = sent.map((l) => Object.keys(air).find((id) => Math.abs(air[id].p[0][0] - l.p[0]) < 1e-5 && Math.abs(air[id].p[0][1] - l.p[1]) < 1e-5));
    sent.forEach((l, i) => {
      const a = air[idOf[i]];
      if (!a || l.p.length % 4 || l.t.length % 4 || l.s.length % 4) { problems.push(`aircable lift ${idOf[i]}: its numbers don't come in fours`); return; }
      // (every third point since 2026-12-24, with the stations and each tower's point: each sent point is one of the
      // lift's own, in order, and no gap is longer than 3 of them)
      const at = [];
      for (let j = 0, k = 0; j < l.p.length; j += 4) { while (k < a.p.length && (Math.abs(a.p[k][0] - l.p[j]) > 2e-6 || Math.abs(a.p[k][1] - l.p[j + 1]) > 2e-6)) k++; at.push(k); }
      if (at.some((k, j) => k >= a.p.length || (j && k - at[j - 1] > 3)) || at[0] !== 0 || at[at.length - 1] !== a.p.length - 1) { problems.push(`aircable lift ${idOf[i]}: the cable sent isn't the lift's own points (stations, towers, every third one)`); return; }
      if (!(l.p.length / 4 <= Math.ceil(a.p.length / 3) + (a.t || []).length + 2)) problems.push(`aircable lift ${idOf[i]}: ${l.p.length / 4} cable points sent of ${a.p.length} (every third one is enough)`);
      for (let jj = 0; jj < at.length; jj++) {
        const j = at[jj], q = a.p[j], h = l.p[jj * 4 + 2], up = l.p[jj * 4 + 3];
        if (q[4] != null && Math.abs(h - up - q[4]) > 0.2) { problems.push(`aircable lift ${idOf[i]}: the cable doesn't stand on the ground the phones draw`); break; }
        if (h < q[2] - 0.2) { problems.push(`aircable lift ${idOf[i]}: the cable is lower on the phones than its height above sea`); break; }
      }
      for (let j = 0; j < l.t.length; j += 4) {
        const top = l.t[j + 3];
        let best = Infinity, bh = 0;
        for (let k = 0; k < l.p.length; k += 4) { const d = Math.abs(l.p[k] - l.t[j]) + Math.abs(l.p[k + 1] - l.t[j + 1]); if (d < best) { best = d; bh = l.p[k + 2]; } }
        if (Math.abs(top - bh) > 0.2 || l.t[j + 2] >= top) { problems.push(`aircable lift ${idOf[i]}: a tower doesn't reach the cable from the ground`); break; }
      }
      // every chair hangs on the cable sent (Fable review 2026-12-24: chairs placed on every point sat up to 3.9 m off the
      // thinned cable): its height is the sent cable's at its spot
      for (let j = 0; j < l.s.length; j += 4) {
        let off = Infinity;
        for (let k = 4; k < l.p.length; k += 4) {
          const dx = l.p[k] - l.p[k - 4], dy = l.p[k + 1] - l.p[k - 3], d2 = dx * dx + dy * dy || 1e-18;
          const f = Math.max(0, Math.min(1, ((l.s[j] - l.p[k - 4]) * dx + (l.s[j + 1] - l.p[k - 3]) * dy) / d2));
          const far = Math.hypot(l.p[k - 4] + dx * f - l.s[j], l.p[k - 3] + dy * f - l.s[j + 1]);
          if (far < 2e-5) off = Math.min(off, Math.abs(l.p[k - 2] + (l.p[k + 2] - l.p[k - 2]) * f - l.s[j + 2]));
        }
        if (!(off <= 0.3)) { problems.push(`aircable lift ${idOf[i]}: a chair isn't on the cable sent (${off === Infinity ? "away from it" : off.toFixed(1) + " m off"})`); break; }
      }
      if (a.cabin > 0 && !l.s.length) problems.push(`aircable lift ${idOf[i]}: no chairs or cabins`);
    });
  }
  // Every other resort (data/lift-air/, scripts/build-lift-air.mjs --all; alex 2026-12-24 "Do all"): each file in the
  // index is there and every lift in it stands on the ground the phones draw, with its towers reaching the cable; a lift
  // over 400 m has mapped towers (never added ones: lifts without them keep their flat line). lifts.js fetches a resort's
  // file only close up (AIR_Z) and draws in the air only the lifts nearest the view, never more cable than Whistler
  // Blackcomb's (AIR_PTS), so the website's 3D map and the phones carry no more than there.
  {
    let idx = null;
    try { idx = JSON.parse(read("data/lift-air/index.json")).resorts; } catch { problems.push("data/lift-air/index.json is missing"); }
    const all = JSON.parse(read("data/ski-lifts.json")).lifts, byId = new Map(all.map((l) => [String(l.id), l]));
    let n = 0;
    const files = Object.entries(idx || {}).flatMap(([r, f]) => (Array.isArray(f) ? f.map((x) => [r, x[0], x.slice(1)]) : [[r, f, null]]));
    for (const [r, f, box] of files) {
      if (box && (box.length !== 4 || !(box[0] <= box[2] && box[1] <= box[3]))) problems.push(`data/lift-air/index.json: ${f} has no box [south, west, north, east]`);
      let d = null;
      try { d = JSON.parse(read(`data/lift-air/${f}.json`)).lifts; } catch { problems.push(`data/lift-air/${f}.json (${r}) is missing`); continue; }
      const kb = JSON.stringify(d).length / 1e3;
      if (kb > 150) problems.push(`data/lift-air/${f}.json is ${Math.round(kb)} KB (a resort's file must stay small)`);
      for (const [id, a] of Object.entries(d)) {
        n++;
        if (air[id]) problems.push(`lift ${id} is in data/lift-air.json and data/lift-air/${f}.json`);
        const l = byId.get(id);
        if (l && l.r !== r) problems.push(`lift ${id} is in ${f}.json but belongs to ${l.r}`);
        if (box && a.p && a.p.some((q) => q[1] < box[0] - 1e-3 || q[1] > box[2] + 1e-3 || q[0] < box[1] - 1e-3 || q[0] > box[3] + 1e-3)) problems.push(`${f}.json lift ${id} is outside its file's box (it would never be fetched)`);
        if (!Array.isArray(a.p) || a.p.length < 3 || a.p.some((q) => q.length !== 5 || q.some((v) => !Number.isFinite(v)))) { problems.push(`${f}.json lift ${id}: cable points aren't [lng, lat, height, above ground, the phones' ground]`); continue; }
        if (a.p.some((q) => q[3] < 0 || q[3] < q[2] - q[4] - 1.01)) problems.push(`${f}.json lift ${id}: the cable doesn't stand over the ground the phones draw`);
        const len = a.p.reduce((s, q, i) => (i ? s + Math.hypot((q[0] - a.p[i - 1][0]) * 71e3, (q[1] - a.p[i - 1][1]) * 111e3) : 0), 0);
        if (len > 400 && !(a.t || []).length) problems.push(`${f}.json lift ${id}: ${Math.round(len)} m with no towers`);
        for (const t of a.t || []) {
          let best = Infinity, top = 0;
          for (const q of a.p) { const dd = Math.abs(q[0] - t[0]) + Math.abs(q[1] - t[1]); if (dd < best) { best = dd; top = q[2]; } }
          if (Math.abs(top - t[3]) > 3 || t[4] > t[2]) { problems.push(`${f}.json lift ${id}: a tower doesn't reach the cable from the ground`); break; }
        }
        if (a.kind !== "chair" && a.kind !== "cabin") problems.push(`${f}.json lift ${id} has no kind (chair or cabin)`);
      }
    }
    if (idx && n < 100) problems.push(`only ${n} lifts in the air outside Whistler Blackcomb (every resort was built on 2026-12-24)`);
    const lj = read("lifts.js").replace(/\s+/g, "");
    // (code review 2026-12-24) with no signal a file that failed must not be fetched again on each redraw (a loop)
    // (the other resorts' lifts: on since the real iPhone timing of 2026-12-24, with an off switch, tf:liftAirAll = "0",
    // that the Real iPhone test's happo-off uses)
    if (!lj.includes('localStorage.getItem("tf:liftAirAll")!=="0"') || !lj.includes("airOn()&&airAll()&&airResorts") && !lj.includes("airOn()&&airAll())airResorts"))
      problems.push("lifts.js: the other resorts' air lifts must have their off switch (tf:liftAirAll = \"0\")");
    if (!lj.includes("airFail.set(f,Date.now())") || !lj.includes("if(added&&shown()"))
      problems.push("lifts.js: a resort file that failed must wait before it's fetched again, and only lifts that came redraw the map");
    if (!/constAIR_Z=1[01];/.test(lj) || !lj.includes("map.getZoom()>=AIR_Z?newSet():null") || !lj.includes("(!airFar.has(String(l.id))||airNear.has(String(l.id)))") || !/constAIR_PTS=(\d+);/.test(lj) || +lj.match(/constAIR_PTS=(\d+);/)[1] > 4300)
      problems.push("lifts.js must fetch a resort's air lifts only close up (AIR_Z), and draw in the air only the nearest ones, up to Whistler Blackcomb's cable points (AIR_PTS)");
  }
  // Chairs and cabins stand still on the cable, open or not (alex 2026-12-24: "when there are open they are not moving on
  // the map? I dont want that"): where they hang comes from the data only, never from a clock, on the website (lifts.js
  // cabins, map3d.js), the page side of the phones (native-air-cable.js, native-air-lifts.js) and both phones' layers.
  {
    const clock = /\b(requestAnimationFrame|performance\.now|CACurrentMediaTime|CADisplayLink|uptimeMillis|nanoTime|currentTimeMillis|steady_clock|system_clock|Date\(\)|timeIntervalSince)/;
    const files = ["native-air-cable.js", "ios-app/plugins/TrailMap/ios/Sources/TrailMap/NativeAirCable.swift", "android-app/plugins/TrailMap/android/src/main/java/com/allduf/trailmap/NativeAirCable.java", "android-app/plugins/TrailMap/android/src/main/cpp/air_cable.cpp"];
    for (const f of files) { let t = ""; try { t = read(f); } catch {} if (clock.test(t.replace(/\/\/.*$/gm, ""))) problems.push(`${f} reads a clock: chairs or cabins could move along the cable`); }
    // (spaces taken out first: the phone test runs on the trimmed site)
    const lj2 = read("lifts.js").replace(/\s+/g, ""), ci = lj2.indexOf("functioncabins(p,every){"), cab = ci < 0 ? "" : lj2.slice(ci, lj2.indexOf("returnout;}", ci));
    if (!cab || clock.test(cab) || /Date\.now/.test(cab)) problems.push("lifts.js cabins() must place the chairs from the cable only (no clock)");
    const m3 = read("map3d.js").replace(/\s+/g, ""), at = m3.indexOf("for(constcofo.airCabins||[])");
    if (at < 0 || /Date\.now|performance\.now|requestAnimationFrame/.test(m3.slice(at, at + 1200))) problems.push("map3d.js must draw the cabins where lifts.js put them (no clock)");
  }
  // The lift twice on the phones (alex 2026-12-19: on the ground and in the air): native-map.js thins its ground line and
  // drops its white edge where this build draws the lifts in the air, and only there.
  const nm = read("native-map.js");
  const flat = nm.replace(/\s+/g, "");   // (the phone test runs the trimmed site: no spacing)
  if (!flat.includes('constshade=open3d&&Array.isArray(o.air3d)&&!!nativeKeys&&nativeKeys.has("airlifts")') || !flat.includes("if(shade&&!tap)returnnull"))
    problems.push("native-map.js no longer thins a lift's ground line under its cable in the air (the lift shows twice)");
  if (!flat.includes("airShown(o.air3d)") || !flat.includes('addEventListener("tf:liftairshown",soon)'))
    problems.push("native-map.js doesn't thin only the lifts in the air, or doesn't send the ground lines again when they change (a lift twice, or only faint)");
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const problems = liftAirProblems();
  console.log(problems.length ? "✗ Lifts in the air:\n  " + problems.join("\n  ") : "✓ Lifts in the air: every Whistler Blackcomb lift, native cable one smooth line");
  process.exit(problems.length ? 1 : 0);
}
