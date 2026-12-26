// The Android app on a phone simulator (android-app.yml, pull requests): opens the test build, which loads this
// pull request's own website from the runner (http://10.0.2.2:8080), and checks the app's own parts work:
// the plugins are there, native.js ran, a ride records (also with the app in the background, where the notification
// keeps it going), the ride shows in the notification, the native 3D map opens and Back closes it, Back puts the app
// away without closing it.
// Run by test/phone-check.sh with the simulator up and the app open. Talks to the page through Chrome's DevTools.
import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const APP = "com.allduf.trailfinder";
const sh = (c) => execSync(c, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const adb = (c) => sh(`adb ${c}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const ok = (good, what, more = "") => { console.log(`${good ? "✓" : "✗"} ${what}${more ? `: ${more}` : ""}`); if (!good) failed++; };

function shot(name) {
  try {
    execSync(`adb exec-out screencap -p > shots/${name}.png`, { shell: "/bin/bash" });
    // A small copy in the log too, so it can be looked at without downloading the artifact.
    const b64 = sh(`convert shots/${name}.png -resize 300x -quality 55 jpg:- | base64 -w0`);
    console.log(`SHOT ${name} ${b64}`);
  } catch (e) { console.log(`(no screenshot ${name}: ${e.message})`); }
}

async function page() {
  for (let i = 0; i < 30; i++) {
    try {
      const sock = (adb("shell cat /proc/net/unix").match(/@(webview_devtools_remote_\d+)/) || [])[1];
      if (sock) {
        try { adb("forward --remove tcp:9222"); } catch {}
        adb(`forward tcp:9222 localabstract:${sock}`);
        const list = await (await fetch("http://127.0.0.1:9222/json")).json();
        const p = list.find((x) => x.type === "page" && /10\.0\.2\.2/.test(x.url) && !/offline/.test(x.url));
        if (p) return p;
      }
    } catch {}
    await sleep(2000);
  }
  throw new Error("the app's web page never showed up");
}

let ws, seq = 0;
const waiting = new Map();
async function connect() {
  const p = await page();
  console.log(`page: ${p.url}`);
  ws = new WebSocket(p.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && waiting.has(d.id)) { waiting.get(d.id)(d); waiting.delete(d.id); } };
}
async function js(expr) {
  const id = ++seq;
  // At most 90 s: a page that stopped answering (the app closed, or hung) fails the check instead of the whole job waiting.
  const res = await new Promise((r, j) => {
    const t = setTimeout(() => { waiting.delete(id); j(new Error("the page didn't answer in 90 s")); }, 90000);
    waiting.set(id, (d) => { clearTimeout(t); r(d); });
    ws.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression: expr, awaitPromise: true, returnByValue: true } }));
  });
  if (res.result && res.result.exceptionDetails) throw new Error(JSON.stringify(res.result.exceptionDetails.exception && res.result.exceptionDetails.exception.description || res.result.exceptionDetails.text));
  return res.result && res.result.result && res.result.result.value;
}
const native = (method, args = {}) => js(`Capacitor.nativePromise("TrailGps", ${JSON.stringify(method)}, ${JSON.stringify(args)}).then((r) => r || {})`);

// Move the simulator's GPS along a line near Whistler (geo fix takes lon lat alt).
async function ride(n, from) {
  for (let i = 0; i < n; i++) {
    adb(`emu geo fix ${(-122.95 + (from + i) * 0.0003).toFixed(5)} ${(50.11 + (from + i) * 0.0002).toFixed(5)} ${700 + (from + i) * 3}`);
    await sleep(1500);
  }
}

const front = () => /mResumedActivity|topResumedActivity/.test(adb("shell dumpsys activity activities")) &&
  (adb("shell dumpsys activity activities").match(/(?:mResumedActivity|topResumedActivity)[^\n]*/) || [""])[0].includes(APP);

(async () => {
  sh("mkdir -p shots");
  await connect();
  // No "New version of the app" card over the checks (app-update.js, Android too since 2026-12-13): the test switch.
  await js(`localStorage.setItem("tf:appUpdateSeen", "99999:" + Date.now())`).catch(() => {});
  await sleep(4000);
  shot("1-first-open");

  const info = await js(`(() => { const C = window.Capacitor; return { platform: C && C.getPlatform(), native: C && C.isNativePlatform(),
    plugins: (C.PluginHeaders || []).map((h) => h.name), gps: ((C.PluginHeaders || []).find((h) => h.name === "TrailGps") || { methods: [] }).methods.map((m) => m.name),
    inApp: document.documentElement.classList.contains("in-app"), tfGps: !!(window.tfGps && tfGps.native), haptic: typeof window.tfHaptic,
    share: String(navigator.share).includes("Share.share"), safeTop: getComputedStyle(document.documentElement).getPropertyValue("--safe-area-inset-top") }; })()`);
  console.log(JSON.stringify(info));
  ok(info.platform === "android" && info.native, "Capacitor sees the Android app");
  for (const p of ["TrailGps", "TrailMesh", "App", "Device", "Haptics", "Share", "KeepAwake", "SplashScreen", "SystemBars"]) ok(info.plugins.includes(p), `plugin ${p}`);
  ok(["start", "stop", "fixes", "speak", "cues", "live", "activity", "turns"].every((m) => info.gps.includes(m)), "TrailGps has every iPhone call", info.gps.join(", "));
  ok(info.inApp, "native.js ran (html.in-app)");
  ok(info.tfGps, "rides record with the app's own GPS (tfGps.native)");
  ok(info.haptic === "function" && info.share, "vibrations and share sheet hooked up");

  // Saving a file (a GPX): the page's <a download> does nothing in a web view, so native.js hands the file to TFFiles,
  // which writes it and opens Android's share sheet. Back closes the sheet and the app stays.
  ok(info.plugins.includes("TFFiles"), "plugin TFFiles (saving files)");
  const gpx = Buffer.from('<?xml version="1.0"?><gpx version="1.1" creator="Trail Finder"><trk><name>Test</name></trk></gpx>').toString("base64");
  const saved = await js(`Capacitor.nativePromise("TFFiles", "save", ${JSON.stringify({ name: "Test ride.gpx", mime: "application/gpx+xml", data: gpx })}).then(() => true, (e) => String(e && e.message || e))`);
  ok(saved === true, "a GPX file saves", saved === true ? "" : saved);
  await sleep(2500);
  const top = (adb("shell dumpsys activity activities").match(/(?:mResumedActivity|topResumedActivity)[^\n]*/) || [""])[0];
  ok(/Chooser|ResolverActivity|intentresolver/i.test(top), "…and the share sheet opens with it", top.trim());
  shot("1b-save-file");
  adb("shell input keyevent KEYCODE_BACK");
  // Up to 10 s: a busy simulator still showed the share sheet after 1.5 s (PR 1486, 2026-12-24).
  for (let i = 0; i < 20 && !front(); i++) await sleep(500);
  ok(front(), "…and Back comes back to the app");

  // Record a ride. First the page's own look at start-up must be over: with no ride of its own it stops one the app's GPS
  // still records (navigate.js offerResume, tfGps.release), and on a slow simulator that came late enough to stop this
  // test's ride (0 fixes, PRs 1508 and 1510, 2026-12-26). The ride is started here behind the page's back, so it can't know.
  for (let i = 0; i < 60 && !(await js("!!(window.tfRide && window.tfGps)").catch(() => false)); i++) await sleep(500);
  await js("tfGps.release()").catch(() => {});
  await sleep(3000);
  const st = await native("start");
  ok(st.running === true, "ride recording starts");
  await native("activity", { action: "start", sport: "mtb", title: "Riding", start: Date.now(), km: 0, climb: 0, line: "Test trail" });
  await ride(6, 0);
  let f = await native("fixes", { after: 0 });
  // The emulator's GPS can take a few seconds to hand over its first fixes (runs on 2026-12-07 kept 2 or 3 of the
  // first 6): give it up to 3 more, one at a time. The ride must still keep at least 3 fixes.
  let next = 6;
  while (next < 9 && (f.fixes || []).length < 3) { await ride(1, next++); f = await native("fixes", { after: 0 }); }
  ok((f.fixes || []).length >= 3, "the GPS keeps the ride's fixes", `${(f.fixes || []).length} fixes`);
  await native("activity", { action: "update", km: 1.2, climb: 45, line: "Test trail" });
  await sleep(800);
  const notes = adb("shell dumpsys notification --noredact");
  ok(/1\.2 km · 45 m climb/.test(notes), "the ride shows in the notification (km and climb)");
  shot("2-recording");
  try { adb("shell cmd statusbar expand-notifications"); await sleep(1500); shot("3-notification"); adb("shell cmd statusbar collapse"); } catch {}

  // Background: Home button, keep moving, come back
  const before = (f.fixes || []).length;
  adb("shell input keyevent KEYCODE_HOME");
  await sleep(1500);
  const svc = adb(`shell dumpsys activity services ${APP}`);
  ok(/RideService/.test(svc) && /isForeground=true/.test(svc), "with the app away, the ride keeps going (foreground service)");
  await ride(6, next);
  adb(`shell monkey -p ${APP} -c android.intent.category.LAUNCHER 1`);
  await sleep(2500);
  f = await native("fixes", { after: 0 });
  ok((f.fixes || []).length >= before + 3, "fixes kept while the app was away", `${before} -> ${(f.fixes || []).length}`);

  // Speaking, turns, live location off
  ok(await native("speak", { text: "In 200 metres, turn left onto Test trail" }).then(() => true, () => false), "speaks directions");
  const tn = await native("turns", { list: [[50.112, -122.948, 300, "Turn left onto Test trail", "left"]], total: 1000, mps: 4, asleep: true });
  ok(tn.count === 1, "takes the turns for the screen-off directions");
  const lv = await native("live", { grp: "" });
  ok(lv.live === false, "live location off answers");

  // Stop
  await native("stop");
  await sleep(1500);
  f = await native("fixes", { after: 0 });
  ok((f.fixes || []).length === 0 && !/RideService/.test(adb(`shell dumpsys activity services ${APP}`).replace(/No services/, "")), "stopping ends the ride and its notification");

  // The map drawn by the phone itself (TrailMap, alex only on the page): the iPhone's calls, opens in 3D over the page
  // with a named trail and a dot (so MapLibre's name and dot shaders, which near-names.gradle changes, are compiled:
  // phone-check.sh fails on a shader that doesn't), and the phone's Back button closes it (back to the page, the app
  // stays open).
  const tm = await js(`((Capacitor.PluginHeaders || []).find((h) => h.name === "TrailMap") || { methods: [] }).methods.map((m) => m.name)`);
  ok(["open", "update", "layer", "close", "features"].every((m) => tm.includes(m)), "TrailMap has the iPhone's map calls", tm.join(", "));
  const keys = await js(`Capacitor.nativePromise("TrailMap", "features", {}).then((r) => Array.isArray(r.keys))`).catch(() => false);
  ok(keys, "TrailMap lists the native 3D features it draws");
  const line = JSON.stringify({ type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "MultiLineString", coordinates: [[[-122.96, 50.105], [-122.95, 50.11], [-122.94, 50.112]]] }, properties: { c: "#d33", w: 4, o: 1, d: "", n: "Test trail", lb: "Test trail", i: 0 } }] });
  const dot = JSON.stringify({ type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "Point", coordinates: [-122.95, 50.11] }, properties: { r: 6, c: "#fff", w: 2, f: "#d33", fo: 1 } }] });
  await js(`(() => { window.__tmClosed = []; const T = Capacitor.registerPlugin ? Capacitor.registerPlugin("TrailMap") : Capacitor.Plugins.TrailMap; T.addListener("closed", (e) => window.__tmClosed.push(e)); })()`);
  const opened = await js(`Capacitor.nativePromise("TrailMap", "open", ${JSON.stringify({ lat: 50.11, lon: -122.95, zoom: 13, bearing: 20, base: "sat", threeD: true, winter: false, lang: "en", layers: {}, lines: line, dots: dot, dashes: "" })}).then(() => true, (e) => String(e && e.message || e))`);
  ok(opened === true, "the native 3D map opens", opened === true ? "" : opened);
  await sleep(12000);
  shot("5-native-3d");
  ok(front(), "…and the app stays open with it");
  adb("shell input keyevent KEYCODE_BACK");
  await sleep(1500);
  const closed = await js(`window.__tmClosed`);
  ok(Array.isArray(closed) && closed.length === 1 && closed[0].details === false && isFinite(closed[0].lat) && isFinite(closed[0].zoom), "Back closes the native map and tells the page where it was", JSON.stringify(closed));
  ok(front(), "…and the app stays open");
  shot("6-native-closed");

  // Back button: a menu open closes first; with nothing open it puts the app away (still running)
  // The terms are agreed to like a person would (they come back if just closed: Back can't skip them), the rest closed.
  // On a new phone the welcome opens a moment after I agree: waited for, then closed with the rest.
  await js(`(() => { const ok = document.querySelector("dialog.tf-terms [data-terms=ok]"); if (ok) ok.click(); })()`);
  await sleep(3000);
  await js(`document.querySelectorAll("dialog[open]").forEach((d) => d.close())`);
  await sleep(500);
  await js(`(() => { const b = document.getElementById("layersBtn"); if (b) b.click(); })()`);
  await sleep(800);
  const menuOpen = await js(`(() => { const m = document.getElementById("layersMenu"); return !!m && !m.hidden; })()`);
  if (menuOpen) {
    adb("shell input keyevent KEYCODE_BACK");
    await sleep(1000);
    ok(await js(`document.getElementById("layersMenu").hidden`), "Back closes an open menu");
    ok(front(), "…and the app stays open");
  }
  shot("4-after-back");
  adb("shell input keyevent KEYCODE_BACK");
  await sleep(1500);
  const pid = adb(`shell pidof ${APP}`).trim();
  ok(!front() && !!pid, "Back on the map puts the app away without closing it");

  writeFileSync("shots/result.txt", failed ? `${failed} failed` : "all passed");
  console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
  ws.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log(`✗ ${e.stack || e}`); shot("error"); process.exit(1); });
