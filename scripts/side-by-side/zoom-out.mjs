// Fast zoom out, filmed (alex's recording 2026-12-29 10:39 PM: the trails go for about half a second after a fast zoom
// out in native 3D). MTB over Whistler on the iPhone simulator: close in, then 3 levels out in one quick move, several
// times, then the same in Skiing at Blackcomb. Cause found with it on 2026-12-31: the page had sent only the trails near
// the view, so the rest came about a second after a zoom out (native-map.js collect, area).
// Only films (out/zoomout-*.mp4) and writes when each move was made. Run by low-power.yml (WALK=zoomout), by hand.
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const SPOTS = { mtb: { lat: 50.1135, lon: -122.9735 }, ski: { lat: 50.0944, lon: -122.9055 } };   // trails in every direction

export async function zoomOutWalk(h) {
  const { OUT, jsq, phone, pageUp, click, tap, agree, closeAll, sleep } = h;
  let SPOT = SPOTS.mtb;
  const go = (zoom) => jsq(`window.Capacitor.Plugins.TrailMap.layer({ key: "under", data: JSON.stringify({ cam: ${JSON.stringify({ ...SPOT, zoom })} }) }).then(() => 1)`);
  const stats = () => jsq(`new Promise(async (ok) => { const T = window.Capacitor.Plugins.TrailMap, w = setTimeout(() => ok(null), 4000);
    const l = await T.addListener("mapStats", (e) => { clearTimeout(w); l.remove(); ok(e); }); T.layer({ key: "mapStats", data: "" }); })`);
  phone.kill(); await sleep(2000); phone.launch(); await pageUp(120000);
  await closeAll("start");
  await click("#sportMapBtn"); await sleep(700); await click("#sportMenu [data-sport=mtb]"); await sleep(7000);
  await closeAll("after sport");
  await tap("#btn3d"); await sleep(2500);
  if (await agree()) await sleep(1500);
  await sleep(8000);
  // Every time the page sends trails, on the same clock as the moves.
  await jsq(`(() => { const T = window.Capacitor.Plugins.TrailMap, u = T.update; window.__sent = []; try { T.update = function (o) { window.__sent.push([Date.now(), JSON.stringify(o).length]); return u.apply(this, arguments); }; } catch {} return 1; })()`);
  const log = [];
  for (const name of ["mtb", "ski"]) {
    SPOT = SPOTS[name];
    if (name === "ski") { await click("#sportMapBtn"); await sleep(700); await click("#sportMenu [data-sport=ski]"); await sleep(9000); await closeAll("after sport"); }
    await go(12.2); await sleep(9000); await go(15.2); await sleep(8000);   // both ends seen once
    const file = join(OUT, `zoomout-${name}.mp4`), rec = spawn("xcrun", ["simctl", "io", "booted", "recordVideo", "--codec", "h264", "--force", file], { stdio: "inherit" });
    await sleep(3000);
    for (let i = 0; i < 4; i++) {
      const out = Date.now(); await go(12.2); await sleep(5000);
      const s = await stats();
      log.push({ name, i, out, zoom: s && s.zoom, pitch: s && s.pitch });
      await go(15.2); await sleep(5000);
    }
    await new Promise((ok) => { rec.on("exit", ok); rec.kill("SIGINT"); setTimeout(ok, 15000); });
  }
  // What one small change costs the phone zoomed in, with the wider box's trails kept and with few: the time until the map
  // answers after it (it reads its trails again on the main thread).
  const change = async (what) => {
    const ms = await jsq(`(async () => { const T = window.Capacitor.Plugins.TrailMap, m = window.tfLeaflet, out = [], c = m.getCenter(); let l = null;
      const answer = () => new Promise(async (ok) => { const t = performance.now(), h = await T.addListener("mapStats", () => { h.remove(); ok(Math.round(performance.now() - t)); }); T.layer({ key: "mapStats", data: "" }); });
      const idle = [await answer(), await answer(), await answer()];
      for (let i = 0; i < 6; i++) { l ? (l.remove(), l = null) : (l = L.polyline([[c.lat, c.lng], [c.lat + 0.001, c.lng + 0.001]], { color: "#1971c2", weight: 3 }).addTo(m)); await new Promise((ok) => setTimeout(ok, 130)); out.push(await answer()); await new Promise((ok) => setTimeout(ok, 1500)); }
      const t = window.tfNative.trails(); return { kept: t.lines.length + t.dots.length, idle, out }; })()`);
    log.push({ what, ...ms }); console.log(what, JSON.stringify(ms));
  };
  await change("Skiing, zoomed in");
  await click("#sportMapBtn"); await sleep(700); await click("#sportMenu [data-sport=mtb]"); await sleep(9000); await closeAll("after sport");
  SPOT = SPOTS.mtb; await go(15.2); await sleep(9000); await change("MTB, zoomed in");
  SPOT = { lat: 50.9, lon: -123.9 }; await go(15.2); await sleep(9000); await change("MTB, no trails around");
  const out = { log, sent: await jsq("window.__sent", []), crash: phone.crashed() || null };
  writeFileSync(join(OUT, "zoomout.json"), JSON.stringify(out, null, 1));
  console.log(JSON.stringify(out));
  return false;
}
