// Close zoom test (alex 2026-12-21, Skiing native 3D at Blackcomb: "It lag when you zoom close", then "It crashed at the
// end": 23 low memory warnings in 30 s on alex's iPhone). Opens Skiing's native 3D over Blackcomb's lifts on the iPhone
// simulator, zooms in step by step and in and out, sends iOS's low memory warning, and reads the map's own graphics memory
// (TrailMapPlugin.swift sendStats: MapLibre's count of its pictures; the simulator leaves it out of the app's footprint).
// Then opens the app again in Skiing. Fails over MAX_MB, on a plain white map, or on a crash. 2026-12-22: 660 MB before the fix (terrainLoadMode .balanced),
// 345 MB with it (.performance). Run by low-power.yml through run.mjs (WALK=closezoom). iPhone only: Android's twin
// setting is checked by phone-test.mjs ("App builds").
import { writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { memNow, readPng } from "./low-power.mjs";

const SPOT = { lat: 50.0944, lon: -122.9055 };   // Rendezvous Lodge, Blackcomb, as in alex's recording
const MAX_MB = 450;

// One plain colour between the page's buttons and the middle (a location question can cover the middle).
function plain(file) {
  const { w, h, bpp, px } = readPng(file);
  let lo = 255, hi = 0;
  for (let y = Math.floor(h * 0.2); y < h * 0.4; y += 8) for (let x = 0; x < w; x += 8) { const v = px[(y * w + x) * bpp + 1]; if (v < lo) lo = v; if (v > hi) hi = v; }
  return hi - lo < 8;
}

// TEMPORARY (PR 1490, taken out before it merges): lifts in the air on and off at Hakuba Happo One, the resort area
// with the most lifts built: opening time, 3D opening time, frames a second over quick zooms, graphics and app memory.
async function liftsOnOff(h) {
  const { OUT, jsq, phone, pageUp, click, tap, agree, closeAll, sleep, tryp } = h;
  const HAPPO = { lat: 36.7042, lon: 137.83 };
  const go = (zoom) => jsq(`window.Capacitor.Plugins.TrailMap.layer({ key: "under", data: JSON.stringify({ cam: ${JSON.stringify({ ...HAPPO, zoom })} }) }).then(() => 1)`);
  const stats = () => jsq(`new Promise(async (ok) => { const T = window.Capacitor.Plugins.TrailMap, w = setTimeout(() => ok(null), 4000);
    const l = await T.addListener("mapStats", (e) => { clearTimeout(w); l.remove(); ok(e); }); T.layer({ key: "mapStats", data: "" }); })`);
  const rows = [];
  phone.kill(); await sleep(2000); phone.launch(); await pageUp(120000);
  for (const on of [true, false, true, false]) {
    await jsq(`(() => { localStorage.setItem("tf:liftAir", "${on ? 1 : 0}"); return 1; })()`);
    phone.kill(); await sleep(2000);
    const t0 = Date.now(); phone.launch(); await pageUp(120000); const openS = (Date.now() - t0) / 1000;
    await closeAll("start");
    await click("#sportMapBtn"); await sleep(700); await click("#sportMenu [data-sport=ski]"); await sleep(6000);
    await closeAll("after sport");
    await jsq(`(() => { window.tfLeaflet.setView([${HAPPO.lat}, ${HAPPO.lon}], 13, { animate: false }); return 1; })()`); await sleep(3000);
    const t1 = Date.now(); await tap("#btn3d"); if (await agree()) await sleep(1500);
    let f3 = null;
    for (let i = 0; i < 30 && f3 == null; i++) { await sleep(500); const s = await stats(); if (s && s.frames > 0 && s.pitch > 30) f3 = (Date.now() - t1) / 1000; }
    await go(13); await sleep(9000);   // the resort files and the cable in
    const air = await jsq("(window.tfLiftAir ? window.tfLiftAir().length : -1)", -1);
    const fps = [];
    for (let r = 1; r <= 3; r++) {
      const before = await stats(), ts = Date.now();
      for (const z of [12.7, 13.5, 14.6, 14.3, 13.4, 14.5, 13, 14.4, 15.2, 13.8]) { await go(z); await sleep(700); }
      const now = await stats();
      if (before && now) fps.push(+((now.frames - before.frames) / ((Date.now() - ts) / 1000)).toFixed(1));
    }
    const s = await stats();
    const row = { lifts: on ? "on" : "off", airLifts: air, openS, open3dS: f3, fps, graphicsMB: s && s.texMB, pictures: s && s.tex, appMB: memNow(true, tryp), cableMsFrame: s && s.cableFrames ? +(s.cableMs / s.cableFrames).toFixed(2) : null };
    rows.push(row); console.log("LIFTS " + JSON.stringify(row));
    phone.shot(join(OUT, "shots", `lifts-${rows.length}-${on ? "on" : "off"}.png`));
  }
  const md = "## Lifts in the air on / off, Hakuba Happo One, iPhone simulator\n\n| lifts | in the air | app open s | 3D open s | frames a second (3 rounds of quick zooms) | graphics MB | app MB |\n|---|---|---|---|---|---|---|\n"
    + rows.map((r) => `| ${r.lifts} | ${r.airLifts} | ${r.openS} | ${r.open3dS} | ${r.fps.join(", ")} | ${r.graphicsMB} | ${r.appMB} |`).join("\n") + "\n";
  writeFileSync(join(OUT, "lifts-onoff.json"), JSON.stringify(rows, null, 1));
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  console.log(md);
  return false;
}

export async function closeZoomWalk(h) {
  if (process.env.WALK === "closezoom") return liftsOnOff(h);   // TEMPORARY (PR 1490)
  const { OUT, jsq, phone, pageUp, click, tap, agree, closeAll, sleep, tryp } = h;
  const go = (zoom) => jsq(`window.Capacitor.Plugins.TrailMap.layer({ key: "under", data: JSON.stringify({ cam: ${JSON.stringify({ ...SPOT, zoom })} }) }).then(() => 1)`);
  const stats = () => jsq(`new Promise(async (ok) => { const T = window.Capacitor.Plugins.TrailMap, w = setTimeout(() => ok(null), 4000);
    const l = await T.addListener("mapStats", (e) => { clearTimeout(w); l.remove(); ok(e); }); T.layer({ key: "mapStats", data: "" }); })`);
  // setup: the test itself didn't get going (tried once more); problems: what the app did wrong (final).
  const walk = async (n) => {
    const rows = [], problems = [], setup = [];
    phone.kill(); await sleep(2000);
    phone.launch(); await pageUp(120000);
    await closeAll("start");
    await click("#sportMapBtn"); await sleep(700); await click("#sportMenu [data-sport=ski]"); await sleep(9000);
    await closeAll("after sport");
    await tap("#btn3d"); await sleep(2500);
    if (await agree()) await sleep(1500);
    await sleep(6000);
    await jsq(`(() => { window.__lows = 0; window.Capacitor.Plugins.TrailMap.addListener("memoryLow", () => { window.__lows++; }); return 1; })()`);
    const look = async (what, asked, wait) => {
      await sleep(wait);
      const s = await stats(), r = { what, app: memNow(true, tryp), graphics: s && s.texMB != null ? s.texMB : null, pictures: s && s.tex, made: s && s.texMade, zoom: s && s.zoom, pitch: s && s.pitch };
      rows.push(r); console.log(`${what}: graphics ${r.graphics} MB (${r.pictures} pictures, ${r.made} made) · app ${r.app} MB`);
      if (r.graphics == null) setup.push(`${what}: the map didn't say its graphics memory`);
      else if (r.graphics > MAX_MB) problems.push(`${what}: ${r.graphics} MB of graphics memory, over ${MAX_MB} MB`);
      if (s && s.pitch < 40) setup.push(`${what}: not tilted into 3D (${Math.round(s.pitch)}°)`);
      if (s && Math.abs(s.zoom - asked) > 0.3) setup.push(`${what}: the map is at zoom ${s.zoom.toFixed(1)}, not ${asked}`);
    };
    const shot = (name) => {
      const f = join(OUT, "shots", `closezoom-${n}-${name}.png`);
      phone.shot(f);
      try { if (plain(f)) problems.push(`${name}: the map is one plain colour`); } catch (e) { problems.push(`${name}: screenshot not read (${e.message})`); }
    };
    for (const z of [12, 14, 16, 17, 18]) { await go(z); await look(`zoom ${z}`, z, 5000); shot(`zoom-${z}`); }
    for (let i = 1; i <= 2; i++) { await go(13.5); await sleep(1500); await go(16.5); await look(`in and out ${i}`, 16.5, 2500); }
    await jsq(`window.Capacitor.Plugins.TrailMap.layer({ key: "testMemoryLow", data: "" }).then(() => 1)`);
    await look("after a low memory warning", 16.5, 4000);
    const lows = await jsq("window.__lows", 0);
    if (!lows) setup.push("the low memory warning didn't reach the app");
    await go(13.5); await sleep(1500); await go(16.5); await look("in and out after the warning", 16.5, 4000); shot("after-warning");
    // Closed and opened again with Skiing remembered, twice: the page's load finishes after the phone's map has opened, and
    // the page must stay see-through over it (2026-12-22: plain white in 38 of 39 launches, TFWebView.isOpaque).
    for (let i = 1; i <= 2; i++) {
      phone.kill(); await sleep(1500); phone.launch(); await pageUp(120000);
      await closeAll("reopened");
      let under = false;   // the phone's map may take up to 15 s to draw before the page goes see-through
      for (let t = 0; t < 25 && !under; t++) { await sleep(1000); under = await jsq(`document.documentElement.classList.contains("tf-under")`, false); }
      await sleep(10000);   // past the app's own last look, 3 s after opening
      if (!under) setup.push(`opened again ${i}: the phone's map isn't under the page`);
      else shot(`opened-again-${i}`);
    }
    const crash = phone.crashed();
    if (crash) problems.push(crash);
    return { rows, problems, setup, lows };
  };
  const runs = [await walk(1)];
  if (runs[0].setup.length && !runs[0].problems.length) { console.log("  trying once more: " + runs[0].setup.join(" · ")); runs.push(await walk(2)); }
  const last = runs[runs.length - 1], wrong = [...last.problems, ...last.setup], bad = wrong.length > 0;
  const md = `## Close zoom, iPhone: ${bad ? wrong.join(" · ") : `never over ${MAX_MB} MB of graphics memory`}\n\n`
    + (runs.length > 1 ? `First try: ${runs[0].setup.join(" · ")}\n\n` : "")
    + `| | graphics MB | pictures | app MB |\n|---|---|---|---|\n` + last.rows.map((r) => `| ${r.what} | ${r.graphics} | ${r.pictures} | ${r.app} |`).join("\n")
    + `\n\nLow memory warnings the app got: ${last.lows}\n`;
  writeFileSync(join(OUT, "close-zoom.json"), JSON.stringify(runs, null, 1));
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  console.log(md);
  return bad;
}
