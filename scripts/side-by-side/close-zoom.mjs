// Close zoom test (alex 2026-12-21, Skiing native 3D at Blackcomb: "It lag when you zoom close", then "It crashed at the
// end": 23 low memory warnings in 30 s on alex's iPhone). Opens Skiing's native 3D over Blackcomb's lifts, zooms in step by
// step and in and out a few times, and writes the app's memory at each step, what the page sent the phone's map, and at
// the closest view where the memory and the processor time go. Run by low-power.yml through run.mjs (WALK=closezoom).
import { writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { memNow } from "./low-power.mjs";

const SPOT = { lat: 50.0944, lon: -122.9055 };   // Rendezvous Lodge, Blackcomb, as in alex's recording
// What each run turns off, to see what it costs.
const RUNS = [
  { id: "as-opened" },
  { id: "lighter-load-mode", test: { mode: 2 } },
  { id: "radius-2", test: { radius: 2 } },
  { id: "scale-2.5", test: { scale: 2.5 } },
  { id: "radius-2-scale-2.5-mode", test: { radius: 2, scale: 2.5, mode: 2 } },
  { id: "half-step-coarser", test: { shift: -0.5 } },
];

export async function closeZoomWalk(h) {
  const { PLATFORM, OUT, jsq, phone, pageUp, click, tap, agree, closeAll, sleep, tryp } = h;
  const ios = PLATFORM === "ios", out = [];
  const pid = () => tryp("xcrun simctl spawn booted launchctl list | grep UIKitApplication:com.allduf.trailfinder").trim().split(/\s+/)[0];
  const cpu = () => { const p = ios && pid(); const v = p && tryp(`ps -o %cpu= -p ${p}`).trim(); return v ? Math.round(Number(v)) : null; };
  // Everything the page sends the phone's map, counted by kind (calls and KB).
  const COUNT = `(() => { const T = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.TrailMap; if (!T || window.__sent) return !!T;
    window.__sent = {}; for (const f of ["layer", "update"]) { const was = T[f].bind(T); try { T[f] = (o) => { const k = f === "layer" ? o.key : "trails", s = window.__sent[k] = window.__sent[k] || [0, 0];
      s[0]++; s[1] += JSON.stringify(o).length / 1024; return was(o); }; } catch (e) { return String(e); } } return true; })()`;
  const SENT = `(() => { const s = window.__sent || {}; window.__sent = {}; return Object.entries(s).map(([k, v]) => k + " " + v[0] + "x " + Math.round(v[1]) + " KB").join(", "); })()`;
  const go = (zoom) => jsq(`window.Capacitor.Plugins.TrailMap.layer({ key: "under", data: JSON.stringify({ cam: ${JSON.stringify({ ...SPOT, zoom })} }) }).then(() => 1)`);
  // The map's own graphics memory and counts (TrailMapPlugin.swift mapTest, simulator builds only).
  const stats = (test) => jsq(`new Promise(async (ok) => { const T = window.Capacitor.Plugins.TrailMap, w = setTimeout(() => ok(null), 4000);
    const l = await T.addListener("mapStats", (e) => { clearTimeout(w); l.remove(); ok(e); }); T.layer({ key: "mapTest", data: ${JSON.stringify(test ? JSON.stringify(test) : "")} }); })`);
  for (const run of RUNS) {
    phone.kill(); await sleep(2000);
    phone.launch(); await pageUp(120000);
    await jsq(`(() => { location.reload(); })()`);
    await sleep(4000); await pageUp();
    await closeAll("start");
    await click("#sportMapBtn"); await sleep(700); await click("#sportMenu [data-sport=ski]"); await sleep(9000);
    await closeAll("after sport");
    await tap("#btn3d"); await sleep(2500);
    if (await agree()) await sleep(1500);
    await sleep(6000);
    const counted = await jsq(COUNT), rows = [];
    if (run.test && ios) await stats(run.test);
    const look = async (what, wait) => {
      await sleep(wait);
      const r = { what, mem: memNow(ios, tryp), cpu: cpu(), gpu: ios ? await stats() : null, sent: await jsq(SENT, "no answer") };
      rows.push(r); console.log(`${run.id} · ${what}: ${r.mem} MB · ${JSON.stringify(r.gpu)} · processor ${r.cpu}% · ${r.sent}`);
    };
    for (const z of [12, 13, 14, 15, 16, 17, 18]) { await go(z); await look(`zoom ${z}`, 5000); if (z === 14 || z === 16 || z === 18) phone.shot(join(OUT, "shots", `closezoom-${run.id}-${z}.png`)); }
    if (ios && run.id === "as-opened") {
      const p = pid();
      writeFileSync(join(OUT, `closezoom-${run.id}-memory.txt`), tryp(`footprint ${p}; vmmap -summary ${p}`, 90000));
      writeFileSync(join(OUT, `closezoom-${run.id}-processor.txt`), tryp(`sample ${p} 4 -mayDie -file /dev/stdout`, 60000));
    }
    for (let i = 1; i <= 3; i++) { await go(13.5); await sleep(1500); await go(16.5); await look(`in and out ${i}`, 1500); }
    await look("zoomed in, still, 8 s later", 8000);
    // iOS's low memory warning while zoomed in: what the map lets go of, and how fast it takes it back.
    if (ios) { tryp("xcrun simctl spawn booted notifyutil -p UISimulatedMemoryWarningNotification"); for (let i = 1; i <= 2; i++) await look(`low memory warning, look ${i}`, 300); }
    const crash = phone.crashed();
    out.push({ run: run.id, counted, crash, rows });
  }
  const md = `## Close zoom, ${PLATFORM}\n\n` + out.map((r) => `### ${r.run}${r.crash ? " · " + r.crash : ""}\n\n| | memory MB | graphics MB | textures MB (count) | surfaces | processor % | sent |\n|---|---|---|---|---|---|---|\n` + r.rows.map((x) => `| ${x.what} | ${x.mem} | ${x.gpu ? x.gpu.gpu : "-"} | ${x.gpu ? `${x.gpu.texMB} (${x.gpu.tex})` : "-"} | ${x.gpu ? x.gpu.targets : "-"} | ${x.cpu} | ${x.sent} |`).join("\n")).join("\n\n") + "\n";
  writeFileSync(join(OUT, "close-zoom.json"), JSON.stringify(out, null, 1));
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  console.log(md);
  return out.some((r) => r.crash);
}
