// Revelstoke reload test (2026-12-28): a French tester's iPhone 16 Pro Max (iOS 26.6.2, an older app build) had its page
// reload by itself 10 times in 20 minutes, every time Skiing's flat map showed the Revelstoke area (Boulder Mountain,
// zoom 11-12) with every Skiing layer on; once only 1.2 s after the reloaded page put the view back there. No low memory
// warning, no crash record, and Chromium at the same spot stays light (heap ~200 MB). This repeats it in WebKit on the
// iPhone simulator, with the page drawing its own flat map (TF_TEST_NO_DRAW, as an older build's page did), then turns
// the layers off one at a time to find the one that does it. A diagnosis, not a gate: it always ends green and writes
// what it saw to the run's summary. Run by low-power.yml through run.mjs (WALK=revelstoke, iPhone only).
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { memNow } from "./low-power.mjs";

const LAYERS = ["avyBtn", "camsBtn", "liftsBtn", "uphillBtn", "slackBtn", "freeBtn", "skiCamperBtn", "skiHeliCatBtn"];
const SPOT = { lat: 51.03, lon: -118.08 };   // Boulder Mountain, east of Revelstoke
const WATCH_S = 25;

export async function revelstokeWalk(h) {
  const { OUT, jsq, phone, pageUp, click, closeAll, sleep, tryp } = h;
  const lines = [];
  const say = (s) => { console.log(s); lines.push(s); };
  // The page's own Leaflet map (the only one with a getZoom and a Leaflet id).
  const MAP = `Object.values(window).find((v) => v && v._leaflet_id && v.getZoom && v.setView)`;
  // One try: a fresh app, French, Skiing, the given layers on, the view moved to Boulder Mountain step by step; then
  // watched. "reloaded" when the page that was marked is gone (a new page answers without the mark).
  const tryOnce = async (label, on) => {
    phone.kill(); await sleep(2000);
    phone.test.noDraw = true;
    phone.launch();
    if (!(await pageUp(120000))) { say(`${label}: the page didn't come up`); return null; }
    await jsq(`(() => { localStorage.setItem("tf:lang", "fr"); localStorage.setItem("tf:welcomed", "true"); localStorage.setItem("tf:appUpdateSeen", "99999:" + Date.now()); return 1; })()`);
    await closeAll("start");
    await click("#sportMapBtn"); await sleep(700); await click("#sportMenu [data-sport=ski]"); await sleep(8000);
    await closeAll("after sport");
    const set = await jsq(`(() => { const want = ${JSON.stringify(on)}; return ${JSON.stringify(LAYERS)}.map((id) => { const e = document.getElementById(id); if (!e) return id + ":none";
      const is = () => String(e.getAttribute("aria-pressed") || e.checked) === "true"; if (is() !== want.includes(id)) e.click(); return id + ":" + is(); }).join(" "); })()`, "page didn't answer");
    await sleep(3000);
    await jsq(`(() => { window.__mark = 1; return 1; })()`);
    const steps = [[49.6, -120.5, 9], [50.6, -119.0, 10], [SPOT.lat, SPOT.lon, 11], [SPOT.lat, SPOT.lon, 12], [SPOT.lat + 0.05, SPOT.lon - 0.08, 12], [SPOT.lat, SPOT.lon, 11]];
    let reloaded = null, t0 = Date.now();
    for (const [la, lo, z] of steps) {
      await jsq(`(() => { const m = ${MAP}; if (m) m.setView([${la}, ${lo}], ${z}, { animate: false }); return 1; })()`);
      await sleep(3000);
      const mark = await jsq("window.__mark || 0", null);
      if (mark !== 1) { reloaded = `${Math.round((Date.now() - t0) / 1000)} s in, at zoom ${z}`; break; }
    }
    for (let i = 0; i < WATCH_S && !reloaded; i += 5) {
      await sleep(5000);
      const mark = await jsq("window.__mark || 0", null);
      if (mark !== 1) reloaded = `${Math.round((Date.now() - t0) / 1000)} s in, while still`;
    }
    const app = memNow(true, tryp), crash = phone.crashed();
    phone.shot(join(OUT, "shots", `revelstoke-${label.replace(/\W+/g, "-")}.png`));
    say(`${label}: ${reloaded ? `PAGE RELOADED (${reloaded})` : "no reload"}${crash ? ` · ${crash}` : ""} · app ${app} MB · layers ${set}`);
    return !!reloaded;
  };
  say("## Revelstoke reload test, iPhone simulator (page's own flat map, French, Skiing)\n");
  const all = await tryOnce("all layers on", LAYERS);
  const again = await tryOnce("all layers on, again", LAYERS);
  const none = await tryOnce("no layers", []);
  if (all || again) for (const id of LAYERS) await tryOnce(`all but ${id}`, LAYERS.filter((x) => x !== id));
  else say("\nNo reload with every layer on: the simulator doesn't repeat it (a real iPhone's WebKit memory limit is not simulated).");
  if (!all && !again && none) say("\nOnly with no layers: look at the base map.");
  try { appendFileSync(process.env.GITHUB_STEP_SUMMARY || join(OUT, "revelstoke.md"), lines.join("\n") + "\n"); } catch {}
  return false;
}
