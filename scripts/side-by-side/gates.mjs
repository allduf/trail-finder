// Gate labels after native 3D takes over (2027-01-02): in alex's Skiing recording of January 1 (8:17 PM), the slackcountry
// GATE labels and the line dots were on the map, and none showed once native 3D had taken over (about 3 s watched). Other
// recordings show them. This opens Skiing at Whistler at zoom 13 with Slackcountry on, taps 3D on the iPhone simulator and
// watches for 15 s what the page sends to the native map (the "pins" layer: how many, how many gates) and what the flat
// map under it holds. A diagnosis, not a gate: it always ends green and writes what it saw to the run's summary. Run by
// low-power.yml through run.mjs (WALK=gates, iPhone only).
import { appendFileSync } from "node:fs";
import { join } from "node:path";

const SPOTS = [["Whistler Blackcomb", 50.085, -122.92, 13], ["Whistler Blackcomb, closer", 50.09, -122.90, 14]];

export async function gatesWalk(h) {
  const { OUT, jsq, phone, pageUp, click, tap, agree, closeAll, sleep } = h;
  const lines = [];
  const say = (s) => { console.log(s); lines.push(s); };
  const MAP = `Object.values(window).find((v) => v && v._leaflet_id && v.getZoom && v.setView)`;
  // Every "pins" layer the page sends to the app, caught at Capacitor's bridge: features, and gates among them (a gate's chip
  // has r = -50, native-pins.js).
  const HOOK = `(() => { const C = window.Capacitor; if (!C || C.__gh) return 0; C.__gh = 1; window.__pins = [];
    const rec = (o) => { try { if (o && o.key === "pins" && o.data) { const f = JSON.parse(o.data).features || [];
      window.__pins.push({ t: Math.round(performance.now()), n: f.length, gates: f.filter((x) => x.properties && x.properties.r === -50).length }); } } catch {} };
    for (const k of ["nativePromise", "nativeCallback"]) { const was = C[k]; if (typeof was === "function") C[k] = function (p, m, o, ...r) { if (m === "layer" || m === "open") { rec(o); if (o && o.layers && o.layers.pins) rec({ key: "pins", data: o.layers.pins }); } return was.call(this, p, m, o, ...r); }; }
    return 1; })()`;
  const FLAT = `(() => { const g = [...document.querySelectorAll(".sc-gate")]; const vis = g.filter((e) => !e.classList.contains("sc-crowd") && e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== "hidden");
    const m = ${MAP}; const v = window.tfPinSpread && window.tfPinSpread.view ? !!window.tfPinSpread.view() : null;
    const last = (window.__pins || []).slice(-1)[0] || null;
    return { b3: (document.getElementById("btn3d") || { getAttribute: () => "" }).getAttribute("aria-pressed") === "true" ? "2D map" : "3D", flatGates: g.length, shownGates: vis.length, zoom: m ? m.getZoom() : null, native: !!(window.tfNative && window.tfNative.isOpen && window.tfNative.isOpen()), view: v, sends: (window.__pins || []).length, last, t: Math.round(performance.now()) }; })()`;
  const fmt = (s) => s ? `button "${s.b3}" · native ${s.native ? "open" : "closed"} · flat zoom ${s.zoom} · gates on the flat map ${s.shownGates}/${s.flatGates} · tilt known ${s.view} · pins sends ${s.sends}${s.last ? ` (last: ${s.last.n} pins, ${s.last.gates} gates, ${Math.round((s.t - s.last.t) / 100) / 10} s ago)` : ""}` : "page didn't answer";
  say("## Gate labels after native 3D takes over (iPhone simulator, Skiing, Slackcountry on)\n");
  for (const [name, lat, lon, z] of SPOTS) {
    phone.kill(); await sleep(2000);
    phone.test = {};
    phone.launch();
    if (!(await pageUp(120000))) { say(`${name}: the page didn't come up`); continue; }
    await jsq(`(() => { localStorage.setItem("tf:welcomed", "true"); localStorage.setItem("tf:appUpdateSeen", "99999:" + Date.now()); localStorage.setItem("tf:lang", "en"); localStorage.setItem("tf:sportRow", "false"); const b = document.querySelector("dialog.tf-terms [data-terms=ok]"); if (b) b.click(); return 1; })()`);
    await closeAll("start");
    await click("#sportMapBtn"); await sleep(700); await click("#sportMenu [data-sport=ski]"); await sleep(9000);
    await closeAll("after sport");
    const sc = await jsq(`(() => { const e = document.getElementById("slackBtn"); if (!e) return "no Slackcountry switch"; const is = () => String(e.getAttribute("aria-pressed") || e.checked) === "true"; if (!is()) e.click(); return "Slackcountry " + is(); })()`, "page didn't answer");
    await jsq(`(() => { const m = ${MAP}; if (m) m.setView([${lat}, ${lon}], ${z}, { animate: false }); return 1; })()`);
    await sleep(6000);
    await jsq(HOOK);
    const before = await jsq(FLAT, null);
    phone.shot(join(OUT, "shots", `gates-${z}-0-flat.png`));
    say(`### ${name} (zoom ${z}), ${sc}`);
    say(`- before 3D: ${fmt(before)}`);
    // The first 3D of a fresh app asks to agree first (risk.js): then 3D is tapped again, as a person would. The button reads
    // "2D map" once the map has tipped.
    const label = () => jsq(`(() => { const b = document.getElementById("btn3d"); return b ? (b.getAttribute("aria-pressed") === "true" ? "2D map" : "3D") : ""; })()`, "");
    const tt = await tap("#btn3d"); if (tt) say(`- 3D tap: ${tt}`);
    await sleep(1500);
    if (await agree()) { await sleep(1500); say("- agreed to the 3D note"); }
    for (let i = 0; i < 2 && /^\s*3D\s*$/.test(await label()); i++) { await tap("#btn3d"); await sleep(1500); if (await agree()) await sleep(1500); }
    say(`- 3D button now reads "${(await label()).trim()}"`);
    for (const at of [1, 2, 3, 5, 8, 12, 15]) {
      await sleep(at === 1 ? 1000 : (at - [1, 2, 3, 5, 8, 12, 15][[1, 2, 3, 5, 8, 12, 15].indexOf(at) - 1]) * 1000);
      const s = await jsq(FLAT, null);
      say(`- ${at} s after 3D: ${fmt(s)}`);
      if ([2, 5, 15].includes(at)) phone.shot(join(OUT, "shots", `gates-${z}-${at}s.png`));
    }
    // A small move, as a finger would make: the pins go again.
    await jsq(`(() => { const m = ${MAP}; if (m) m.panBy([40, 20], { animate: false }); return 1; })()`);
    await sleep(4000);
    say(`- after a small move: ${fmt(await jsq(FLAT, null))}`);
    const crash = phone.crashed();
    if (crash) say(`- ${crash}`);
  }
  try { appendFileSync(process.env.GITHUB_STEP_SUMMARY || join(OUT, "gates.md"), lines.join("\n") + "\n"); } catch {}
  return false;
}
